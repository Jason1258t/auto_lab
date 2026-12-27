"""One authenticated engine session. Accept replies only to the current turn."""

import asyncio
import json
import logging
import re
import secrets
from dataclasses import asdict
from time import monotonic

from pydantic import TypeAdapter
from websockets.exceptions import ConnectionClosed

from autolab.wire import MAX_FRAME, TTL, Ask, Assignment, Registration, Search, Stats
from autolab_engine.gateway import GatewayError, GenerateRequest, GenerateResult, RateLimited
from autolab_engine.kinds import StepFailed
from autolab_engine.llm import LlmCallFailed, PromptTooLong
from autolab_engine.run import StepResult
from autolab_engine.web import searxng_search


class Disconnected(Exception):
    """The interrupted step needs a new worker."""


class TurnTimeout(Disconnected):
    """Telemetry alone is not progress."""


class FrameLimit(StepFailed):
    pass


def step_outputs(step, outputs):
    """Keep referenced steps and the small cross-round deduplication inputs."""
    definition = step.model_dump_json(by_alias=True, exclude_unset=True)
    # A template can iterate or index the whole map. Keep it intact in that case.
    if re.search(r"\bsteps\b(?!\.[a-z])", definition):
        return outputs
    refs = set(
        re.findall(r"\b[a-z][a-z0-9_]*\b", json.dumps([step.from_, step.for_each, step.config]))
    )
    refs.update(re.findall(r"\bsteps\.([a-z][a-z0-9_]*)", definition))
    selected = {}
    for key, output in outputs.items():
        if key in refs:
            selected[key] = output
        elif step.kind == "gaps" and "queries" in output:
            selected[key] = {"queries": output["queries"]}
        elif step.kind == "search" and step.config.get("skip_seen"):
            urls = [
                {"url": item["url"]}
                for field in ("sources", "results")
                for item in output.get(field) or []
                if isinstance(item, dict) and isinstance(item.get("url"), str)
            ]
            if urls:
                selected[key] = {"results": urls}
    return selected


class Peer:
    def __init__(self, hello: Registration, socket):
        self.generation_timeout = 300
        self.turn_timeout = 300
        self.socket = socket
        self.id = hello.worker_id
        self.pool = hello.pool
        self.providers = hello.providers
        self.stats = hello.stats
        self.seen = monotonic()
        self.last_assigned = 0.0
        self.closed = asyncio.Event()
        self.pending = None
        self.turn = None
        self.in_step = False

    def supports(self, provider: int, api: str, model: str) -> bool:
        capability = self.providers.get(provider)
        return capability is not None and capability.supports(api, model)

    def live(self):
        return not self.closed.is_set() and monotonic() - self.seen < TTL

    async def listen(self):
        try:
            while True:
                async with asyncio.timeout(max(0, TTL - (monotonic() - self.seen))):
                    packet = json.loads(await self.socket.recv())
                if set(packet) == {"stats"}:
                    self.stats = Stats.model_validate(packet["stats"])
                    self.seen = monotonic()
                elif self.pending and not self.pending.done() and packet["turn"] == self.turn:
                    self.pending.set_result((packet["kind"], packet["body"]))
                else:
                    return
        finally:
            self.closed.set()
            if self.pending and not self.pending.done():
                self.pending.set_exception(Disconnected())

    async def exchange(self, kind, body):
        if not self.live():
            raise Disconnected
        self.turn = secrets.token_hex(16)
        data = json.dumps(dict(turn=self.turn, kind=kind, body=body), ensure_ascii=False)
        size = len(data.encode())
        logging.getLogger(__name__).debug("worker %s turn %s bytes=%s", self.id, kind, size)
        if size > MAX_FRAME:
            raise FrameLimit("worker message exceeds the size limit")
        self.pending = asyncio.get_running_loop().create_future()
        try:
            timeout = self.turn_timeout
            if kind == "generate":
                timeout = max(
                    timeout, (body.get("timeout_seconds") or self.generation_timeout) + 15
                )
            async with asyncio.timeout(timeout):
                await self.socket.send(data)
                return await self.pending
        except TimeoutError:
            self.closed.set()
            raise TurnTimeout from None
        except ConnectionClosed:
            raise Disconnected from None
        finally:
            self.pending = None

    async def generate(self, request: GenerateRequest) -> GenerateResult:
        # The worker selects its configured endpoint for the assigned provider.
        # Neither the catalog URL nor a secret reference crosses this boundary.
        if request.secret_id:
            raise GatewayError("A keyed provider must use the backend gateway")
        kind, body = await self.exchange(
            "generate", request.as_log() | {"timeout_seconds": request.timeout_seconds}
        )
        if kind == "limited":
            raise RateLimited(str(body))
        if kind == "unavailable":
            raise GatewayError("Worker provider unavailable")
        if kind != "generated":
            raise Disconnected
        return TypeAdapter(GenerateResult).validate_python(body)

    async def step(self, *, task, pipeline, step, step_index, outputs, model, llm, services, note):
        if pipeline.format == 2:
            instructions, search = await services.bindings.resolve(pipeline, step)
        else:
            instructions, search = services.instructions, services.search
        job = Assignment(
            provider_id=llm.lease.provider,
            task=task,
            pipeline=pipeline,
            step_id=step.id,
            step_index=step_index,
            outputs=step_outputs(step, outputs),
            model=model,
            note=note,
            instructions=instructions,
        )
        # InputSlot distinguishes an omitted max_chars from an explicit value.
        body = job.model_dump(mode="json")
        body["pipeline"] = pipeline.model_dump(mode="json", exclude_unset=True, by_alias=True)
        self.in_step = True
        kind = "step"
        while True:
            kind, body = await self.exchange(kind, body)
            if kind in ("done", "error"):
                self.in_step = False
            if kind == "done":
                return TypeAdapter(StepResult).validate_python(body)
            if kind == "error" and body == "worker message exceeds the size limit":
                raise FrameLimit(body)
            if kind == "error" and isinstance(body, str):
                raise StepFailed(body[:1000])
            if kind == "search" and step.kind == "search":
                query = Search.model_validate(body)
                if search:
                    body = await search(query.query, query.limit)
                else:
                    try:
                        body = await searxng_search(
                            services.http, services.searxng_url, query.query, query.limit
                        )
                    except Exception:
                        body = []  # engine applies its normal retry policy
                kind = "results"
            elif kind == "ask" and step.llm:
                question = Ask.model_validate(body)
                if question.attempt > step.llm.max_attempts:
                    raise StepFailed("invalid model attempt")
                try:
                    result = await llm.call(
                        step_index=step_index,
                        messages=question.messages,
                        schema=step.llm.output,
                        params={
                            "temperature": step.llm.temperature,
                            "max_tokens": min(
                                question.max_tokens,
                                step.llm.max_tokens * 2 ** (question.attempt - 1),
                            ),
                        },
                        attempt=question.attempt,
                    )
                    kind, body = "answer", asdict(result)
                except PromptTooLong as exc:
                    kind, body = "too_long", str(exc)
                except LlmCallFailed as exc:
                    kind, body = "failed", str(exc)
            else:
                raise StepFailed("unexpected worker reply")
