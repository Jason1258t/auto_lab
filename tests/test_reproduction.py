"""Cross-layer contracts for accepted research, provenance and workspace forks."""

import hashlib
from pathlib import Path

import pytest
from sqlalchemy import select

from autolab.db.models import PipelineVersion, Task, WorkRevision
from tests.test_publications import API, publish, publisher
from tests.test_reviews import lab, review  # noqa: F401
from tests.test_workspaces import W, create


@pytest.fixture
async def study(client, lab):  # noqa: F811
    ann, task = lab["ann"], lab["task"]
    assert (await review(client, task, lab["bob"], result="accepted")).is_success
    result = await publish(client, ann, task, await publisher(client, ann))
    assert result.status_code == 201
    return {**lab, "publication": f"publication:{result.json()['id']}", "work": f"work:{task}"}


async def test_method_visibility_and_explicit_release(client, study):
    ann, bob, task = study["ann"], study["bob"], study["task"]
    article = f"{API}/methods/{study['publication']}"
    work = f"{API}/methods/{study['work']}"
    assert (await client.get(work)).status_code == 404
    assert (await client.get(article)).status_code == 404
    assert (await client.post(f"{W}/{study['ws']}/make-public", headers=ann.headers)).is_success
    response = await client.get(article)
    assert response.status_code == 200
    data = response.json()
    assert data["input"] is None and data["title"] == "Why the sky is blue"
    assert (
        not {"workspace_id", "task_id", "provider_id", "model_id", "user_id", "file_path"}
        & data.keys()
    )
    assert "Why is the sky blue?" not in response.text
    assert data["pipeline_name"] == "research" and data["version_name"] == "1.0.0"
    assert (
        data["pipeline_sha256"]
        == hashlib.sha256(Path("pipelines/research/1.0.0.yaml").read_bytes()).hexdigest()
    )
    assert data["steps"] and data["quote_count"] and data["source_count"]
    assert data["origin"]["revision"] == 1
    assert data["origin"]["source"] == study["publication"]
    url = f"{API}/tasks/{task}/share-input"
    body = {"revision": 1, "shared": True}
    assert (await client.put(url, headers=bob.headers, json=body)).status_code == 403
    assert (
        await client.put(url, headers=ann.headers, json={**body, "revision": 2})
    ).status_code == 409
    assert (await client.put(url, headers=ann.headers, json=body)).status_code == 204
    assert (await client.get(article)).json()["input"] == "Why is the sky blue?"
    assert (await client.get(work)).json()["input"] == "Why is the sky blue?"
    assert (
        await client.put(url, headers=ann.headers, json={**body, "shared": False})
    ).status_code == 204
    assert (await client.get(article)).json()["input"] is None


async def test_reproduction_pins_method_revalidates_and_runs_only_on_request(client, study, db):
    bob = study["bob"]
    assert (
        await client.post(f"{W}/{study['ws']}/make-public", headers=study["ann"].headers)
    ).is_success
    source = await db.get(Task, study["task"])
    v = await db.get(PipelineVersion, source.pipeline_version_id)
    db.add(
        PipelineVersion(
            pipeline_id=v.pipeline_id,
            version_name="2.0.0",
            version_code=v.version_code + 1,
            file_path="unused",
            file_hash="newer",
        )
    )
    await db.commit()
    response = await client.get(f"{API}/methods/{study['publication']}")
    assert response.status_code == 200
    method = response.json()
    target = await create(client, bob, "Verification")
    path = f"{W}/{target}"
    body = dict(
        title=source.title,
        input=source.input,
        pipeline_id=v.pipeline_id,
        model_id=source.model_id,
        provider_id=1,
        pipeline_version_id=v.id,
        origin=method["origin"],
    )

    async def draft(**changes):
        return await client.post(path + "/tasks", headers=bob.headers, json={**body, **changes})

    preview = f"{path}/pipelines/{v.pipeline_id}/inputs"
    assert (
        await client.get(
            preview,
            headers=bob.headers,
            params={"pipeline_version_id": v.id, "source": study["publication"]},
        )
    ).is_success
    assert (await draft(origin=None)).status_code == 409
    assert (await draft(origin={**body["origin"], "revision": 2})).status_code == 409
    assert (await draft(origin={**body["origin"], "sha256": "0" * 64})).status_code == 409
    assert (await draft(origin={**body["origin"], "source": "work:999999"})).status_code == 404
    assert (await draft(model_id=999999)).status_code == 404
    assert (await draft(resource_ids=[999999])).status_code == 422
    assert (
        await client.post(f"{W}/{study['ws']}/tasks", headers=bob.headers, json=body)
    ).status_code == 403
    created = await draft()
    assert created.status_code == 201
    task = created.json()["id"]
    url = f"{API}/tasks/{task}"
    detail = (await client.get(url, headers=bob.headers)).json()
    assert detail["origin"] == method["origin"] and detail["pipeline_version_id"] == v.id
    assert detail["status"] == "draft" and detail["steps"] == [] and detail["reviewer_id"] == bob.id
    assert not await study["worker"].run_once()
    assert (await client.post(url + "/queue", headers=bob.headers)).is_success
    assert await study["worker"].run_once()
    assert (await review(client, task, bob, result="accepted")).is_success
    repeated = (await client.get(f"{API}/methods/work:{task}", headers=bob.headers)).json()
    assert repeated["origin"]["sha256"] == method["origin"]["sha256"]
    Path(v.file_path).write_text("changed")
    assert (await draft()).status_code == 409


async def test_archive_fork_copies_only_public_evidence_and_keeps_source_free(
    client, study, make_user
):
    reader, ann = await make_user("reader"), study["ann"]
    url = f"{W}/{study['ws']}"

    async def fork(user):
        return await client.post(
            url + "/fork", headers=user.headers if user else {}, json={"name": "My lab"}
        )

    assert (await fork(reader)).status_code == 404
    assert (await client.post(url + "/make-public", headers=ann.headers)).is_success
    assert (await fork(None)).status_code == 401
    assert (await client.post(url + "/archive", headers=ann.headers)).is_success
    response = await fork(reader)
    assert response.status_code == 201
    copy = response.json()
    assert copy["forked_from_id"] == study["ws"] and copy["id"] != study["ws"]
    assert copy["visibility"] == "private" and copy["owner_id"] == reader.id
    assert copy["archived_at"] is None and copy["name"] == "My lab"
    assert (await client.get(url)).json()["owner_id"] is None
    target = f"{W}/{copy['id']}"
    assert (await client.get(target + "/snapshot", headers=ann.headers)).status_code == 404
    for collection in ("tasks", "members", "resources", "works"):
        assert (await client.get(target + "/" + collection, headers=reader.headers)).json() == []
    files = (await client.get(target + "/files", headers=reader.headers)).json()
    assert len(files) == 1
    data = await client.get(target + "/snapshot", headers=reader.headers)
    assert (
        data.json()
        == (
            await client.get(target + f"/files/{files[0]['id']}/download", headers=reader.headers)
        ).json()
    )
    (work,) = data.json()["works"]
    assert work["sources"][0]["quotes"] and work["text"]
    assert work["method"]["origin"]["source"] == study["work"]
    assert "Why is the sky blue?" not in data.text
    assert (
        await client.patch(target, headers=reader.headers, json={"name": "Independent"})
    ).is_success
    assert (await client.get(url)).json()["name"] == "Lab"


async def test_fork_filters_unaccepted_even_for_owner(client, lab):  # noqa: F811
    url = f"{W}/{lab['ws']}"
    headers = lab["ann"].headers
    assert (await client.post(url + "/make-public", headers=headers)).is_success
    assert (
        await client.get(f"{API}/methods/work:{lab['task']}", headers=headers)
    ).status_code == 404
    response = await client.post(url + "/fork", headers=headers, json={"name": "Copy"})
    assert response.status_code == 201
    assert (await client.get(f"{W}/{response.json()['id']}/snapshot", headers=headers)).json()[
        "works"
    ] == []


async def test_missing_result_rolls_back_whole_fork(client, study, db):
    headers = study["ann"].headers
    url = f"{W}/{study['ws']}"
    assert (await client.post(url + "/make-public", headers=headers)).is_success
    work = await db.scalar(select(WorkRevision).where(WorkRevision.task_id == study["task"]))
    Path(work.file_path).unlink()
    response = await client.post(url + "/fork", headers=headers, json={"name": "Incomplete"})
    assert response.status_code == 409
    assert (await client.get(W + "?scope=mine&q=Incomplete", headers=headers)).json() == []


async def test_fork_can_still_reproduce_after_original_deletion(client, lab, db):  # noqa: F811
    ann, bob, task = lab["ann"], lab["bob"], lab["task"]
    assert (await review(client, task, bob, result="accepted")).is_success
    path = f"{W}/{lab['ws']}"
    assert (await client.post(path + "/make-public", headers=ann.headers)).is_success
    share = f"{API}/tasks/{task}/share-input"
    assert (
        await client.put(share, headers=ann.headers, json={"revision": 1, "shared": True})
    ).is_success
    fork = await client.post(path + "/fork", headers=bob.headers, json={"name": "My copy"})
    copy = f"{W}/{fork.json()['id']}"
    model = (await db.get(Task, task)).model_id
    assert (await client.delete(f"{API}/tasks/{task}", headers=ann.headers)).is_success
    method = (await client.get(copy + "/snapshot", headers=bob.headers)).json()["works"][0][
        "method"
    ]
    assert method["input"] == "Why is the sky blue?"
    body = {
        key: method[key]
        for key in ("title", "input", "origin", "pipeline_id", "pipeline_version_id")
    }
    response = await client.post(
        copy + "/tasks", headers=bob.headers, json={**body, "model_id": model, "provider_id": 1}
    )
    assert response.status_code == 201
    detail = (await client.get(f"{API}/tasks/{response.json()['id']}", headers=bob.headers)).json()
    assert detail["origin"] == {**method["origin"], "source": None}


async def test_closed_publication_is_result_only_even_for_forks(client, study, db, make_user):
    reader = await make_user("reader")
    ann, task = study["ann"], study["task"]
    article = int(study["publication"].split(":")[1])
    path = f"{API}/publications/{article}"
    assert (await client.get(path)).json()["method_available"] is False
    for headers in ({}, ann.headers, reader.headers):
        assert (
            await client.get(f"{API}/methods/{study['publication']}", headers=headers)
        ).status_code == 404
    assert (
        await client.put(
            f"{API}/tasks/{task}/share-input",
            headers=ann.headers,
            json={"revision": 1, "shared": True},
        )
    ).status_code == 409
    assert (await client.post(path + "/fork", json={"name": "Test"})).status_code == 401
    result = await client.post(path + "/fork", headers=reader.headers, json={"name": "Follow-up"})
    assert result.status_code == 201
    copy = result.json()
    assert (
        copy["forked_from_id"] is None and copy["has_snapshot"] and copy["visibility"] == "private"
    )
    assert not copy["description"]
    target = f"{W}/{copy['id']}"
    data = await client.get(target + "/snapshot", headers=reader.headers)
    for forbidden in (
        "workspace_id",
        "task_id",
        "pipeline",
        "fake-model",
        "Why is the sky blue?",
        "resource_kinds",
        "revision",
    ):
        assert forbidden not in data.text
    saved = data.json()["article"]
    assert saved["title"] == "Why the sky is blue" and saved["publisher"] == "Ann Lab"
    assert (
        saved["text"] == (await client.get(path)).json()["text"] and saved["sources"][0]["quotes"]
    )
    assert data.json()["works"] == []
    source = await db.get(Task, task)
    version = await db.get(PipelineVersion, source.pipeline_version_id)
    body = dict(
        title="Independent study",
        input="My question",
        model_id=source.model_id,
        provider_id=1,
        pipeline_id=version.pipeline_id,
        pipeline_version_id=version.id,
    )
    for ref in (study["work"], study["publication"]):
        response = await client.post(
            target + "/tasks",
            headers=reader.headers,
            json={**body, "origin": {"source": ref, "revision": 1, "sha256": saved["sha256"]}},
        )
        assert response.status_code == 404
    response = await client.post(
        target + "/tasks", headers=reader.headers, json={**body, "based_on_publication_id": article}
    )
    assert response.status_code == 201
    detail = (
        await client.get(f"{API}/tasks/{response.json()['id']}", headers=reader.headers)
    ).json()
    assert detail["origin"] == {
        "source": study["publication"],
        "revision": None,
        "sha256": saved["sha256"],
    }
    assert detail["status"] == "draft" and detail["input"] == "My question"


async def test_public_fork_only_imports_owner_selected_text(client, study, db):
    from autolab.db.models.tasks import TaskResource
    from autolab.services.resources import insert_resource

    ws, task = study["ws"], study["task"]
    owner = study["ann"].headers
    lab_url = f"{W}/{ws}"
    assert (await client.post(lab_url + "/make-public", headers=owner)).is_success
    ids = []
    for kind, body in [
        ("skill", "Verify each claim."),
        ("context", "Private notes"),
        ("mcp_search", "private_alias"),
    ]:
        row = await insert_resource(db, ws, kind, kind, body)
        ids.append(row.id)
        db.add(TaskResource(workspace_id=ws, task_id=task, resource_id=row.id))
    await db.commit()

    async def share(selected):
        return await client.put(
            f"{API}/tasks/{task}/share-input",
            headers=owner,
            json={"shared": True, "revision": 1, "resource_ids": selected},
        )

    for invalid in ([ids[2]], [99999]):
        assert (await share(invalid)).status_code == 422
    assert (await share(ids[:1])).is_success
    method = await client.get(f"{API}/methods/{study['publication']}")
    assert "private_alias" not in method.text and "Private notes" not in method.text
    assert method.json()["shared_text"] == [
        {"kind": "skill", "name": "skill", "content": "Verify each claim."}
    ]
    headers = study["bob"].headers
    copy = await client.post(
        lab_url + "/fork", headers=headers, json={"name": "Tools", "install_text": True}
    )
    assert copy.status_code == 201
    (copied,) = (await client.get(f"{W}/{copy.json()['id']}/resources", headers=headers)).json()
    assert copied["content"] == "Verify each claim." and copied["id"] not in ids
    assert (await share([])).is_success
    assert (await client.get(f"{API}/methods/{study['publication']}")).json()["shared_text"] == []
