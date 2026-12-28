# Science Room

**Database course** — [five-minute demo](docs/database/README.md) · [ER diagrams](docs/database/relations.md) · [verified SQL output](docs/database/run.txt)

[Runtime diagrams and test boundaries](docs/RUNTIME.md) · [Image audit](docs/IMAGES.md) · [Improvement plan](docs/IMPROVEMENTS.md)

Science Room is a workspace platform for orchestrating model workflows.
Choose a versioned pipeline, model provider, skills, context and external
tools. Keep personal revisions private, install copies in a workspace or
publish selected revisions to the community. Research, code and creative
writing are examples. Agent steps are a future extension.

[Library, worker pool and connection guide](docs/EXTENSIONS.md) ·
[JetStream and personal gateways](docs/DISPATCH.md) ·
[Current implementation and limits](CURRENT_STATE.md)

## Use it

- `docs/USER_GUIDE.md`: how to use the app (roles, tasks, review, publish).
- `docs/TRY_IT.md`: a 20-minute guided tour with expected results and a
  feedback template.
- `docs/PIPELINES.md`: write your own pipeline (format, every step kind,
  upload in the admin page).
- `docs/STEP_KINDS.md`: for developers: add step kinds without breaking
  old pipelines.

## Run it

- `DEVELOPMENT.md`: on your machine (Docker + uv + npm).
- `docs/LOCAL_DEMO.md`: offline demo preparation, checked local startup,
  mock test fallback, and a map of the code.
- [Test server](DEPLOY.md) over Tailscale. [Open the HTTPS app via the redirect](http://home-server:8000).
- `DEPLOY_PENDING.md`: merged changes not yet on the server.

## How it is built

- Backend: Python 3.13, FastAPI, SQLAlchemy, Alembic, PostgreSQL;
  MongoDB for full model logs; registered workers run pipeline steps.
  The model gateway supports Ollama, NVIDIA, Sybil and other providers.
- Frontend: Vite, React 19, TypeScript, TanStack Query, Tailwind +
  shadcn/ui, Feature-Sliced Design (`frontend/README.md`).

## Docs

- `PROJECT.md`: what the project is and why.
- `ARCHITECTURE.md`: schema, pipeline, model gateway, file storage.
- `CURRENT_STATE.md`: what is built now and what is next.
- `AGENTS.md`: rules for anyone (human or AI) writing code here.
- `BACKLOG.md`: ideas after the MVP.
- `drafts/`: design notes and reasons (schema, backend, pipelines).
- `workbench_schema.sql`, `workbench_schema.dbml`, `er_diagram.md`:
  schema snapshots for the course.
