"""Read-only fixture tools for in-process MCP tests."""

import json
from pathlib import Path

from mcp.server.fastmcp import FastMCP

ROOT = Path(__file__).parent
server = FastMCP("Sprout", stateless_http=True, json_response=True)


@server.tool(name="literature.search")
def search(query: str, limit: int) -> dict[str, list[dict[str, str]]]:
    """Find synthetic papers containing all query words."""
    words = query.casefold().split()
    if not words or limit <= 0:
        return {"results": []}
    papers = json.loads((ROOT / "literature.json").read_text(encoding="utf-8"))
    matches = []
    for paper in papers:
        text = (paper["title"] + " " + paper["snippet"]).casefold()
        if all(word in text for word in words):
            matches.append(paper)
            if len(matches) == limit:
                break
    return {"results": matches}


@server.tool(name="project.read")
def project() -> dict[str, str]:
    """Read the fixed synthetic project brief."""
    return json.loads((ROOT / "project.json").read_text(encoding="utf-8"))
