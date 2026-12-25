# Starter flows

[items.json](items.json) contains two private library drafts. Each entry is
an ItemIn at revision 2. Its content is the full text of the linked YAML.
The YAML versions are proposals. Check the installation catalog before
admin import. Import can change the default version for new tasks.

- [flows.literature](literature.yaml) uses research 2.1.0. The base is
  research 2.0.0 on disk.
  Example input — Compare sleep outcomes in studies of later school start
  times among teenagers. The flow needs at least three readable web pages.
  It checks exact quotes and asks a model to judge support. Review study
  quality, coverage and citations manually. This is a short narrative review.
- [flows.python](python.yaml) uses code 2.1.0, based on code 2.0.0.
  Example input — Write a function that counts words and returns zero for
  empty input. The plan requests main.py and test_main.py. Both files use
  the same planned signature. Check that the paths are distinct and the
  tests match the implementation. Static analysis cannot establish behavior.

## Resources

Both drafts use [Format 2](../../docs/PIPELINE_REVIEW.md) and inherit
the bindings of the corresponding 2.0.0 pipeline. Use public research
topics. Queries can contain task text. Check the effect of generated
summaries on later prompts even when a slot is local to one step.

## Offline verification

From the repository root run `uv run --offline --frozen python -B starter/flows/check.py`.
Both items passed ItemIn, YAML equality, parse_pipeline and run_pipeline.
The script validates scripted model replies against each output schema
and replaces search, DNS and HTTP. Three pages yielded three exact quotes
after invented quotes were dropped. Two supported facts reached the work
with links. The Python run found one problem, fixed one file and reported
zero remaining problems. No generated code or generated tests ran.
No database, live provider, import, publication or deployment was involved.

## Selecting resources

The offline check reads the sibling item catalogs. Select the corresponding
resources for a task. A slot name alone does not install a resource.

- Literature sends neutral queries to `modules.literature` (search).
  Titles and snippets only help locate pages. `research.survey_terms`
  (terms) helps extraction only. `research.quote_check` (evidence) guides
  extraction and verification. `research.cited_synthesis` (synthesis)
  guides the outline and paragraph. Each paragraph sees the quotes for
  its assigned fact numbers. Optional style applies only to paragraphs.
- Python uses `coding.requirements` (requirements), `coding.limit_spec`
  (brief) and `modules.project` (project) only in spec. Select the sample
  brief for a matching limit task only. Keep the two planned filenames
  even when adapting a rule from limit.py. The shared summary carries the
  signature and expected cases to both file calls, repair and usage.
  Optional conventions apply to writing and repair. Style applies to usage.

The check uses local Bindings callbacks, synthetic search pages and the
modules project fixture. The sample project and CLI brief are unrelated
to doubling an integer. The check inspects actual model messages for
resource placement and checks a scripted summary that omits those details.
It does not test MCP transport or prove that a live model will filter data.
