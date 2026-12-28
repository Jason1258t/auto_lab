"""Contracts for read-only comparisons and visibility across research branches."""

from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import select, update

from autolab.db.models import (
    LlmCall,
    LlmResponse,
    Model,
    PipelineVersion,
    Publication,
    Quote,
    Task,
    WorkRevision,
    WorkSource,
)
from tests.test_publications import API, publish, publisher
from tests.test_reproduction import study  # noqa: F401
from tests.test_reviews import lab, review  # noqa: F401
from tests.test_workspaces import W, create

TREE = API + "/lineage/"
COMPARE = API + "/comparisons"


async def compare(client, left, right, user=None):
    return await client.get(
        COMPARE, params={"left": left, "right": right}, headers=user.headers if user else {}
    )


async def finish(
    client, db, context, workspace, *, origin=None, article_id=None, title="Sky", accept=True
):
    source = await db.get(Task, context["task"])
    version = await db.get(PipelineVersion, source.pipeline_version_id)
    body = dict(
        title=title,
        input=source.input,
        model_id=source.model_id,
        provider_id=1,
        pipeline_id=version.pipeline_id,
        pipeline_version_id=version.id,
        origin=origin,
        based_on_publication_id=article_id,
    )
    bob = context["bob"]
    created = await client.post(f"{W}/{workspace}/tasks", headers=bob.headers, json=body)
    assert created.status_code == 201, created.text
    key = created.json()["id"]
    assert (await client.post(f"{API}/tasks/{key}/queue", headers=bob.headers)).is_success
    assert await context["worker"].run_once()
    if accept:
        assert (await review(client, key, bob, result="accepted")).is_success
    return key


@pytest.fixture
async def repeat(client, db, study):  # noqa: F811
    assert (
        await client.post(f"{W}/{study['ws']}/make-public", headers=study["ann"].headers)
    ).is_success
    origin = (await client.get(f"{API}/methods/{study['publication']}")).json()["origin"]
    ws = await create(client, study["bob"], "Private replica")
    key = await finish(client, db, study, ws, origin=origin)
    return {**study, "copy": f"work:{key}", "key": key, "target": ws}


async def test_exact_repeat_needs_two_readable_results_and_no_new_calls(client, repeat, db):
    a, b = repeat["publication"], repeat["copy"]
    assert (await compare(client, a, b)).status_code == 404
    assert (await compare(client, b, a)).status_code == 404
    assert (await client.get(TREE + b)).status_code == 404
    before = len(repeat["adapter"].requests)
    response = await compare(client, a, b, repeat["bob"])
    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]
    report = response.json()
    assert report["left"]["publisher"] == "Ann Lab"
    assert report["right"]["publisher"] is None
    assert report["same_result"] and not report["changes"]
    assert report["left"]["claims"] and report["right"]["quotes"]
    assert not report["removed"] and not report["added"]
    assert report["right"]["usage"]["estimated_cost"] == "0"
    assert "Why is the sky blue?" not in response.text
    assert len(repeat["adapter"].requests) == before
    assert (await compare(client, a, repeat["work"])).status_code == 422
    await db.execute(update(Model).values(cost_per_1m_input=2, cost_per_1m_output=4))
    await db.commit()
    usage = (await compare(client, a, b, repeat["bob"])).json()["right"]["usage"]
    assert usage["input_tokens"] > 0
    assert (
        Decimal(usage["estimated_cost"])
        == Decimal(2 * usage["input_tokens"] + 4 * usage["output_tokens"]) / 1_000_000
    )
    await db.execute(
        update(LlmResponse)
        .where(LlmResponse.call_id.in_(select(LlmCall.id).where(LlmCall.task_id == repeat["key"])))
        .values(input_tokens=None)
    )
    await db.commit()
    usage = (await compare(client, a, b, repeat["bob"])).json()["right"]["usage"]
    assert usage["estimated_cost"] is None and usage["input_tokens"] is None


async def test_text_claim_evidence_and_quality_changes_stay_distinct(client, repeat, db):
    key = repeat["key"]
    result = await db.get(WorkRevision, (key, 1))
    path = Path(result.file_path)
    path.write_text(path.read_text() + "\nNew conclusion ⚠ no source\n")
    item = await db.scalar(select(WorkSource).where(WorkSource.work_id == key))
    old = await db.scalar(select(Quote).where(Quote.work_source_id == item.id))
    original = old.quote
    old.quote = "Different exact wording"
    db.add(Quote(work_source_id=item.id, claim="Additional claim", quote="Exact words"))
    await db.commit()
    response = await compare(client, repeat["publication"], repeat["copy"], repeat["bob"])
    assert response.status_code == 200
    data = response.json()
    assert not data["same_result"] and any(
        "New conclusion" in part["after"] for part in data["changes"]
    )
    assert data["right"]["unsourced"] == data["left"]["unsourced"] + 1
    assert data["added_claims"] == ["Additional claim"]
    assert data["removed_claims"] == []
    assert any(q["quote"] == original for q in data["removed"])
    assert any(
        q["quote"] == "Different exact wording" and q["location"] == item.location
        for q in data["added"]
    )


async def test_lineage_traverses_siblings_and_generations_without_private_leaves(
    client, repeat, db
):
    ann, bob = repeat["ann"], repeat["bob"]
    assert (await client.get(TREE + repeat["publication"])).status_code == 200
    data = (await client.get(TREE + repeat["publication"])).json()
    assert len(data["nodes"]) == 1 and not data["truncated"]
    assert (
        await client.post(f"{W}/{repeat['target']}/make-public", headers=bob.headers)
    ).is_success
    origin = (await client.get(f"{API}/methods/{repeat['copy']}")).json()["origin"]
    child = await finish(
        client, db, repeat, repeat["target"], origin=origin, title="Third generation"
    )
    await finish(
        client, db, repeat, repeat["target"], origin=origin, title="Under review", accept=False
    )
    initial = (await client.get(f"{API}/methods/{repeat['work']}")).json()["origin"]
    sibling = await finish(
        client, db, repeat, repeat["target"], origin=initial, title="Independent"
    )
    response = await client.get(TREE + f"work:{child}")
    assert response.status_code == 200 and "no-store" in response.headers["cache-control"]
    nodes = {n["ref"]: n for n in response.json()["nodes"]}
    assert len(nodes) == 4 and "Under review" not in response.text
    assert nodes[f"work:{child}"]["parent"] == repeat["copy"]
    assert nodes[repeat["copy"]]["relation"] == "reproduction"
    assert (
        nodes[f"work:{sibling}"]["parent"]
        == nodes[repeat["copy"]]["parent"]
        == repeat["publication"]
    )
    assert ann.id != bob.id


async def test_private_article_links_only_results_and_visible_publication_forks(client, study, db):  # noqa: F811
    article = study["publication"]
    pub_id = int(article.split(":")[1])
    bob = study["bob"]
    fork = await client.post(
        f"{API}/publications/{pub_id}/fork", headers=bob.headers, json={"name": "New lab"}
    )
    ws = fork.json()["id"]
    key = await finish(client, db, study, ws, article_id=pub_id, title="Hidden task title")
    new = await publish(client, bob, key, await publisher(client, bob, "Independent group"))
    ref = f"publication:{new.json()['id']}"
    tree = await client.get(TREE + article)
    assert tree.status_code == 200
    nodes = {n["ref"]: n for n in tree.json()["nodes"]}
    assert set(nodes) == {article, ref}
    assert nodes[ref]["relation"] == "follow_up" and nodes[ref]["parent"] == article
    data = await compare(client, article, ref)
    assert data.status_code == 200
    for side in ["left", "right"]:
        assert data.json()[side]["usage"] is None
    # The published Markdown can contain the task heading. Metadata must use the article title.
    assert "Hidden task title" not in tree.text
    assert data.json()["right"]["title"] == new.json()["title"]
    for body in (tree.text, data.text):
        assert not any(
            token in body
            for token in (
                "New lab",
                "workspace:",
                "work:",
                "fake-model",
                "pipeline",
                "workspace_id",
                "task_id",
            )
        )
    assert (await client.get(TREE + f"workspace:{ws}")).status_code == 404
    await client.post(f"{W}/{ws}/make-public", headers=bob.headers)
    public = (await client.get(TREE + article)).json()
    assert any(
        n["ref"] == f"workspace:{ws}" and n["relation"] == "article_fork" for n in public["nodes"]
    )
    assert (await compare(client, article, ref)).json()["left"]["usage"] is None


async def test_archive_fork_tree_and_saved_original_survive_deletion(client, study, db):  # noqa: F811
    ann, bob = study["ann"], study["bob"]
    ws = study["ws"]
    await client.post(f"{W}/{ws}/make-public", headers=ann.headers)
    await client.post(f"{W}/{ws}/archive", headers=ann.headers)
    copy = await client.post(f"{W}/{ws}/fork", headers=bob.headers, json={"name": "Branch"})
    target = copy.json()["id"]
    original = f"workspace:{ws}"
    response = await client.get(TREE + original)
    assert response.status_code == 200
    assert len(response.json()["nodes"]) == 1
    tree = (await client.get(TREE + original, headers=bob.headers)).json()
    assert any(
        n["ref"] == f"workspace:{target}" and n["parent"] == original and n["relation"] == "fork"
        for n in tree["nodes"]
    )
    origin = (await client.get(f"{API}/methods/{study['work']}")).json()["origin"]
    key = await finish(client, db, study, target, origin=origin)
    await db.delete(await db.get(Publication, int(study["publication"].split(":")[1])))
    await db.delete(await db.get(Task, study["task"]))
    await db.commit()
    assert (await compare(client, f"snapshot:{key}", f"work:{key}")).status_code == 404
    response = await compare(client, f"snapshot:{key}", f"work:{key}", bob)
    assert response.status_code == 200 and response.json()["same_result"]
    assert response.json()["left"]["usage"] is None


async def test_tree_budget_and_missing_references(client, make_user, db, monkeypatch):
    from autolab.db.models import Workspace
    from autolab.services import lineage

    owner = await make_user("treeowner")
    root = await create(client, owner)
    await client.post(f"{W}/{root}/make-public", headers=owner.headers)
    monkeypatch.setattr(lineage, "MAX_NODES", 4)
    for i in range(7):
        db.add(
            Workspace(
                name=f"Child {i}",
                owner_id=owner.id,
                created_by=owner.id,
                forked_from_id=root,
                visibility="public",
            )
        )
    await db.commit()
    data = (await client.get(TREE + f"workspace:{root}")).json()
    assert data["truncated"] and len(data["nodes"]) == 4
    limited = (await client.get(TREE + data["nodes"][2]["ref"])).json()
    assert limited["focus"] in {n["ref"] for n in limited["nodes"]}
    assert (await client.get(TREE + "workspace:0")).status_code == 422
    assert (await client.get(TREE + "task:1")).status_code == 422
    assert (await compare(client, "workspace:1", "work:3")).status_code == 422
