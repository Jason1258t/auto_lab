# Format 2 compatibility

117 pairs. 32 passed, 85 rejected. 9 sets passed. 0 failures.

Run `uv run --offline python quality/check_compatibility.py` from the repository root to regenerate this file after adding resources.
The check reads the latest YAML release in each pipeline folder and all starter/*/items.json files. Drafts use the stored JSON content.

Step IDs show direct access in real engine handlers after worker binding. A dash means the worker explicitly rejected an unmatched or ambiguous input. This is expected. FAIL means a check or fixture needs investigation and exits nonzero.
The set uses the first matching resource per slot in file order. Its cell lists the union of active steps. n/a means no matches.

Model replies, DNS, HTTP and MCP calls are local fixtures. This checks routing and execution, without a database, queue, live provider or assessment of output quality.

| Resource | code 2.0.0 | deep_research 2.0.0 | python_cli 2.0.0 | refactor 1.0.0 | research 2.0.0 | rofl_article 2.0.0 | search_plan 1.0.0 | flows.literature 2.1.0 | flows.python 2.1.0 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| coding.requirements v1 | spec | — | requirements | — | — | — | — | — | spec |
| coding.review v1 | — | — | review | review | — | — | — | — | — |
| coding.test_plan v1 | — | — | test_plan | — | — | — | — | — | — |
| coding.limit_spec v1 | spec | — | requirements, test_plan, review | — | — | — | — | — | spec |
| coding.limit_patch v1 | — | — | review | — | — | — | — | — | — |
| modules.literature v1 | — | r1_search, r2_search, r3_search | — | — | search | search | — | search | — |
| modules.project v1 | spec | — | requirements, review | — | — | — | — | — | spec |
| coding.refactor v1 | spec, write, fix | — | requirements, design, write, fix1, fix2 | analyze, plan, write, fix | — | — | — | — | — |
| research.query_plan v1 | — | — | — | — | — | — | plan | — | — |
| research.quote_check v1 | — | r3_facts, verify | — | — | summarize, verify | — | — | summarize, verify | — |
| research.cited_synthesis v1 | — | subplan, write | — | — | synthesize, write | — | — | synthesize, write | — |
| research.library_scope v1 | — | — | — | — | — | — | plan | — | — |
| research.survey_terms v1 | — | r3_facts | — | — | summarize | — | plan | summarize | — |
| **Set** | spec, write, fix | r1_search, r2_search, r3_search, r3_facts, verify, subplan, write | requirements, test_plan, design, write, fix1, fix2, review | analyze, plan, write, fix, review | search, summarize, verify, synthesize, write | search | plan | search, summarize, verify, synthesize, write | spec |
