# Refactor one Python file

Select refactor 1.0.0. Attach coding.refactor from [items.json](items.json)
for analysis, planning, generation and repairs. Attach coding.review from
[the coding pack](../coding/items.json) for the final comparison only.
Both skills are optional.

Paste just the file contents into the task input. For example,

```python
def discount(total, limit=50):
    if total >= limit:
        result = total - 5
    else:
        result = total
    return result
```

Look for simpler returns with the same signature. At the default limit,
49 should stay 49 and 50 should become 45. Compare module.py with the
original before replacing any file. Static checks and review cannot prove
equivalence. The pipeline never runs the file.
