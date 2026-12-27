"""Docker is available only to the cloud host. No shell, host files or published ports."""

import asyncio
import json
from asyncio.subprocess import DEVNULL, PIPE
from dataclasses import dataclass
from uuid import uuid4

from autolab.containers import MAX_FRAME, Kind, frame
from autolab.services.plugins import ContainerManifest


@dataclass(frozen=True)
class Spec:
    workspace_id: int
    resource_id: int
    generation: int
    image_id: str
    kind: Kind
    content: str
    source: str | None

    def check_arguments(self, args):
        if self.kind == "plugin":
            if args.keys() != {"text"} or not isinstance(args["text"], str):
                raise ValueError
        elif self.kind == "mcp_search":
            if (
                args.keys() != {"query", "limit"}
                or not isinstance(args["query"], str)
                or type(args["limit"]) is not int
                or not 1 <= args["limit"] <= 100
            ):
                raise ValueError
        elif args:
            raise ValueError

    def result(self, data: dict) -> dict:
        if self.kind == "mcp_search":
            rows = data.get("results")
            if not isinstance(rows, list) or not all(
                isinstance(row, dict) and isinstance(row.get("url"), str) for row in rows
            ):
                raise ValueError
            return {"results": rows}
        limit = 8000
        if self.kind == "plugin":
            limit = ContainerManifest.model_validate_json(self.content).max_chars
        text = data.get("text")
        if not isinstance(text, str) or not text.strip() or len(text) > limit or "\0" in text:
            raise ValueError
        return {"text": text}


async def docker(*args: str) -> str:
    proc = await asyncio.create_subprocess_exec("docker", *args, stdout=PIPE, stderr=DEVNULL)
    try:
        async with asyncio.timeout(6):
            output, _ = await proc.communicate()
        if proc.returncode:
            raise RuntimeError("Docker command failed")
        return output.decode().strip()
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()


async def inspect_image(image_id: str):
    info = json.loads(await docker("image", "inspect", image_id))[0]
    if info["Id"] != image_id or info["Config"].get("Volumes"):
        raise ValueError("Use a local image ID without declared volumes")


class Sandbox:
    def __init__(self, spec: Spec, label: str, runtime: str | None):
        self.spec = spec
        self.label = label
        self.name = f"room-{spec.workspace_id}-{spec.resource_id}-{uuid4().hex}"
        self.runtime = runtime
        self.process = None
        self.lock = asyncio.Lock()
        self.sequence = 0

    async def open(self):
        args = [
            "create",
            "--pull=never",
            "-i",
            "--init",
            "--rm",
            "--name",
            self.name,
            "--label",
            self.label,
            "--network=none",
            "--read-only",
            "--ipc=none",
            "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777",
            "--workdir=/tmp",
            "--user=65532:65532",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--pids-limit=32",
            "--memory=128m",
            "--memory-swap=128m",
            "--cpus=0.5",
            "--ulimit=nofile=64:64",
            "--ulimit=core=0",
            "--log-driver=none",
            "--no-healthcheck",
        ]
        # The Docker CLI can inject proxy credentials from its own config.
        for key in ("HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "FTP_PROXY", "ALL_PROXY"):
            args.extend(["-e", key + "=", "-e", key.lower() + "="])
        if self.runtime:
            args.append("--runtime=" + self.runtime)
        cid = await docker(*args, self.spec.image_id)
        self.process = await asyncio.create_subprocess_exec(
            "docker", "start", "-ai", cid, stdin=PIPE, stdout=PIPE, stderr=DEVNULL, limit=MAX_FRAME
        )
        if self.spec.source is not None:
            await self.send(
                {
                    "source": self.spec.source,
                    "kind": self.spec.kind,
                    "tool": self.spec.content[1:] if self.spec.kind != "plugin" else None,
                }
            )

    async def close(self):
        if self.process and self.process.stdin:
            self.process.stdin.close()
        try:
            if not self.process or self.process.returncode is None:
                await docker("rm", "-f", self.name)
        except RuntimeError:
            # --rm can win the race with forced removal. Verify during the host sweep.
            pass
        finally:
            if self.process and self.process.returncode is None:
                self.process.kill()
                # Draining a flooded stdout must not keep the host alive.
                async with asyncio.timeout(2):
                    await self.process.communicate()

    async def send(self, data):
        self.process.stdin.write(frame(data))
        await self.process.stdin.drain()

    async def receive(self) -> dict:
        line = await self.process.stdout.readline()
        if not line.endswith(b"\n"):
            raise ValueError
        value = json.loads(line)
        if not isinstance(value, dict):
            raise ValueError
        return value

    async def plugin(self, args):
        await self.open()
        await self.send(args)
        self.process.stdin.close()
        data = await self.receive()
        if await self.process.stdout.read(1) or await self.process.wait():
            raise ValueError
        return self.spec.result(data)

    async def rpc(self, method, params):
        self.sequence += 1
        await self.send({"jsonrpc": "2.0", "id": self.sequence, "method": method, "params": params})
        for _ in range(16):
            reply = await self.receive()
            if reply.get("jsonrpc") != "2.0":
                raise ValueError
            if "id" not in reply and str(reply.get("method")).startswith("notifications/"):
                continue
            if reply.get("id") != self.sequence or not isinstance(reply.get("result"), dict):
                raise ValueError
            return reply["result"]
        raise ValueError

    async def initialize(self):
        await self.open()
        version = "2025-06-18"
        data = await self.rpc(
            "initialize",
            {
                "protocolVersion": version,
                "capabilities": {},
                "clientInfo": {"name": "Science Room", "version": "1"},
            },
        )
        if data.get("protocolVersion") != version or "tools" not in data["capabilities"]:
            raise ValueError
        await self.send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        listing = await self.rpc("tools/list", {})
        if not any(t["name"] == self.spec.content[1:] for t in listing["tools"]):
            raise ValueError

    async def call(self, args):
        data = await self.rpc("tools/call", {"name": self.spec.content[1:], "arguments": args})
        if data.get("isError"):
            raise ValueError
        return self.spec.result(data["structuredContent"])
