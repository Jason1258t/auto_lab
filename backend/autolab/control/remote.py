"""One authenticated engine session. Accept replies only to the current turn."""

import asyncio
import json
import secrets
from dataclasses import asdict
from time import monotonic

from pydantic import TypeAdapter
from websockets.exceptions import ConnectionClosed

from autolab.wire import MAX_FRAME, TTL, Ask, Assignment, Registration, Search, Stats
from autolab_engine.gateway import GatewayError, GenerateRequest, GenerateResult
from autolab_engine.kinds import StepFailed
from autolab_engine.llm import LlmCallFailed, PromptTooLong
from autolab_engine.run import StepResult
from autolab_engine.web import searxng_search


class Disconnected(Exception):
    """The interrupted step needs a new worker."""


class Peer:
    def __init__(self, hello: Registration, socket):
        self.socket = socket
        self.id = hello.worker_id
        self.pool = hello.pool
        self.models = hello.models
        self.stats = hello.stats
        self.seen = monotonic()
        self.last_assigned = 0.0
        self.closed = asyncio.Event()
        self.pending = None
        self.turn = None
        self.in_step = False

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
        if len(data.encode()) > MAX_FRAME:
            raise StepFailed("worker message exceeds the size limit")
        self.pending = asyncio.get_running_loop().create_future()
        try:
            await self.socket.send(data)
            return await self.pending
        except ConnectionClosed:
            raise Disconnected from None
        finally:
            self.pending = None

    async def generate(self, request: GenerateRequest) -> GenerateResult:
        # Only the local, unauthenticated Ollama adapter goes to the worker.
        kind, body = await self.exchange("ollama", asdict(request) | {"secret_id": None})
        if kind == "unavailable":
            raise GatewayError("Ollama unavailable")
        if kind != "generated":
            raise Disconnected
        return TypeAdapter(GenerateResult).validate_python(body)

    async def step(self, *, task, pipeline, step, step_index, outputs, model, llm, services, note):
        if pipeline.format == 2:
            instructions, search = await services.bindings.resolve(pipeline, step)
        else:
            instructions, search = services.instructions, services.search
        job = Assignment(
            task=task,
            pipeline=pipeline,
            step_id=step.id,
            step_index=step_index,
            outputs=outputs,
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
