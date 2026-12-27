"""Tasks API: who can do what, and which status changes are allowed."""

from pathlib import Path

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models import Pipeline, PipelineVersion, Publication, Publisher, Work
from autolab_engine.pipelines import file_hash
from tests.conftest import ApiUser, Catalog

API = "/api/v1"


def code(response: httpx.Response) -> str:
    return response.json()["error"]["code"]


async def workspace(client: httpx.AsyncClient, owner: ApiUser) -> int:
    return (
        await client.post(f"{API}/workspaces", json={"name": "Lab"}, headers=owner.headers)
    ).json()["id"]


async def add_member(client, ws: int, owner: ApiUser, user: ApiUser, *roles: str) -> None:
    await client.post(
        f"{API}/workspaces/{ws}/members",
        json={"username_or_email": user.username},
        headers=owner.headers,
    )
    for role in roles:
        await client.put(
            f"{API}/workspaces/{ws}/members/{user.id}/roles/{role}", headers=owner.headers
        )


async def new_task(
    client: httpx.AsyncClient, ws: int, by: ApiUser, catalog: Catalog, **extra
) -> httpx.Response:
    body = {
        "title": "Why is the sky blue?",
        "input": "Explain Rayleigh scattering with sources.",
        "pipeline_id": catalog.pipeline_id,
        "provider_id": 1,
        "model_id": catalog.model_id,
        **extra,
    }
    return await client.post(f"{API}/workspaces/{ws}/tasks", json=body, headers=by.headers)


async def test_create_and_read(client: httpx.AsyncClient, make_user, catalog: Catalog) -> None:
    ann, bob = await make_user("ann"), await make_user("bob")
    ws = await workspace(client, ann)
    await add_member(client, ws, ann, bob)

    created = await new_task(client, ws, ann, catalog)
    assert created.status_code == 201
    task = created.json()
    assert task["status"] == "draft"
    assert task["pipeline_name"] == "research"
    assert task["pipeline_version"] == "1.0.0"
    assert task["reviewer_id"] == ann.id  # the creator by default

    # Members read tasks; the list is newest first.
    second = (await new_task(client, ws, ann, catalog, title="Second")).json()
    listed = await client.get(f"{API}/workspaces/{ws}/tasks", headers=bob.headers)
    assert [t["id"] for t in listed.json()] == [second["id"], task["id"]]
    detail = await client.get(f"{API}/tasks/{task['id']}", headers=bob.headers)
    assert detail.json()["steps"] == []
    # The plan comes from the pipeline file, before any step has run.
    plan = [(s["step_id"], s["kind"]) for s in detail.json()["plan"]]
    assert plan[0] == ("plan", "plan")
    assert plan[-1][0] == "write"


def test_step_names_after_revisions() -> None:
    """Rows after the pipeline steps repeat the steps from rerun_start."""
    from autolab.services.tasks import Plan, PlanStep

    names = ["plan", "search", "synthesize", "write"]
    plan = Plan(tuple(PlanStep(n, n) for n in names), rerun_start=2)
    at = [plan.step_at(i).step_id for i in range(8)]  # type: ignore[union-attr]
    assert at == [
        "plan",
        "search",
        "synthesize",
        "write",
        "synthesize",
        "write",
        "synthesize",
        "write",
    ]


async def test_who_can_create(client: httpx.AsyncClient, make_user, catalog: Catalog) -> None:
    ann, ed, mem = await make_user("ann"), await make_user("eddy"), await make_user("mem")
    out = await make_user("out")
    ws = await workspace(client, ann)
    await add_member(client, ws, ann, ed, "editor")
    await add_member(client, ws, ann, mem, "reviewer")

    assert (await new_task(client, ws, ed, catalog)).status_code == 201
    assert (await new_task(client, ws, mem, catalog)).status_code == 403
    assert (await new_task(client, ws, out, catalog)).status_code == 404


async def test_tasks_hidden_in_public_workspace(
    client: httpx.AsyncClient, make_user, catalog: Catalog
) -> None:
    ann, out = await make_user("ann"), await make_user("out")
    ws = await workspace(client, ann)
    task_id = (await new_task(client, ws, ann, catalog)).json()["id"]
    await client.post(f"{API}/workspaces/{ws}/make-public", headers=ann.headers)

    # Only works are public, not tasks.
    assert (await client.get(f"{API}/tasks/{task_id}", headers=out.headers)).status_code == 404
    listed = await client.get(f"{API}/workspaces/{ws}/tasks", headers=out.headers)
    assert listed.status_code == 403


async def test_create_checks(
    client: httpx.AsyncClient, make_user, catalog: Catalog, db: AsyncSession
) -> None:
    ann, out = await make_user("ann"), await make_user("out")
    ws = await workspace(client, ann)

    assert code(await new_task(client, ws, ann, catalog, model_id=999_999)) == "model_not_found"
    assert code(await new_task(client, ws, ann, catalog, reviewer_id=out.id)) == (
        "reviewer_not_member"
    )
    no_reviewer = await new_task(client, ws, ann, catalog, reviewer_id=None)
    assert no_reviewer.json()["reviewer_id"] is None

    empty = Pipeline(name="empty_pipeline")
    db.add(empty)
    await db.commit()
    assert code(await new_task(client, ws, ann, catalog, pipeline_id=empty.id)) == (
        "pipeline_has_no_versions"
    )


async def test_newest_pipeline_version(
    client: httpx.AsyncClient, make_user, catalog: Catalog, db: AsyncSession
) -> None:
    ann = await make_user("ann")
    ws = await workspace(client, ann)
    db.add(
        PipelineVersion(
            pipeline_id=catalog.pipeline_id,
            version_name="1.1.0",
            version_code=2,
            file_path="pipelines/research/1.1.0.yaml",
            file_hash=file_hash(Path("pipelines/research/1.1.0.yaml")),
        )
    )
    await db.commit()
    assert (await new_task(client, ws, ann, catalog)).json()["pipeline_version"] == "1.1.0"


async def test_edit_only_draft(client: httpx.AsyncClient, make_user, catalog: Catalog) -> None:
    ann, bob = await make_user("ann"), await make_user("bob")
    ws = await workspace(client, ann)
    await add_member(client, ws, ann, bob, "reviewer")
    task_id = (await new_task(client, ws, ann, catalog)).json()["id"]

    edited = await client.patch(
        f"{API}/tasks/{task_id}", json={"title": "Better title"}, headers=ann.headers
    )
    assert edited.json()["title"] == "Better title"

    await client.post(f"{API}/tasks/{task_id}/queue", headers=ann.headers)
    late = await client.patch(f"{API}/tasks/{task_id}", json={"title": "X"}, headers=ann.headers)
    assert code(late) == "task_not_draft"
    # The reviewer can still change.
    reviewer = await client.patch(
        f"{API}/tasks/{task_id}", json={"reviewer_id": bob.id}, headers=ann.headers
    )
    assert reviewer.json()["reviewer_id"] == bob.id


async def test_queue_and_cancel(client: httpx.AsyncClient, make_user, catalog: Catalog) -> None:
    ann = await make_user("ann")
    ws = await workspace(client, ann)
    task_id = (await new_task(client, ws, ann, catalog)).json()["id"]

    assert code(await client.post(f"{API}/tasks/{task_id}/cancel", headers=ann.headers)) == (
        "task_not_cancellable"
    )
    queued = await client.post(f"{API}/tasks/{task_id}/queue", headers=ann.headers)
    assert queued.json()["status"] == "queued"
    assert code(await client.post(f"{API}/tasks/{task_id}/queue", headers=ann.headers)) == (
        "task_not_draft"
    )
    cancelled = await client.post(f"{API}/tasks/{task_id}/cancel", headers=ann.headers)
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["finished_at"] is not None


async def test_delete(
    client: httpx.AsyncClient, make_user, catalog: Catalog, db: AsyncSession
) -> None:
    ann = await make_user("ann")
    ws = await workspace(client, ann)
    task = (await new_task(client, ws, ann, catalog)).json()

    assert (
        await client.delete(f"{API}/tasks/{task['id']}", headers=ann.headers)
    ).status_code == 204
    assert (await client.get(f"{API}/tasks/{task['id']}", headers=ann.headers)).status_code == 404
    log = await client.get(f"{API}/workspaces/{ws}/activity", headers=ann.headers)
    assert (log.json()[0]["action"], log.json()[0]["target_label"]) == (
        "task_deleted",
        task["title"],
    )

    # A published work protects its task.
    published = (await new_task(client, ws, ann, catalog)).json()["id"]
    publisher = Publisher(name="Ann Lab", owner_id=ann.id)
    db.add_all([Work(task_id=published), publisher])
    await db.flush()
    db.add(Publication(work_id=published, publisher_id=publisher.id, title="Public"))
    await db.commit()
    blocked = await client.delete(f"{API}/tasks/{published}", headers=ann.headers)
    assert code(blocked) == "task_published"


async def test_failed_task(
    client: httpx.AsyncClient, make_user, catalog: Catalog, db: AsyncSession
) -> None:
    """The worker sets 'failed'; it is final like 'cancelled'."""
    from autolab.db.models import Task
    from autolab.db.models.enums import TaskStatus

    ann = await make_user("ann")
    ws = await workspace(client, ann)
    task_id = (await new_task(client, ws, ann, catalog)).json()["id"]
    task = await db.get(Task, task_id)
    task.status = TaskStatus.FAILED
    await db.commit()

    assert (await client.get(f"{API}/tasks/{task_id}", headers=ann.headers)).json()["status"] == (
        "failed"
    )
    assert code(await client.post(f"{API}/tasks/{task_id}/cancel", headers=ann.headers)) == (
        "task_not_cancellable"
    )
    assert (await client.delete(f"{API}/tasks/{task_id}", headers=ann.headers)).status_code == 204


async def test_workspace_provider_and_model_must_match(client, make_user, catalog, db):
    from autolab.db.models import Model, ModelProvider

    owner = await make_user("owner")
    ws = await workspace(client, owner)
    provider = ModelProvider(name="Alternate", adapter="openai_compatible")
    db.add(provider)
    await db.flush()
    model = Model(provider_id=provider.id, name="test-model", context_length=4096)
    db.add(model)
    await db.commit()
    pair = {"provider_id": provider.id, "model_id": model.id}
    result = await client.get(
        f"{API}/models",
        params={"workspace_id": ws, "provider_id": provider.id},
        headers=owner.headers,
    )
    assert [row["id"] for row in result.json()] == [model.id]
    mismatch = await new_task(client, ws, owner, catalog, provider_id=provider.id)
    assert mismatch.status_code == 422 and code(mismatch) == "model_provider_mismatch"
    created = await new_task(client, ws, owner, catalog, **pair)
    assert created.json()["provider_id"] == provider.id
    url = f"{API}/tasks/{created.json()['id']}"
    for invalid in [{"provider_id": 1}, {"model_id": catalog.model_id}, pair | {"provider_id": 1}]:
        bad = await client.patch(url, json=invalid, headers=owner.headers)
        assert bad.status_code == 422 and code(bad) == "model_provider_mismatch"
    updated = await client.patch(
        url, json={"provider_id": 1, "model_id": catalog.model_id}, headers=owner.headers
    )
    assert updated.json()["provider_id"] == 1
    assert (await client.post(f"{url}/queue", headers=owner.headers)).json()["provider_id"] == 1
    assert (await client.patch(url, json=pair, headers=owner.headers)).status_code == 409


async def test_departing_reviewers_and_version_change(client, make_user, catalog, db):
    ann, bob = await make_user("ann"), await make_user("bob")
    ws = await workspace(client, ann)
    root = f"{API}/workspaces/{ws}"
    await add_member(client, ws, ann, bob)
    task = (
        await new_task(
            client, ws, ann, catalog, reviewer_id=bob.id, pipeline_version_id=catalog.version_id
        )
    ).json()
    path = f"{API}/tasks/{task['id']}"
    assert (await client.post(root + "/leave", headers=bob.headers)).status_code == 204
    assert (await client.get(path, headers=ann.headers)).json()["reviewer_id"] is None
    await add_member(client, ws, ann, bob)
    assert (
        await client.patch(path, headers=ann.headers, json={"reviewer_id": bob.id})
    ).status_code == 200
    assert (await client.delete(f"{root}/members/{bob.id}", headers=ann.headers)).status_code == 204
    assert (await client.get(path, headers=ann.headers)).json()["reviewer_id"] is None
    preview = (
        f"{root}/pipelines/{catalog.pipeline_id}/inputs?pipeline_version_id={catalog.version_id}"
    )
    assert (await client.get(preview, headers=ann.headers)).status_code == 200
    file = Path("pipelines/research/1.1.0.yaml")
    db.add(
        PipelineVersion(
            pipeline_id=catalog.pipeline_id,
            version_name="1.1.0",
            version_code=2,
            file_path=str(file),
            file_hash=file_hash(file),
        )
    )
    await db.commit()
    assert code(await client.get(preview, headers=ann.headers)) == "pipeline_changed"
    assert (
        code(await new_task(client, ws, ann, catalog, pipeline_version_id=catalog.version_id))
        == "pipeline_changed"
    )


async def test_public_transfer_clears_grants_and_assignment(client, make_user, catalog, db):
    from sqlalchemy import select

    from autolab.db.models import AccountGateway, WorkspaceGateway

    ann, bob = await make_user("ann"), await make_user("bob")
    ws = await workspace(client, ann)
    root = f"{API}/workspaces/{ws}"
    task = (await new_task(client, ws, ann, catalog)).json()
    db.add(AccountGateway(provider_id=1, name="fixture", owner_id=bob.id))
    await db.flush()
    db.add(WorkspaceGateway(provider_id=1, workspace_id=ws))
    await db.commit()
    grants = select(WorkspaceGateway.provider_id).where(WorkspaceGateway.workspace_id == ws)
    for action in ["archive", "unarchive", "make-public", "archive"]:
        assert (await client.post(root + "/" + action, headers=ann.headers)).status_code == 200
        if action == "unarchive":
            assert await db.scalar(grants) == 1
    assert await db.scalar(grants) is None
    assert (await client.post(root + "/take", headers=bob.headers)).status_code == 200
    detail = (await client.get(f"{API}/tasks/{task['id']}", headers=bob.headers)).json()
    assert detail["reviewer_id"] is None and "queue" not in detail["allowed_actions"]
