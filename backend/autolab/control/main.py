"""Private backend for worker sessions and JetStream delivery."""

import asyncio
import logging
import signal
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import create_async_engine
from websockets.asyncio.server import serve

from autolab.config import get_settings
from autolab.control.executor import Executor
from autolab.db.engine import make_session_factory
from autolab.logstore import make_log_store
from autolab.wire import MAX_FRAME
from autolab_engine.gateway import make_adapters


async def run():
    settings = get_settings()
    if not Path(settings.worker_tokens_dir).is_dir():
        raise RuntimeError("Set WORKER_TOKENS_DIR to the worker registration directory")
    # Reserve one long-lived guard per active task, one for leadership
    # and room for short transactions, including admission and recovery.
    engine = create_async_engine(
        settings.database_url, pool_size=4, max_overflow=sum(settings.pool_limits.values()) + 4
    )
    sessions = make_session_factory(engine)
    executor = Executor(
        sessions,
        settings,
        make_log_store(settings),
        make_adapters(
            settings.llm_timeout_seconds,
            {
                name: (url, key.get_secret_value())
                for name, (url, key) in settings.provider_credentials.items()
            },
        ),
    )
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(sig, stop.set)
    try:
        async with sessions() as leader, leader.begin():
            if not await leader.scalar(select(func.pg_try_advisory_xact_lock(-2))):
                raise RuntimeError("Another control service is running")
            await executor.start()
            await executor.registry.restore(leader)
            async with (
                serve(
                    executor.registry.register,
                    settings.control_host,
                    settings.control_port,
                    origins=[None],
                    compression=None,
                    max_size=MAX_FRAME,
                    close_timeout=2,
                ),
                asyncio.TaskGroup() as group,
            ):
                delivery = group.create_task(executor.deliveries())
                cleanup = group.create_task(executor._cleanup_forever())
                files = group.create_task(executor._cleanup_files_forever())
                while not stop.is_set():
                    try:
                        await asyncio.wait_for(stop.wait(), 2)
                    except TimeoutError:
                        async with asyncio.timeout(5):
                            await leader.execute(select(1))
                delivery.cancel()
                cleanup.cancel()
                files.cancel()
    finally:
        await executor.http.aclose()
        if hasattr(executor.log_store, "close"):
            await executor.log_store.close()
        await engine.dispose()


def main():
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run())


if __name__ == "__main__":
    main()
