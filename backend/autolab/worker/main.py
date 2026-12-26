"""Outbound-only engine worker. No backend settings, database or credential store."""

import asyncio
import json
import logging
from dataclasses import asdict
from pathlib import Path

import httpx
from pydantic import HttpUrl, PositiveInt, TypeAdapter, field_validator
from pydantic_settings import BaseSettings
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed

from autolab.wire import (
    MAX_FRAME,
    PULSE,
    Ask,
    Assignment,
    Identifier,
    ProviderCapability,
    Registration,
    Search,
)
from autolab.worker.telemetry import sample
from autolab_engine.gateway import (
    Adapter,
    GatewayError,
    GenerateRequest,
    RateLimited,
    make_adapters,
)
from autolab_engine.kinds import StepFailed
from autolab_engine.llm import CallResult, LlmCallFailed, PromptTooLong
from autolab_engine.run import Services, run_bound_step

log = logging.getLogger(__name__)


class WorkerEndpoint(ProviderCapability):
    url: HttpUrl

    @field_validator("url")
    @classmethod
    def check_root(cls, url: HttpUrl) -> HttpUrl:
        if url.username or url.password or url.query or url.fragment:
            raise ValueError("Provider roots cannot contain credentials, query or fragment")
        return url


class WorkerSettings(BaseSettings):
    worker_id: Identifier
    worker_token_file: Path
    worker_pool: Identifier = "default"
    worker_endpoints: dict[PositiveInt, WorkerEndpoint] = {}
    control_url: str = "ws://127.0.0.1:8765"
    llm_timeout_seconds: float = 300
    fetch_user_agent: str = "ScienceRoom/0.1 (research assistant)"


class Channel:
    def __init__(self, socket, adapters: dict[str, Adapter], settings: WorkerSettings):
        self.socket = socket
        self.adapters = adapters
        self.provider_id: int | None = None
        self.settings = settings
        self.turn = ""

    async def receive(self):
        message = json.loads(await self.socket.recv())
        self.turn = message["turn"]
        return message["kind"], message["body"]

    async def reply(self, kind, body):
        data = json.dumps(dict(turn=self.turn, kind=kind, body=body), ensure_ascii=False)
        if len(data.encode()) > MAX_FRAME:
            if kind == "generated":
                raise GatewayError("Provider response exceeds the size limit")
            raise StepFailed("worker message exceeds the size limit")
        await self.socket.send(data)

    async def call(self, *, step_index, messages, schema, params, attempt) -> CallResult:
        question = Ask(messages=messages, attempt=attempt, max_tokens=params["max_tokens"])
        await self.reply("ask", question.model_dump())
        kind, body = await self.receive()
        if kind == "generate":
            endpoint = self.settings.worker_endpoints.get(self.provider_id)
            if not endpoint or (
                endpoint.models is not None and body["model"] not in endpoint.models
            ):
                raise StepFailed("Provider is not registered for this model")
            request = TypeAdapter(GenerateRequest).validate_python(
                body | {"base_url": str(endpoint.url), "secret_id": None}
            )
            try:
                result = await self.adapters[endpoint.api].generate(request)
                await self.reply("generated", asdict(result))
            except RateLimited as exc:
                await self.reply("limited", int(exc.retry_after))
            except GatewayError:
                await self.reply("unavailable", None)
            kind, body = await self.receive()
        if kind == "too_long":
            raise PromptTooLong(body)
        if kind == "failed":
            raise LlmCallFailed(body)
        if kind != "answer":
            raise ValueError
        return TypeAdapter(CallResult).validate_python(body)

    async def search(self, query, limit):
        await self.reply("search", Search(query=query, limit=limit).model_dump())
        kind, body = await self.receive()
        if kind != "results":
            raise ValueError
        return body

    async def execute(self):
        async with httpx.AsyncClient(
            timeout=15, headers={"User-Agent": self.settings.fetch_user_agent}
        ) as http:
            while True:
                kind, body = await self.receive()
                if kind != "step":
                    raise ValueError
                job = Assignment.model_validate(body)
                self.provider_id = job.provider_id
                log.info(
                    "task %s step %s provider %s", job.task.id, job.step_index, job.provider_id
                )
                try:
                    result = await run_bound_step(
                        task=job.task,
                        pipeline=job.pipeline,
                        step=job.pipeline.steps[job.pipeline.step_index(job.step_id)],
                        step_index=job.step_index,
                        outputs=job.outputs,
                        model=job.model,
                        llm=self,
                        note=job.note,
                        services=Services(
                            http=http, search=self.search, instructions=job.instructions
                        ),
                    )
                    await self.reply("done", asdict(result))
                except StepFailed as exc:
                    await self.reply("error", str(exc))
                except ConnectionClosed:
                    raise
                except Exception:
                    await self.reply("error", "engine step failed")


async def heartbeat(socket, measure_vram: bool):
    while True:
        await asyncio.sleep(PULSE)
        stats = await asyncio.to_thread(sample, measure_vram)
        await socket.send(json.dumps({"stats": stats.model_dump()}))


async def session(settings: WorkerSettings, adapters: dict[str, Adapter]):
    providers = {
        pid: ProviderCapability(api=endpoint.api, models=endpoint.models)
        for pid, endpoint in settings.worker_endpoints.items()
    }
    if any(p.api not in adapters for p in providers.values()):
        raise ValueError("Unknown provider API in WORKER_ENDPOINTS")
    measure_vram = bool(providers)
    async with connect(
        settings.control_url, max_size=MAX_FRAME, proxy=None, compression=None, close_timeout=2
    ) as socket:
        hello = Registration(
            version=2,
            worker_id=settings.worker_id,
            pool=settings.worker_pool,
            token=settings.worker_token_file.read_text().strip(),
            providers=providers,
            stats=await asyncio.to_thread(sample, measure_vram),
        )
        payload = hello.model_dump(mode="json") | {"token": hello.token.get_secret_value()}
        await socket.send(json.dumps(payload))
        if await socket.recv() != "registered":
            raise ValueError
        log.info("registered %s in %s", settings.worker_id, settings.worker_pool)
        jobs = [
            asyncio.create_task(coro)
            for coro in (
                socket.wait_closed(),
                heartbeat(socket, measure_vram),
                Channel(socket, adapters, settings).execute(),
            )
        ]
        try:
            done, _ = await asyncio.wait(jobs, return_when=asyncio.FIRST_COMPLETED)
            for job in done:
                job.result()
        finally:
            for job in jobs:
                job.cancel()
            await asyncio.gather(*jobs, return_exceptions=True)


async def run():
    settings = WorkerSettings()
    adapters = make_adapters(
        settings.llm_timeout_seconds,
        protocols={endpoint.api for endpoint in settings.worker_endpoints.values()},
    )
    while True:
        try:
            await session(settings, adapters)
        except Exception as exc:
            log.warning("control connection lost (%s)", type(exc).__name__)
        await asyncio.sleep(3)


def main():
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run())


if __name__ == "__main__":
    main()
