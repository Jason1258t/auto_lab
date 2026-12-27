# Prepared stdio example. Keep the MCP SDK version in sync with uv.lock.
FROM python:3.13-slim
RUN --mount=from=ghcr.io/astral-sh/uv:0.12,source=/uv,target=/bin/uv \
    uv venv /opt/tool && uv pip install --no-cache --python /opt/tool/bin/python mcp==1.30.0
COPY server.py /opt/server.py
USER 65532:65532
ENTRYPOINT ["/opt/tool/bin/python", "-I", "-B", "-u", "/opt/server.py"]
