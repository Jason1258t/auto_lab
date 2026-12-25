# Research starter items

`items.json` contains three skills and two sample context notes. Each array
entry is one private library request (ItemIn, version 1). The briefs cover
different example tasks. Use only a brief that matches the question.

## Required routing

Format 2 accepts quote_check at summarize and verify, cited_synthesis
at synthesize and write, and survey_terms at summarize in research.
See the [access map](../../quality/pipeline_access.yaml) for deep research.
Select search_plan for query_plan, library_scope and survey_terms. It drafts queries without sending them to search. Review the text manually.
The table below gives the intended maximum scope for research.

| Item | Required steps | Never pass to |
| --- | --- | --- |
| research.query_plan | plan | search, fetch, summarize, verify, synthesize, write |
| research.quote_check | summarize, verify | plan, search, fetch, synthesize, write |
| research.cited_synthesis | synthesize, write | plan, search, fetch, summarize, verify |
| research.library_scope | plan | search, fetch, summarize, verify, synthesize, write |
| research.survey_terms | plan, summarize | search, fetch, verify, synthesize, write |

Exclude all other steps by default. Search receives only the resulting
queries. A query may reveal terms from a brief. Keep both examples out
of evidence and never use a glossary to fill gaps in a source.

## Evidence and checks

The table follows research 1.3.0 in this checkout. ARCHITECTURE.md still
lists 1.1.0 as newest. In 1.3.0, summarize pairs a claim with an exact
passage from one page (5–300 characters). The engine checks the passage
against the page. Verify retains only supported pairs. Synthesize and
write see numbered claims. Their references lead back to the original
quotes and sources. Review each final sentence against its linked passage.

For a manual check, try a page containing “Only weekend visits rose in May.”
The full sentence supports a rise in weekend visits in May. It cannot
support a rise in all visits. A paraphrase must never replace the exact
passage in the quote field.

Local checks cover the item schema, names, versions, counts, content
lengths and routing against the YAML. No model or database run is included.
