from __future__ import annotations

import hashlib
import itertools
import re
from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class Document:
    object_name: str
    object_type: str
    summary: str
    metadata: dict[str, Any] = field(default_factory=dict)
    content_hash: str = ""

    def finalize(self) -> "Document":
        self.content_hash = hashlib.sha256(self.summary.encode("utf-8")).hexdigest()
        return self


@dataclass
class Relationship:
    from_table: str
    to_table: str
    join_condition: str
    cardinality: str
    bridge_table: str | None
    description: str


@dataclass
class IndexPreview:
    source_hash: str
    tables: list[str]
    documents: list[Document]
    relationships: list[Relationship]
    warnings: list[str]

    def public_dict(self) -> dict[str, Any]:
        counts: dict[str, int] = {}
        for doc in self.documents:
            counts[doc.object_type] = counts.get(doc.object_type, 0) + 1
        return {
            "source_hash": self.source_hash,
            "tables": self.tables,
            "table_count": len(self.tables),
            "document_count": len(self.documents),
            "document_counts": counts,
            "relationship_count": len(self.relationships),
            "relationships": [asdict(item) for item in self.relationships],
            "warnings": self.warnings,
            "documents": [
                {
                    "object_name": doc.object_name,
                    "object_type": doc.object_type,
                    "summary": doc.summary,
                    "metadata": doc.metadata,
                }
                for doc in self.documents
            ],
        }


def _unquote_sql(value: str) -> str:
    return value.replace("''", "'")


def _split_markdown_sections(markdown: str) -> dict[str, str]:
    sections: dict[str, list[str]] = {}
    current = "overview"
    sections[current] = []
    for line in markdown.splitlines():
        heading = re.match(r"^#{1,3}\s+(.+?)\s*$", line)
        if heading:
            current = heading.group(1).strip()
            sections.setdefault(current, [])
        else:
            sections.setdefault(current, []).append(line)
    return {name: "\n".join(lines).strip() for name, lines in sections.items()}


def _chunk_text(text: str, max_chars: int = 6000) -> list[str]:
    blocks = text.split("\n\n")
    chunks: list[str] = []
    current = ""
    for block in blocks:
        pieces = [block[index : index + max_chars] for index in range(0, len(block), max_chars)] or [""]
        for piece in pieces:
            candidate = f"{current}\n\n{piece}".strip() if current else piece
            if len(candidate) > max_chars and current:
                chunks.append(current)
                current = piece
            else:
                current = candidate
    if current:
        chunks.append(current)
    return chunks


def build_index(markdown: str, master_sql: str) -> IndexPreview:
    source_hash = hashlib.sha256((markdown + "\n--MASTER-SQL--\n" + master_sql).encode("utf-8")).hexdigest()
    warnings: list[str] = []
    tables: dict[str, dict[str, Any]] = {}

    # Parse the selected static DDL file; no live database introspection is used.
    create_pattern = re.compile(
        r"CREATE TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\s*\((.*?)\n\);",
        re.IGNORECASE | re.DOTALL,
    )
    for match in create_pattern.finditer(master_sql):
        table_name, body = match.groups()
        columns: list[dict[str, str]] = []
        foreign_keys: list[tuple[str, str, str]] = []
        primary_columns: set[str] = set()
        table_primary = re.search(r"PRIMARY\s+KEY\s*\(([^)]+)\)", body, re.IGNORECASE)
        if table_primary:
            primary_columns.update(re.findall(r"[a-z_][a-z0-9_]*", table_primary.group(1), re.IGNORECASE))
        table_foreign_key_pattern = re.compile(
            r"FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+"
            r"((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\s*\(([^)]+)\)",
            re.IGNORECASE,
        )
        for fk_match in table_foreign_key_pattern.finditer(body):
            local_columns = re.findall(r"[a-z_][a-z0-9_]*", fk_match.group(1), re.IGNORECASE)
            target_columns = re.findall(r"[a-z_][a-z0-9_]*", fk_match.group(3), re.IGNORECASE)
            if len(local_columns) == len(target_columns):
                foreign_keys.extend(zip(local_columns, [fk_match.group(2)] * len(local_columns), target_columns))
        for raw_line in body.splitlines():
            line = raw_line.strip().rstrip(",")
            if not line or line.startswith(("PRIMARY KEY", "UNIQUE", "CHECK", "CONSTRAINT", "FOREIGN KEY")):
                continue
            column_match = re.match(r"([a-z_][a-z0-9_]*)\s+(.+)$", line, re.IGNORECASE)
            if not column_match:
                continue
            column_name, definition = column_match.groups()
            if re.search(r"\bPRIMARY\s+KEY\b", definition, re.IGNORECASE):
                primary_columns.add(column_name)
            ref = re.search(
                r"REFERENCES\s+((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\s*\(([a-z_][a-z0-9_]*)\)",
                definition,
                re.IGNORECASE,
            )
            if ref:
                foreign_keys.append((column_name, ref.group(1), ref.group(2)))
            type_text = re.split(r"\s+(?:NOT NULL|NULL|DEFAULT|PRIMARY KEY|UNIQUE|CHECK|REFERENCES)\b", definition, maxsplit=1, flags=re.IGNORECASE)[0]
            columns.append({"name": column_name, "type": type_text, "definition": definition})
        tables[table_name] = {
            "columns": columns,
            "foreign_keys": list(dict.fromkeys(foreign_keys)),
            "primary_columns": primary_columns,
            "description": "",
        }

    alter_foreign_key_pattern = re.compile(
        r"ALTER\s+TABLE\s+(?:ONLY\s+)?((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\s+"
        r"ADD\s+(?:CONSTRAINT\s+[a-z_][a-z0-9_]*\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*"
        r"REFERENCES\s+((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\s*\(([^)]+)\)\s*;",
        re.IGNORECASE,
    )
    for match in alter_foreign_key_pattern.finditer(master_sql):
        source_table, local_text, target_table, target_text = match.groups()
        if source_table not in tables:
            continue
        local_columns = re.findall(r"[a-z_][a-z0-9_]*", local_text, re.IGNORECASE)
        target_columns = re.findall(r"[a-z_][a-z0-9_]*", target_text, re.IGNORECASE)
        if len(local_columns) == len(target_columns):
            tables[source_table]["foreign_keys"].extend(
                zip(local_columns, [target_table] * len(local_columns), target_columns)
            )
            tables[source_table]["foreign_keys"] = list(dict.fromkeys(tables[source_table]["foreign_keys"]))

    table_comments = re.compile(
        r"COMMENT ON TABLE\s+((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\s+IS\s+'((?:''|[^'])*)'\s*;",
        re.IGNORECASE,
    )
    for table_name, text in table_comments.findall(master_sql):
        if table_name in tables:
            tables[table_name]["description"] = _unquote_sql(text)

    column_comments: dict[tuple[str, str], str] = {}
    column_comment_pattern = re.compile(
        r"COMMENT ON COLUMN\s+((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)\s+IS\s+'((?:''|[^'])*)'\s*;",
        re.IGNORECASE,
    )
    for table_name, column_name, text in column_comment_pattern.findall(master_sql):
        column_comments[(table_name, column_name)] = _unquote_sql(text)

    documents: list[Document] = []
    relationships: list[Relationship] = []
    for table_name, info in tables.items():
        column_lines = []
        for column in info["columns"]:
            description = column_comments.get((table_name, column["name"]), "No column description provided.")
            column_lines.append(f"{column['name']} ({column['type']}): {description}")
            documents.append(
                Document(
                    object_name=f"{table_name}.{column['name']}",
                    object_type="column",
                    summary=f"COLUMN {table_name}.{column['name']} ({column['type']}): {description}",
                    metadata={
                        "schema": table_name.rsplit(".", 1)[0] if "." in table_name else "public",
                        "table": table_name.split(".")[-1],
                        "column": column["name"],
                    },
                ).finalize()
            )
        table_text = (
            f"TABLE {table_name}: {info['description'] or 'No table description provided.'}\n"
            + "Columns:\n- " + "\n- ".join(column_lines)
        )
        table_chunks = _chunk_text(table_text)
        for chunk_number, table_chunk in enumerate(table_chunks, start=1):
            documents.append(
                Document(
                    object_name=table_name if chunk_number == 1 else f"{table_name}#part{chunk_number}",
                    object_type="table",
                    summary=table_chunk,
                    metadata={
                        "schema": table_name.rsplit(".", 1)[0] if "." in table_name else "public",
                        "table": table_name.split(".")[-1],
                        "columns": [column["name"] for column in info["columns"]],
                        "part": chunk_number,
                    },
                ).finalize()
            )
        for local_column, target_table, target_column in info["foreign_keys"]:
            join_condition = f"{table_name}.{local_column} = {target_table}.{target_column}"
            relation = Relationship(
                from_table=table_name,
                to_table=target_table,
                join_condition=join_condition,
                cardinality="many_to_one",
                bridge_table=None,
                description=f"Join {table_name} to {target_table} on {join_condition}.",
            )
            relationships.append(relation)
            documents.append(
                Document(
                    object_name=f"{table_name} -> {target_table}",
                    object_type="relationship",
                    summary=relation.description,
                    metadata={
                        "from_table": table_name,
                        "to_table": target_table,
                        "join_condition": join_condition,
                        "cardinality": relation.cardinality,
                        "traverse_bidirectionally": True,
                    },
                ).finalize()
            )

    # Infer junction tables from composite primary keys made entirely of
    # foreign-key columns, rather than naming a specific bridge table.
    for bridge_name, info in tables.items():
        foreign_columns = {local for local, _, _ in info["foreign_keys"]}
        if len(info["foreign_keys"]) < 2 or not info["primary_columns"]:
            continue
        if not info["primary_columns"].issubset(foreign_columns):
            continue
        foreign_key_by_column = {local: (target, target_column) for local, target, target_column in info["foreign_keys"]}
        for left_column, right_column in itertools.combinations(sorted(info["primary_columns"]), 2):
            left_table, left_target_column = foreign_key_by_column[left_column]
            right_table, right_target_column = foreign_key_by_column[right_column]
            if left_table == right_table:
                continue
            join_condition = (
                f"{left_table}.{left_target_column} = {bridge_name}.{left_column} AND "
                f"{bridge_name}.{right_column} = {right_table}.{right_target_column}"
            )
            description = (
                f"Many-to-many relationship between {left_table} and {right_table} through {bridge_name}. "
                f"Join with {join_condition}."
            )
            relation = Relationship(
                left_table, right_table, join_condition, "many_to_many", bridge_name, description
            )
            relationships.append(relation)
            documents.append(
                Document(
                    object_name=f"{left_table} <-> {right_table}",
                    object_type="relationship",
                    summary=description,
                    metadata={
                        "from_table": left_table,
                        "to_table": right_table,
                        "bridge_table": bridge_name,
                        "cardinality": "many_to_many",
                        "join_tables": [left_table, bridge_name, right_table],
                        "traverse_bidirectionally": True,
                    },
                ).finalize()
            )

    sections = _split_markdown_sections(markdown)
    for title, body in sections.items():
        if not body or title.casefold().startswith("pgvector schema retrieval"):
            continue
        if title.casefold() == "table catalog":
            for line in body.splitlines():
                row = re.match(r"^\|\s*`([^`]+)`\s*\|(.+)$", line)
                if row:
                    documents.append(
                        Document(
                            object_name=row.group(1),
                            object_type="table",
                            summary=f"TABLE GUIDE {row.group(1)}: {row.group(2).replace('|', ' ').strip()}",
                            metadata={"source": "markdown_table_catalog", "table": row.group(1)},
                        ).finalize()
                    )
            continue
        is_query_example = "```sql" in body.casefold() or any(
            term in title.casefold() for term in ("query", "trend", "example")
        )
        object_type = "query_example" if is_query_example else "business_rule"
        for part_number, chunk in enumerate(_chunk_text(body), start=1):
            documents.append(
                Document(
                    object_name=f"guide:{title}" if part_number == 1 else f"guide:{title}#part{part_number}",
                    object_type=object_type,
                    summary=f"{title}\n{chunk}",
                    metadata={
                        "source": "markdown_guide",
                        "section": title,
                        "part": part_number,
                    },
                ).finalize()
            )

    if not tables:
        warnings.append("No supported CREATE TABLE statements were found in the master SQL file.")
    if not column_comments:
        warnings.append("No COMMENT ON COLUMN statements were found; column chunks will have fallback descriptions.")
    if len(column_comments) < sum(len(value["columns"]) for value in tables.values()):
        warnings.append("Some SQL columns have no COMMENT ON COLUMN description.")
    return IndexPreview(
        source_hash=source_hash,
        tables=sorted(tables),
        documents=documents,
        relationships=relationships,
        warnings=warnings,
    )
