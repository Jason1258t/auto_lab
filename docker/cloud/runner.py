"""Entrypoint of the isolated Python image. All input arrives over stdin."""

import json
import sys


def send(data):
    print(json.dumps(data, ensure_ascii=False, allow_nan=False), flush=True)


def main():
    spec = json.loads(input())
    namespace = {"__name__": "workspace"}
    exec(compile(spec["source"], "workspace.py", "exec"), namespace)
    run = namespace["run"]
    if spec["kind"] == "plugin":
        send({"text": run(json.loads(input())["text"])})
        return

    properties = {}
    if spec["kind"] == "mcp_search":
        properties = {"query": {"type": "string"}, "limit": {"type": "integer"}}
    tool = {
        "name": spec["tool"],
        "inputSchema": {"type": "object", "properties": properties, "required": list(properties)},
    }
    for line in sys.stdin:
        request = json.loads(line)
        if "id" not in request:
            continue
        reply = {"jsonrpc": "2.0", "id": request["id"]}
        match request["method"]:
            case "initialize":
                reply["result"] = {
                    "protocolVersion": "2025-06-18",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "workspace", "version": "1"},
                }
            case "tools/list":
                reply["result"] = {"tools": [tool]}
            case "tools/call" if request["params"]["name"] == tool["name"]:
                data = run(**request["params"]["arguments"])
                reply["result"] = {
                    "structuredContent": data,
                    "content": [{"type": "text", "text": json.dumps(data)}],
                }
            case "ping":
                reply["result"] = {}
            case _:
                reply["error"] = {"code": -32601, "message": "Unknown method"}
        send(reply)


if __name__ == "__main__":
    main()
