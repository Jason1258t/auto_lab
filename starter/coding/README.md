# Coding starter

[items.json](items.json) contains three skills and two fictional context
examples, all at revision 1. Each array entry is one library ItemIn.
This pack adds no pipeline.

## Required routing

The table covers python_cli 2.0.0. The test_plan step runs before design.
The code pipeline also accepts coding.requirements and coding.limit_spec
at spec. Avoid attaching private inputs to legacy pipelines.

| Resource | Allowed steps | Keep out of |
| --- | --- | --- |
| coding.requirements | requirements | Design, code generation, fixes, review and test planning |
| coding.review | review | Requirements, generation, fixes and test planning |
| coding.test_plan | test_plan | Requirements, generation, review and test execution |
| coding.limit_spec | requirements, review, test_plan for the sample CLI only | Design, generation, fixes, usage and unrelated tasks |
| coding.limit_patch | review of the sample change only | Requirements, generation, fixes and independent test planning |

## Walkthrough

Pair the contract with one skill at a time. For requirements, check that
both endpoints remain valid. For review, also supply the patch. The new
comparison rejects 50, which violates R1. For independent test planning,
use R1 and R2 without the patch. Inputs 49 and 50 should succeed and 51
should fail with exit code 2. These are expectations, not run results.
