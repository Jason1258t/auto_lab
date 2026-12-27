"""Small prepared MCP context tool for the workspace cloud smoke test."""

from mcp.server.fastmcp import FastMCP

app = FastMCP("Example")


@app.tool()
def notes() -> dict[str, str]:
    return {"text": "From prepared FastMCP"}


if __name__ == "__main__":
    app.run(transport="stdio")
