"""The backend records each attempt and owns all hosted model credentials."""

import asyncio
import json
import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.config import Settings
from autolab.control.remote import Disconnected
from autolab.control.scheduler import Lease
from autolab.db.models import (
    AccountGateway,
    LlmCall,
    LlmResponse,
    Model,
    ModelProvider,
    Task,
    WorkspaceGateway,
)
from autolab.db.models.enums import LlmCallStatus, TaskStatus
from autolab.gateway_store import GatewayStore, StoreError
from autolab.logstore import LogStore
from autolab.services.gateways import endpoints
from autolab_engine.budget import Speed, add_model_budget, estimate_tokens, fit_to_window
from autolab_engine.gateway import (
    Adapter,
    ChatAdapter,
    GatewayError,
    GenerateRequest,
    Message,
    RateLimited,
)
from autolab_engine.llm import CallResult, LlmCallFailed, PromptTooLong, parse_answer

log = logging.getLogger(__name__)

SessionFactory = Callable[[], AsyncSession]


class TaskCancelled(Exception):
    """The task was cancelled while the worker was busy with it."""


@dataclass
class _Job:
    call_id: int
    task_id: int
    messages: list[Message]
    schema: dict[str, Any] | None
    params: dict[str, Any]
    lease: Lease | None


class LlmManager:
    def __init__(
        self,
        session_factory: SessionFactory,
        log_store: LogStore,
        adapters: dict[str, Adapter],
        *,
        settings: Settings | None = None,
    ) -> None:
        self.session_factory = session_factory
        self.log_store = log_store
        self.adapters = adapters
        self.settings = settings
        self.speeds: dict[int, Speed] = {}  # by model id

    async def call(
        self,
        *,
        task_id: int,
        step_index: int,
        model_id: int,
        messages: list[Message],
        schema: dict[str, Any] | None,
        params: dict[str, Any],
        attempt: int,
        lease: Lease | None = None,
    ) -> CallResult:
        """Each retry takes a new rate slot. Check the grant after any wait."""
        async with self.session_factory() as db:
            if lease and await lease.verify(db) == TaskStatus.CANCELLED:
                raise TaskCancelled
            call = LlmCall(
                task_id=task_id,
                step_index=step_index,
                model_id=model_id,
                attempt=attempt,
                response_schema=schema,
                params=params,
            )
            db.add(call)
            await db.commit()
            call_id = call.id

        job = _Job(call_id, task_id, messages, schema, params, lease)
        try:
            while True:
                if lease:
                    await lease.wait_for_quota()
                if lease and lease.slot:
                    lease.waiting_for_quota = True
                    try:
                        await lease.slot.acquire()
                    finally:
                        lease.waiting_for_quota = False
                try:
                    if lease:
                        lease.calling = True
                    result = await self._run(model_id, job)
                finally:
                    if lease:
                        lease.calling = False
                        if lease.slot:
                            lease.slot.release()
                if result is not None:
                    return result
        except (TaskCancelled, LlmCallFailed, Disconnected):
            raise
        except Exception:
            log.exception("LLM call %s crashed", call_id)
            await self._set_status(call_id, LlmCallStatus.FAILED, error="internal error")
            raise LlmCallFailed("internal error") from None

    async def _set_status(self, call_id: int, status: LlmCallStatus, **values: Any) -> None:
        async with self.session_factory() as db:
            result = await db.execute(
                update(LlmCall)
                .where(
                    LlmCall.id == call_id,
                    LlmCall.status.in_([LlmCallStatus.QUEUED, LlmCallStatus.RUNNING]),
                )
                .values(status=status, **values)
            )
            if status == LlmCallStatus.RUNNING and not result.rowcount:
                raise TaskCancelled
            await db.commit()

    async def _generate(self, adapter, request, lease):
        if lease is None or lease.worker_api:
            return await adapter.generate(request)

        async def send():
            timeout = request.timeout_seconds or (
                self.settings.llm_timeout_seconds if self.settings else 300
            )
            try:
                async with asyncio.timeout(timeout + 15):
                    return await adapter.generate(request)
            except TimeoutError:
                raise GatewayError("Model deadline expired") from None

        # The provider may still be working after the caller stops waiting.
        # Keep the attempt in its provider budget, discard any late result.
        pending = asyncio.create_task(send())
        try:
            return await asyncio.shield(pending)
        except asyncio.CancelledError:
            lease.retain_request(pending)
            raise

    async def _run(self, model_id: int, job: _Job) -> CallResult | None:
        async with self.session_factory() as db:
            if job.lease:
                status = await job.lease.verify(db)
                if status == TaskStatus.RUNNING and job.lease.window.delay():
                    return None
            task = await db.get(Task, job.task_id)
            row = (
                await db.execute(
                    select(Model, ModelProvider)
                    .join(ModelProvider, ModelProvider.id == Model.provider_id)
                    .where(Model.id == model_id)
                )
            ).one()
            model, provider = row
            account = await db.get(AccountGateway, provider.id)
            grant = None
            if account and task:
                grant = await db.get(WorkspaceGateway, (task.workspace_id, provider.id))

        # Cancelled while waiting in the queue: do not run it.
        if (
            task is None
            or task.status != TaskStatus.RUNNING
            or task.model_id != model_id
            or (job.lease and (job.lease.provider != provider.id or job.lease.task_id != task.id))
        ):
            await self._set_status(job.call_id, LlmCallStatus.CANCELLED)
            raise TaskCancelled

        key = None
        adapter = self.adapters.get(provider.adapter)
        if job.lease and job.lease.worker_api:
            if (
                account
                or provider.secret_id
                or provider.adapter != job.lease.worker_api
                or not job.lease.peer.supports(provider.id, provider.adapter, model.name)
            ):
                message = "Provider configuration changed during this task"
                await self._set_status(job.call_id, LlmCallStatus.FAILED, error=message)
                raise LlmCallFailed(message)
            adapter = job.lease.peer
        if account:
            # Resolve each call again. A key may have changed since the previous step.
            if (
                not self.settings
                or not grant
                or not account.owner_id
                or not provider.secret_id
                or task.model_id != model.id
                or task.status != TaskStatus.RUNNING
                or model.base_url is not None
                or not model.available
                or (provider.adapter, provider.base_url) not in endpoints(self.settings).values()
            ):
                adapter = None
            else:
                try:
                    key = await GatewayStore(self.settings).read(provider, account.owner_id)
                    adapter = ChatAdapter(
                        self.settings.llm_timeout_seconds,
                        {provider.secret_id: (provider.base_url, key)},
                        anthropic=provider.adapter == "anthropic",
                    )
                except StoreError:
                    adapter = None
            if adapter is None:
                message = "Gateway access or key unavailable"
                await self._set_status(
                    job.call_id, LlmCallStatus.FAILED, error=message, finished_at=datetime.now(UTC)
                )
                raise LlmCallFailed(message)
        if adapter is None:
            message = f"no adapter for provider '{provider.name}' ({provider.adapter}) yet"
            await self._set_status(job.call_id, LlmCallStatus.FAILED, error=message)
            raise LlmCallFailed(message)

        prompt_tokens = estimate_tokens(job.messages)
        try:
            params = fit_to_window(
                add_model_budget(job.params, model), prompt_tokens, model.context_length
            )
        except PromptTooLong as exc:
            await self._set_status(job.call_id, LlmCallStatus.FAILED, error=str(exc))
            raise

        request = GenerateRequest(
            model=model.name,
            base_url=model.base_url or provider.base_url,
            secret_id=provider.secret_id,
            messages=job.messages,
            schema=job.schema,
            # Adapters can use the catalog window to avoid silent truncation.
            params={**params, "context_length": model.context_length},
            timeout_seconds=self.speeds.setdefault(model_id, Speed()).timeout(
                prompt_tokens, params.get("max_tokens")
            ),
        )
        # A concurrent task can take the last slot during DB or vault I/O.
        # Wait again and recheck permissions before using a credential.
        if job.lease:
            if not job.lease.peer.live():
                raise Disconnected
            if not job.lease.window.try_start():
                return None
        # The row keeps the limit really sent (it may be lower than asked).
        await self._set_status(
            job.call_id, LlmCallStatus.RUNNING, started_at=datetime.now(UTC), params=params
        )
        await self.log_store.create(job.call_id, request.as_log())

        try:
            result = await self._generate(adapter, request, job.lease)
            # Never persist an upstream response that echoes a personal credential.
            if key and (key in result.text or json.dumps(key)[1:-1] in json.dumps(result.raw)):
                raise GatewayError("unsafe gateway response")
        except GatewayError as exc:
            if isinstance(exc, RateLimited) and job.lease:
                job.lease.window.defer(exc.retry_after)
            # Full error in the system log, a short safe one in the DB.
            log.warning("LLM call %s (task %s) failed: %s", job.call_id, job.task_id, exc)
            await self._set_status(
                job.call_id,
                LlmCallStatus.FAILED,
                error="The model did not answer",
                finished_at=datetime.now(UTC),
            )
            raise LlmCallFailed("The model did not answer") from exc

        self.speeds[model_id].learn(result)
        data, valid = parse_answer(result.text, job.schema)
        async with self.session_factory() as db:
            if job.lease and await job.lease.verify(db) == TaskStatus.CANCELLED:
                raise TaskCancelled
            if (
                not job.lease
                and await db.scalar(
                    select(Task.status).where(Task.id == job.task_id).with_for_update()
                )
                != TaskStatus.RUNNING
            ):
                raise TaskCancelled
            # The response row and status 'done' together (schema_design.md,
            # "Normalization": done <=> a response row exists).
            db.add(
                LlmResponse(
                    call_id=job.call_id,
                    input_tokens=result.input_tokens,
                    output_tokens=result.output_tokens,
                    finish_reason=result.finish_reason,
                    valid_json=valid if job.schema is not None else None,
                )
            )
            await db.execute(
                update(LlmCall)
                .where(LlmCall.id == job.call_id)
                .values(status=LlmCallStatus.DONE, finished_at=datetime.now(UTC))
            )
            await db.commit()
        try:
            await self.log_store.add_response(job.call_id, {"text": result.text, "raw": result.raw})
        except Exception:
            log.exception("Could not save response log for call %s", job.call_id)
        return CallResult(job.call_id, result.text, data, result.finish_reason)


@dataclass
class TaskLlm:
    """Bind the engine to one task and its assigned gateway."""

    manager: LlmManager
    task_id: int
    model_id: int
    lease: Lease | None = None

    async def call(
        self,
        *,
        step_index: int,
        messages: list[Message],
        schema: dict[str, Any] | None,
        params: dict[str, Any],
        attempt: int,
    ) -> CallResult:
        return await self.manager.call(
            task_id=self.task_id,
            step_index=step_index,
            model_id=self.model_id,
            lease=self.lease,
            messages=messages,
            schema=schema,
            params=params,
            attempt=attempt,
        )
