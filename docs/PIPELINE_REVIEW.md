# Pipeline Format 2

The file format and release number are independent. The five original
pipelines have new 2.0.0 releases. Older tasks keep their file and hash.
Omitting format selects version 1, which sends attached text to every
templated model call. Do not mix worker versions when syncing new files.

## Authoring

This fragment shows the bindings. Keep the existing step kinds, references,
templates and result schemas. See [research](../pipelines/research/2.0.0.yaml)
and [Python CLI](../pipelines/python_cli/2.0.0.yaml) for complete files.

```yaml
format: 2
inputs:
  search: {kind: mcp_search, fallback: searxng}
  brief: {kind: context, resource: project.brief, required: true, max_chars: 1800}
  style: {kind: skill}
  project: {kind: mcp_context}
steps:
  - id: search
    kind: search
    from: plan.queries
    tools: [search]
  - id: write
    kind: write
    instructions: ["Keep each citation next to its claim."]
    skills: [style]
    context: [brief, project]
    # Data references and llm block omitted.
```

- A slot is optional by default. Names use lowercase letters, digits and
  underscores, starting with a letter. Each slot needs at least one consumer.
  Text and context tools have a per-item ceiling of 8000 characters.
  An oversized selection fails. Model context limits still apply.
- Select a workspace copy named after the slot or its explicit resource.
  The library suffix is accepted, for example project.brief v3. Only one
  revision per slot can be selected. A module without a resource name
  matches by kind. Name every reader if there are several. The task
  accepts one search module. Each search step must declare its tool.
  Choose either a required search binding or an explicit SearxNG fallback.
  Failures of the selected service never trigger that fallback.
- The API checks the task selection. The worker repeats binding and checks
  operator aliases, workspace access and module kinds before inference.
  The engine also supports direct calls with Services(bindings=Bindings(...))
  using slot keys in skills, context, readers and searches.
- Static instructions and skills are appended in declaration order to the
  rendered user prompt. Context follows as quoted data. Text is never
  rendered twice. A revision note, language instruction and retry hint can
  follow. Only model steps accept text. Tool arguments are built by handlers.
  The model cannot select endpoints or run generated code.
- A step without bindings receives no direct attachments. Earlier outputs
  remain available to templates. Direct scope does not prevent generated
  text from carrying information forward. Reject attached text through the
  final search or fetch step. The task itself and review comments can still
  influence queries. Use public topics. Fetched facts need exact quotes.

## Built-in bindings

| Pipeline | Resources and consumers |
|---|---|
| research | Search adapter at search. research.quote_check at summarize and verify. research.survey_terms at summarize. research.cited_synthesis at synthesize and write. style at write. |
| deep_research | Same search selection for three rounds. Quote checking and glossary start at r3_facts. Verify uses quote checking. Synthesis at subplan and write. Style at write, intro and conclusion. |
| code | coding.requirements, coding.limit_spec and project context at spec. conventions at write and fix. style at usage. |
| python_cli | Requirements and project context at requirements. coding.test_plan at test_plan. coding.review and coding.limit_patch at review. The same project snapshot reaches review. coding.limit_spec is available at requirements, test_plan and review. conventions applies to generation and fixes. style applies to usage. |
| rofl_article | Search at search. Style only at intro, bodies and outro. |
| refactor | coding.refactor at analyze, plan, write and fix. Only coding.review at review. |
| search_plan | research.query_plan, research.library_scope and research.survey_terms at plan. No search or fetch step. |

The optional coding.refactor skill also applies at spec, write and fix in
code and at requirements, design, write, fix1 and fix2 in python_cli.
Use [refactor](../starter/refactor/README.md) for existing source.
The two static checks and independent review cannot prove equivalence.
To plan a search, run search_plan and inspect the proposed terms before
starting a separate research task. The model provider still sees inputs.
See [tested combinations](COMPATIBILITY.md) for exact routing.

## Storage and recovery

PostgreSQL links the task to a fixed pipeline version and append-only
workspace resource IDs. No new binding table is needed. The worker saves
the first valid MCP context response as resource-ID.json in the shared
task directory. It links a complete temporary file atomically. Keep this
directory private and on a filesystem that supports hard links. Workers
check module permissions again on resume. A missing file requires a new
read. A corrupt file fails the task. Search results follow normal step
checkpointing. Prompts can reach the provider and configured log store.

Run `uv run --offline python quality/check_access.py` to compare current
releases with the [reviewed map](../quality/pipeline_access.yaml). Review
new access before updating the map. Further work includes an input preview
in the task form, query approval, per-provider budget allocation, explicit
snapshot retention and provenance tracking through generated results.
