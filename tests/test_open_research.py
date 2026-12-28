"""Contracts across the engine, API, database and public read models."""

import ast
from pathlib import Path

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.test_library import ITEM
from tests.test_publications import API, publish, publisher
from tests.test_reviews import lab, review  # noqa: F401
from tests.test_workspaces import W, create


@pytest.mark.parametrize("root", ["packages/engine/src", "backend/autolab/worker"])
def test_execution_does_not_depend_on_storage_or_publication_services(root):
    paths = list(Path(root).rglob("*.py"))
    assert paths
    for path in paths:
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Import):
                modules = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom):
                modules = [node.module or ""]
            else:
                continue
            for name in modules:
                assert name.split(".")[0] not in {"sqlalchemy", "psycopg", "pymongo"}, path
                if name.split(".")[0] == "autolab":
                    assert "worker" in root and name.startswith(
                        ("autolab.wire", "autolab.worker")
                    ), path


@pytest.fixture
async def article(client, lab):  # noqa: F811
    ann, task = lab["ann"], lab["task"]
    assert (await review(client, task, lab["bob"], result="accepted")).is_success
    result = await publish(client, ann, task, await publisher(client, ann))
    assert result.status_code == 201
    return f"{API}/publications/{result.json()['id']}"


async def test_public_search_uses_public_fields_and_current_evidence(client, article):
    path = f"{API}/publications"
    for term in ("SKY", "ann lab", "sky looks blue"):
        rows = (await client.get(path, params={"q": term, "evidence": True})).json()
        assert len(rows) == 1 and rows[0]["quote_count"] > 0
        assert not {"workspace_id", "task_id", "work_id", "user_id", "input"} & rows[0].keys()
    for term in ("%", "_", "fake-model", "not present"):
        assert (await client.get(path, params={"q": term})).json() == []
    assert (await client.get(path, params={"sort": "invalid"})).status_code == 422


async def test_rating_identity_range_and_public_projection(client, article, lab, db):  # noqa: F811
    url = article + "/rating"

    async def rate(user, score):
        return await client.put(url, headers=user.headers, json={"score": score})

    assert (await client.put(url, json={"score": 5})).status_code == 401
    assert (await rate(lab["ann"], 5)).status_code == 403
    reader = lab["bob"]
    for invalid in [0, 6, True, 2.5]:
        assert (await rate(reader, invalid)).status_code == 422
    for score in [1, 5, 5]:
        assert (await rate(reader, score)).status_code == 204
    assert (await rate(lab["cat"], 2)).status_code == 204
    public = (await client.get(article)).json()
    assert public["rating_count"] == 2 and public["rating_average"] == 3.5
    assert public["my_rating"] is None
    assert (await client.get(article, headers=reader.headers)).json()["my_rating"] == 5
    with pytest.raises(IntegrityError):
        async with db.begin_nested():
            await db.execute(text("UPDATE publication_ratings SET score=9"))
    for _ in range(2):
        assert (await client.delete(url, headers=reader.headers)).status_code == 204
    row = (await client.get(f"{API}/publications?sort=rating")).json()[0]
    assert row["rating_count"] == 1 and row["rating_average"] == 2


async def test_archives_keep_only_public_accepted_work_searchable(client, lab):  # noqa: F811
    owner, ws = lab["ann"], lab["ws"]
    await create(client, owner, "Lab private")
    other = await create(client, owner, "Other")
    for wid in (ws, other):
        assert (await client.post(f"{W}/{wid}/make-public", headers=owner.headers)).is_success
    works = f"{W}/{ws}/works"
    assert (await client.get(works + "?q=sky")).json() == []
    assert (await review(client, lab["task"], lab["bob"], result="accepted")).is_success
    assert (await client.post(f"{W}/{ws}/archive", headers=owner.headers)).is_success
    for scope in ("public", "free"):
        rows = (await client.get(W, params={"scope": scope, "q": "LAB", "limit": 1})).json()
        assert [row["id"] for row in rows] == [ws]
    assert (await client.get(works + "?q=missing")).json() == []
    assert len((await client.get(works + "?q=sky")).json()) == 1
    assert (await client.get(f"{W}/{ws}/members")).status_code == 403


async def test_version_links_and_independent_community_derivatives(client, make_user):
    a, b = await make_user("author"), await make_user("reader")

    async def release(user, **fields):
        saved = await client.post(f"{API}/library", headers=user.headers, json={**ITEM, **fields})
        assert saved.status_code == 201
        result = await client.post(
            f"{API}/library/{saved.json()['id']}/publish", headers=user.headers
        )
        assert result.status_code == 201
        return result.json()

    first = await release(a)
    await release(a, version=2, content="Another version")
    path = f"{API}/community"
    url = f"{path}/{first['id']}"
    assert (await client.get(url)).status_code == 401
    assert (await client.get(url, headers=b.headers)).json()["content"] == ITEM["content"]
    for params in ({"q": "%"}, {"kind": "context"}, {"q": "other"}):
        assert (await client.get(path, headers=b.headers, params=params)).json() == []
    fork = await release(b, name="Adapted", source_release_id=first["id"], content="My revision")
    assert fork["source_release_id"] == first["id"]
    assert (await client.delete(url, headers=a.headers)).status_code == 204
    assert (await client.get(url, headers=b.headers)).status_code == 404
    result = (await client.get(f"{path}/{fork['id']}", headers=a.headers)).json()
    assert result["source_release_id"] is None and result["content"] == "My revision"


async def test_agent_profile_is_a_private_instruction_until_released(client, make_user):
    author = await make_user("profiler")
    profile = {**ITEM, "kind": "agent", "name": "Evidence reviewer"}
    saved = await client.post(f"{API}/library", headers=author.headers, json=profile)
    assert saved.status_code == 201
    url = f"{API}/community?kind=agent"
    assert (await client.get(url, headers=author.headers)).json() == []
    result = await client.post(
        f"{API}/library/{saved.json()['id']}/publish", headers=author.headers
    )
    assert result.status_code == 201
    assert (await client.get(url, headers=author.headers)).json() == [result.json()]


async def test_search_does_not_match_rejected_evidence(client, lab, db):  # noqa: F811
    ann, bob, task = lab["ann"], lab["bob"], lab["task"]
    rejected = await review(client, task, bob, result="rejected", comment="Check evidence.")
    assert rejected.is_success and await lab["worker"].run_once()
    assert (await review(client, task, bob, result="accepted", revision=2)).is_success
    # Give the rejected source a unique title, absent from the accepted revision.
    await db.execute(
        text("UPDATE work_sources SET title='Internal reference' WHERE work_id=:id AND revision=1"),
        {"id": task},
    )
    result = await publish(client, ann, task, await publisher(client, ann))
    assert result.status_code == 201 and result.json()["quote_count"] == 1
    assert (await client.get(f"{API}/publications?q=internal")).json() == []
    detail = await client.get(f"{API}/publications/{result.json()['id']}", headers=ann.headers)
    assert detail.headers["cache-control"] == "private, no-store"
    assert detail.json()["can_rate"] is False
