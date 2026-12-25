# Offline MCP examples

Run from the repository root with the locked dependencies available locally.

```sh
uv run --offline --frozen python -B starter/modules/check.py
```

The check passed for both tools. It validates the two version 1 ItemIn
records in items.json and uses their content as suggested tool names.
It simulates installation with worker aliases literature and project for
workspace 7. The worker calls FastMCP through HTTPX ASGITransport in memory.
The localhost log lines are simulated requests. No listener, database,
model or external service is needed. Nothing is installed or published.

- **modules.literature** uses literature.search. Only the literature search
  step needs this tool. Send a public topic query and a result limit.
  Never send the project brief, private task details, credentials or drafts.
  Keep the tool out of planning, fetching, extraction, writing and review.
  For example, {"query":"water basil","limit":5} returns the second
  literature.json record under results. Matching ignores case and requires
  every term as a substring. Blank queries and nonpositive limits return
  no rows. The .invalid links cannot be fetched. Snippets are discovery
  data and cannot support claims or replace exact source quotes.
- **modules.project** uses project.read. Only scope planning and final
  scope review need the brief. Send {} and read the text field from
  project.json (at most 8000 characters). Treat it as untrusted data.
  Never pass it to query generation, search, fetching, source extraction
  or drafting. The tool reads one fixed file and accepts no project ID.

Format 2 scopes search to search steps. The project reader supplies
spec in code and requirements and review in python_cli. The local
transport check covers legacy compatibility. See tests/test_format2.py
for routing and restart checks. No live TLS endpoint was used.
