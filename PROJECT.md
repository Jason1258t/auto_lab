# Science Room

Science Room is a workspace platform for building and running model workflows.
A pipeline is the orchestration layer. Its author chooses the steps, the
inputs each step can see, the expected outputs and where to review the
result. This gives people an alternative to delegating the whole task to
an autonomous agent. An agent may later handle a specific step or task
inside these boundaries.

The product is independent of model location. A small GPU on home-server
is one deployment. Teams can use their own model servers or hosted APIs.
Research with verified quotes is one workflow. Others include code drafts,
static checks and creative writing.

## How people work

1. Save a private pipeline, skill, agent profile, context note or MCP tool description
   in **Library → Personal**. People can author YAML themselves.
2. Share a copy with a workspace or publish a reviewed revision to the
   community. Neither action implies the other. The signed-in catalog
   is separate from the feed of finished works.
3. Open **Settings → Workspace cloud** to connect tools and API gateways
   and install [declarative plugins](docs/EXTENSIONS.md#plugin-manifest-v1).
   In [Containers](docs/CLOUD.md), owners can run a Python tool or a prepared
   image as a plugin or an MCP server.
   Choose a runnable pipeline, provider, one of its models, reviewer and optional
   workspace resources when creating a task. A skill supplies instructions.
   Context supplies reference material. Modules supply external services.
4. Workers run versioned steps and record attempts, results and usage.
   Reviewers can accept work or request a revision. The owner decides
   whether to publish a finished work.

## Reading and reuse

Anyone can search publications and their quoted evidence, visit public
labs and read accepted work in public archives. Sign in to rate a paper,
take a free lab, or adapt an exact release from Library → Community.
Check the author and contents before installing an instruction. Publishing
a copy is always a separate step.

## Current implementation and limits

- Anyone with an account can save, validate and share pipeline YAML.
  Execution uses the existing version catalog. An administrator reviews
  and imports YAML before it becomes runnable for the installation.
  Workspace-only execution of personal YAML is future work.
- One primary model per task. Ollama, OpenAI-compatible Chat Completions
  and Anthropic Messages have adapters. Other protocols require an adapter.
  Accounts can connect [personal gateways](docs/DISPATCH.md) to workspaces.
  Per-step model selection and agent delegation are design goals.
- SearxNG is the default search service. The owner can bind approved tools
  or register an HTTPS MCP search or context tool. Operators can host
  tools beside Science Room or elsewhere. Server provisioning and
  downloaded code are outside this scope.
- Evidence-required pipelines link claims to exact quotes and sources.
  A quote proves what a source said. It does not prove the claim is true.
  Code and creative pipelines can omit evidence. Untrusted text is data.
- Each completed result has a numbered revision with its own evidence.
  Decisions refer to the displayed revision. See [task lifecycle](docs/TASK_LIFECYCLE.md).
- The owner is a workspace field. Memberships assign member, editor and
  reviewer roles. An owner may work alone or with a team.

## Implementation and coursework

PostgreSQL and Alembic own the core schema. The web client uses React,
TypeScript and Vite. FastAPI and SQLAlchemy serve the API. Python workers
use the independent autolab_engine package. NATS JetStream distributes tasks.
OpenBao stores personal provider keys. Markdown, uploaded files and
step outputs live on disk. Full model logs use MongoDB or files.

Science Room is also a university database project. See the [database demo](docs/database/README.md),
[architecture](ARCHITECTURE.md), [extensions guide](docs/EXTENSIONS.md)
and [current state](CURRENT_STATE.md). Cloud GPU provisioning and billing
are outside this iteration.
