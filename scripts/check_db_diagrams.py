"""Check the repository's DBML and Mermaid conventions against PostgreSQL."""

import os
import re
from pathlib import Path

import psycopg


def compare(label, actual, documented):
    if actual != documented:
        raise SystemExit(
            f"{label} mismatch. Missing: {sorted(actual - documented)}. "
            f"Extra: {sorted(documented - actual)}"
        )
    print(f"PASS: {len(actual)} {label}")


def main():
    dbml = Path("workbench_schema.dbml").read_text()
    er = Path("er_diagram.md").read_text().split("erDiagram")[-1]
    with psycopg.connect(os.environ["DATABASE_URL"].replace("+psycopg", "", 1)) as db:
        columns = set(
            db.execute("""
            SELECT table_name, column_name FROM information_schema.columns
            WHERE table_schema='public' AND table_name NOT IN ('alembic_version','llm_step_budgets')
        """)
        )
        keys = set(
            db.execute("""
            SELECT conrelid::regclass::text,
                   (SELECT string_agg(attname, ',' ORDER BY n)
                    FROM unnest(conkey) WITH ORDINALITY AS k(id,n)
                    JOIN pg_attribute ON attrelid=conrelid AND attnum=k.id),
                   confrelid::regclass::text,
                   (SELECT string_agg(attname, ',' ORDER BY n)
                    FROM unnest(confkey) WITH ORDINALITY AS k(id,n)
                    JOIN pg_attribute ON attrelid=confrelid AND attnum=k.id),
                   CASE confdeltype WHEN 'c' THEN 'cascade' WHEN 'n' THEN 'set null'
                       WHEN 'r' THEN 'restrict' WHEN 'a' THEN 'no action' ELSE 'other' END
            FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace
        """)
        )
    dbml_columns = {
        (table, field)
        for table, body in re.findall(r"^Table (\w+) \{(.*?)^\}", dbml, re.M | re.S)
        for field in re.findall(r'^  (\w+) [a-z"]', body, re.M)
    }
    er_columns = {
        (table, field)
        for table, body in re.findall(r"^    (\w+) \{(.*?)^    \}", er, re.M | re.S)
        for field in re.findall(r"^        \S+ (\w+)", body, re.M)
    }
    refs = set()
    for line in dbml.splitlines():
        if line.startswith("Ref: "):
            pair, action = line[5:].rstrip("]").split(" [delete: ")
            left, right = re.split(" [>-] ", pair.replace("(", "").replace(")", ""))
            refs.add(
                (*left.replace(" ", "").split("."), *right.replace(" ", "").split("."), action)
            )
    compare("DBML columns", columns, dbml_columns)
    compare("ER columns", columns, er_columns)
    compare("DBML foreign keys with delete actions", keys, refs)


if __name__ == "__main__":
    main()
