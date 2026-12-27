from pathlib import Path

import pytest
from sqlalchemy.exc import IntegrityError

from autolab.db.models.tasks import TaskResource
from tests.test_tasks import API, add_member, new_task, workspace

ITEM = {"name": "Compact", "kind": "skill", "version": 1, "content": "Use short sentences."}


async def test_private_release_and_withdrawal(client, make_user):
    a, b = await make_user("a_user"), await make_user("b_user")
    saved = await client.post(f"{API}/library", json=ITEM, headers=a.headers)
    assert saved.status_code == 201
    url = f"{API}/library/{saved.json()['id']}/publish"
    assert (await client.get(f"{API}/library", headers=b.headers)).json() == []
    assert (await client.get(f"{API}/community", headers=b.headers)).json() == []
    assert (await client.post(url, headers=b.headers)).status_code == 404
    release = await client.post(url, headers=a.headers)
    assert release.status_code == 201
    assert (await client.post(url, headers=a.headers)).status_code == 409
    await client.post(
        f"{API}/library", json={**ITEM, "version": 2, "content": "Private"}, headers=a.headers
    )
    public = (await client.get(f"{API}/community", headers=b.headers)).json()
    assert len(public) == 1 and public[0]["content"] == ITEM["content"] and not public[0]["mine"]
    assert (await client.get(f"{API}/community")).status_code == 401
    url = f"{API}/community/{release.json()['id']}"
    assert (await client.delete(url, headers=b.headers)).status_code == 404
    assert (await client.delete(url, headers=a.headers)).status_code == 204
    assert (await client.get(f"{API}/community", headers=b.headers)).json() == []
    assert len((await client.get(f"{API}/library", headers=a.headers)).json()) == 2


async def test_private_pipeline_and_module(client, make_user):
    user = await make_user("author")

    async def save(kind, content):
        return await client.post(
            f"{API}/library", json={**ITEM, "kind": kind, "content": content}, headers=user.headers
        )

    assert (await save("pipeline", "invalid: yaml")).status_code == 422
    assert (
        await save("pipeline", Path("pipelines/code/1.0.0.yaml").read_text())
    ).status_code == 201
    assert (await save("mcp_search", "https://private.test")).status_code == 422
    assert (await save("mcp_search", "docs.search")).status_code == 201
    assert (await client.get(f"{API}/community", headers=user.headers)).json() == []


async def test_workspace_scope(client, make_user, catalog, db):
    a, b = await make_user("editor_a"), await make_user("editor_b")
    first, second = await workspace(client, a), await workspace(client, a)
    await add_member(client, first, a, b, "editor")
    url = f"{API}/workspaces/{first}/resources"
    item = {"name": "Clear", "kind": "skill", "content": "Use plain English."}
    saved = await client.post(url, json=item, headers=a.headers)
    assert saved.status_code == 201
    rid = saved.json()["id"]
    assert (await client.post(url, json=item, headers=a.headers)).status_code == 409
    assert (
        await client.post(
            url, json={**item, "kind": "mcp_search", "content": "docs"}, headers=b.headers
        )
    ).status_code == 403
    assert (await client.get(f"{API}/library", headers=a.headers)).json() == []
    assert (await client.get(f"{API}/community", headers=a.headers)).json() == []
    task = (await new_task(client, first, a, catalog, resource_ids=[rid])).json()
    detail = await client.get(f"{API}/tasks/{task['id']}", headers=b.headers)
    assert detail.json()["resources"] == [saved.json()]
    assert (await new_task(client, second, a, catalog, resource_ids=[rid])).status_code == 422
    other = (await new_task(client, second, a, catalog)).json()
    with pytest.raises(IntegrityError):
        async with db.begin_nested():
            db.add(TaskResource(workspace_id=second, task_id=other["id"], resource_id=rid))
            await db.flush()


async def test_package_stars_updates_and_author_search(client, make_user):
    author, reader = await make_user("dev_a"), await make_user("reader")

    async def publish(user, version):
        saved = await client.post(
            f"{API}/library",
            headers=user.headers,
            json={**ITEM, "version": version, "content": f"revision {version}"},
        )
        release = await client.post(
            f"{API}/library/{saved.json()['id']}/publish", headers=user.headers
        )
        assert release.status_code == 201
        return release.json()

    async def browse(**params):
        return (await client.get(f"{API}/community", headers=reader.headers, params=params)).json()

    first = await publish(author, 1)
    pkg = f"{API}/community/packages/{first['package_id']}"
    star = pkg + "/star"
    assert (await client.put(star)).status_code == 401
    for _ in range(2):
        assert (await client.put(star, headers=reader.headers)).status_code == 204
    assert (await browse())[0]["star_count"] == 1
    assert (await client.put(star, headers=author.headers)).status_code == 204
    metadata = {"title": "New title", "description": "An updated description"}
    assert (await client.patch(pkg, headers=reader.headers, json=metadata)).status_code == 404
    assert (await client.patch(pkg, headers=author.headers, json=metadata)).status_code == 204
    updated = await publish(author, 2)
    assert updated["package_id"] == first["package_id"] and updated["id"] != first["id"]
    assert updated["title"] == metadata["title"] and updated["star_count"] == 2
    other = await publish(reader, 1)
    assert other["package_id"] != first["package_id"]
    assert other["star_count"] == 0
    assert len(await browse()) == 2
    assert (await browse(sort="stars"))[0]["id"] == updated["id"]
    assert (await browse(sort="stars", before=updated["id"]))[0]["id"] == other["id"]
    assert await browse(author="dev%") == []
    selected = await browse(author="@DEV_")
    assert len(selected) == 1 and selected[0]["starred"]
    assert (
        selected[0]["author"] == "dev_a" and selected[0]["description"] == metadata["description"]
    )
    assert selected == await browse(starred=True)
    for _ in range(2):
        assert (await client.delete(star, headers=reader.headers)).status_code == 204
    assert await browse(starred=True) == []
    await client.delete(f"{API}/community/{updated['id']}", headers=author.headers)
    previous = (await browse(author="dev_a"))[0]
    assert previous["id"] == first["id"] and previous["star_count"] == 1
    assert not previous["starred"]


async def test_remove_only_unused_copies_in_own_workspace(client, make_user, catalog):
    owner, editor = await make_user("owner"), await make_user("editor")
    ws, other = await workspace(client, owner), await workspace(client, owner)
    await add_member(client, ws, owner, editor, "editor")
    url = f"{API}/workspaces/{ws}/resources"
    item = {"name": "Clear", "kind": "skill", "content": "Use plain English."}
    saved = await client.post(url, json=item, headers=owner.headers)
    rid = saved.json()["id"]
    path = f"{url}/{rid}"
    assert (await client.delete(path, headers=editor.headers)).status_code == 403
    wrong = f"{API}/workspaces/{other}/resources/{rid}"
    assert (await client.delete(wrong, headers=owner.headers)).status_code == 404
    assert (await client.delete(path, headers=owner.headers)).status_code == 204
    saved = await client.post(url, json=item, headers=owner.headers)
    rid = saved.json()["id"]
    assert (await new_task(client, ws, owner, catalog, resource_ids=[rid])).status_code == 201
    result = await client.delete(f"{url}/{rid}", headers=owner.headers)
    assert result.status_code == 409 and result.json()["error"]["code"] == "resource_in_use"
    assert (await client.get(url, headers=owner.headers)).json() == [saved.json()]
