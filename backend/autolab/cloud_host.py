"""Single local supervisor for isolated workspace tools. Start with autolab-cloud."""

import asyncio
import fcntl
import logging
import os
import signal
from collections import Counter
from pathlib import Path

from pydantic import Field, PositiveInt, SecretStr
from pydantic_settings import BaseSettings
from sqlalchemy import text

from autolab.containers import MAX_FRAME, CloudBusy, Image, Request, Status, frame
from autolab.db.engine import make_engine
from autolab.sandbox import Sandbox, Spec, docker, inspect_image

log = logging.getLogger(__name__)


class Approval(Image):
    # Explicit null grants access to all workspaces. An empty list grants none.
    workspaces: list[PositiveInt] | None

    def allows(self, workspace_id: int) -> bool:
        return self.workspaces is None or workspace_id in self.workspaces


class HostConfig(BaseSettings):
    cloud_database_url: SecretStr
    cloud_socket: Path
    cloud_instance: str = Field(pattern=r"^[a-z0-9_-]{1,48}$")
    cloud_images: list[Approval]
    cloud_runtime: str | None = None


ACTIVE = """
    SELECT r.workspace_id, c.resource_id, c.generation, c.image_id, r.kind, r.content, c.source
    FROM workspace_containers c JOIN workspace_resources r ON r.id = c.resource_id
    JOIN workspaces w ON w.id = r.workspace_id AND w.owner_id = c.owner_id
    WHERE w.archived_at IS NULL AND c.enabled AND r.kind IN ('plugin','mcp_context','mcp_search')
"""


class Host:
    def __init__(self, config: HostConfig):
        self.config = config
        self.engine = make_engine(config.cloud_database_url.get_secret_value())
        self.label = "org.autolab.cloud=" + config.cloud_instance
        self.states = {}
        self.servers = {}
        self.calls = {}
        self.clients = set()

    async def active(self, resource_id=None):
        sql = ACTIVE
        if resource_id is not None:
            sql += " AND c.resource_id = :rid"
        async with asyncio.timeout(3), self.engine.connect() as conn:
            rows = await conn.execute(text(sql + " ORDER BY r.id"), {"rid": resource_id})
            return {r.resource_id: Spec(**r._mapping) for r in rows}

    def approved(self, spec):
        return any(
            i.allows(spec.workspace_id)
            and i.supports(spec.image_id, spec.kind, spec.source is not None)
            for i in self.config.cloud_images
        )

    def state(self, spec, state):
        self.states[spec.resource_id] = (spec, state)

    async def serve_mcp(self, box):
        try:
            async with asyncio.timeout(10):
                await box.initialize()
            self.state(box.spec, "running")
            await box.process.wait()
        except Exception:
            log.warning("MCP startup failed for resource %d", box.spec.resource_id)
        finally:
            self.state(box.spec, "failed")
            await box.close()

    async def stop(self, rid):
        if server := self.servers.pop(rid, None):
            server[1].cancel()
            await asyncio.gather(server[1], return_exceptions=True)
        if call := self.calls.get(rid):
            call[1].cancel()
            await asyncio.gather(call[1], return_exceptions=True)
        self.states.pop(rid, None)

    async def reconcile(self):
        active = await self.active()
        for rid, (spec, _) in list(self.states.items()):
            if active.get(rid) != spec:
                await self.stop(rid)
        counts = Counter(
            box.spec.workspace_id for box, task in self.servers.values() if not task.done()
        )
        for rid, spec in active.items():
            if not self.approved(spec):
                self.state(spec, "failed")
            elif spec.kind == "plugin":
                self.state(spec, "busy" if rid in self.calls else "ready")
            else:
                ws = spec.workspace_id
                if rid in self.servers:
                    continue
                if counts[ws] >= 3 or counts.total() >= 8:
                    self.state(spec, "busy")
                    continue
                counts[ws] += 1
                box = Sandbox(spec, self.label, self.config.cloud_runtime)
                self.state(spec, "starting")
                self.servers[rid] = box, asyncio.create_task(self.serve_mcp(box))

    async def invoke(self, req: Request):
        rid = req.resource_id
        spec = (await self.active(rid)).get(rid)
        if not spec or spec.workspace_id != req.workspace_id or not self.approved(spec):
            raise ValueError
        spec.check_arguments(req.arguments)
        if spec.kind == "plugin":
            if rid in self.calls or len(self.calls) >= 2:
                raise CloudBusy
            if self.states.get(rid) != (spec, "ready"):
                raise ValueError
            box = Sandbox(spec, self.label, self.config.cloud_runtime)
            self.calls[rid] = box, asyncio.current_task()
            self.state(spec, "busy")
            try:
                async with asyncio.timeout(10):
                    return await box.plugin(req.arguments)
            finally:
                try:
                    await box.close()
                finally:
                    self.calls.pop(rid, None)
                    self.state(spec, "ready")
        if self.states.get(rid) != (spec, "running"):
            raise ValueError
        box, task = self.servers[rid]
        async with box.lock:
            if task.done() or self.states.get(rid) != (spec, "running"):
                raise ValueError
            try:
                async with asyncio.timeout(10):
                    return await box.call(req.arguments)
            except (Exception, asyncio.CancelledError):
                task.cancel()
                raise

    async def handle(self, reader, writer):
        client = asyncio.current_task()
        try:
            if len(self.clients) >= 32:
                return
            self.clients.add(client)
            async with asyncio.timeout(17):
                req = Request.model_validate_json(await reader.readline())
                if req.resource_id:
                    result = await self.invoke(req)
                else:
                    result = Status(
                        images=[i for i in self.config.cloud_images if i.allows(req.workspace_id)],
                        states={
                            rid: (s.generation, state)
                            for rid, (s, state) in self.states.items()
                            if s.workspace_id == req.workspace_id
                        },
                    ).model_dump(mode="json")
                writer.write(frame({"result": result}))
                await writer.drain()
        except CloudBusy:
            writer.write(frame({"error": "busy"}))
            await writer.drain()
        except Exception:
            # Never include untrusted stdout, source or input in the error.
            log.warning("Workspace tool request failed")
        finally:
            writer.close()
            self.clients.discard(client)

    async def sweep(self):
        existing = await docker(
            "ps", "-a", "--filter", "label=" + self.label, "--format", "{{.Names}}"
        )
        live = {
            box.name
            for box, task in [*self.servers.values(), *self.calls.values()]
            if not task.done()
        }
        for name in existing.splitlines():
            if name not in live and name.startswith("room-"):
                try:
                    await docker("rm", "-f", name)
                except RuntimeError:
                    if await docker("ps", "-aq", "--filter", "name=^/" + name + "$"):
                        raise

    async def run(self):
        socket = self.config.cloud_socket
        done = asyncio.Event()
        for sig in (signal.SIGINT, signal.SIGTERM):
            asyncio.get_running_loop().add_signal_handler(sig, done.set)
        try:
            await self.sweep()
            for item in self.config.cloud_images:
                await inspect_image(item.image_id)
            await self.reconcile()
            async with await asyncio.start_unix_server(self.handle, socket, limit=MAX_FRAME):
                socket.chmod(0o660)
                ticks = 0
                while not done.is_set():
                    try:
                        await asyncio.wait_for(done.wait(), 1)
                    except TimeoutError:
                        await self.reconcile()
                        ticks += 1
                        if ticks % 30 == 0:
                            await self.sweep()
        finally:
            for task in list(self.clients):
                task.cancel()
            await asyncio.gather(*self.clients, return_exceptions=True)
            for rid in list(self.servers):
                await self.stop(rid)
            await self.engine.dispose()
            await self.sweep()


def main():
    config = HostConfig()
    os.umask(0o007)
    with Path(str(config.cloud_socket) + ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        asyncio.run(Host(config).run())
