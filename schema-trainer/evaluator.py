from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from openai import OpenAI

from config import settings
from indexer import IndexPreview
from store import connect


def _table_name(value: Any, schema: Any = None) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    if "." in value:
        return value
    if isinstance(schema, str) and schema:
        return f"{schema}.{value}"
    return None


def _tables_in_document(document: dict[str, Any]) -> set[str]:
    metadata = document.get("metadata") or {}
    found: set[str] = set()
    for key in ("table", "from_table", "to_table", "bridge_table"):
        name = _table_name(metadata.get(key), metadata.get("schema"))
        if name:
            found.add(name)
    for text in (document.get("object_name", ""), document.get("summary", "")):
        for match in re.findall(r"\b([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)?)\b", text, re.IGNORECASE):
            found.add(".".join(match.split(".")[:2]))
    return found


def _columns_in_document(document: dict[str, Any], required_columns: set[str]) -> set[str]:
    found: set[str] = set()
    if document.get("object_type") == "column" and document.get("object_name") in required_columns:
        found.add(document["object_name"])
    metadata = document.get("metadata") or {}
    table_name = _table_name(metadata.get("table"), metadata.get("schema"))
    columns = metadata.get("columns")
    if table_name and isinstance(columns, list):
        found.update(
            f"{table_name}.{column}"
            for column in columns
            if isinstance(column, str) and f"{table_name}.{column}" in required_columns
        )

    text = f"{document.get('object_name', '')}\n{document.get('summary', '')}"
    for column_reference in required_columns:
        referenced_table, column_name = column_reference.rsplit(".", 1)
        short_table_name = referenced_table.rsplit(".", 1)[-1]
        table_mentioned = referenced_table in text or re.search(
            rf"\b{re.escape(short_table_name)}\b", text, re.IGNORECASE
        )
        column_mentioned = re.search(rf"\b{re.escape(column_name)}\b", text, re.IGNORECASE)
        if table_mentioned and column_mentioned:
            found.add(column_reference)
    return found


def _relationship_graph(rows: list[tuple[str, str, str | None]]) -> dict[str, set[str]]:
    graph: dict[str, set[str]] = {}
    for from_table, to_table, bridge_table in rows:
        if bridge_table:
            graph.setdefault(from_table, set()).add(bridge_table)
            graph.setdefault(bridge_table, set()).update((from_table, to_table))
            graph.setdefault(to_table, set()).add(bridge_table)
        else:
            graph.setdefault(from_table, set()).add(to_table)
            graph.setdefault(to_table, set()).add(from_table)
    return graph


def evaluate_retrieval(preview: IndexPreview) -> None:
    if not settings.database_url:
        raise RuntimeError("Set DATABASE_URL in the trainer .env file before evaluating retrieval.")
    if not settings.openai_api_key:
        raise RuntimeError("Set OPENAI_API_KEY in the trainer .env file before evaluating retrieval.")

    benchmark_file = Path(settings.benchmark_path).expanduser()
    if not benchmark_file.is_absolute():
        benchmark_file = Path(__file__).resolve().parent / benchmark_file
    if not benchmark_file.is_file():
        raise FileNotFoundError(f"Retrieval benchmark file not found: {benchmark_file}")
    benchmark = json.loads(benchmark_file.read_text(encoding="utf-8-sig"))
    cases = benchmark.get("cases")
    if not isinstance(cases, list) or not cases:
        raise ValueError("Benchmark file must contain a non-empty 'cases' array.")
    top_k = int(benchmark.get("top_k", 10))
    if top_k < 1:
        raise ValueError("Benchmark top_k must be at least 1.")
    for case in cases:
        if not isinstance(case.get("question"), str) or not case.get("required_tables"):
            raise ValueError("Each benchmark case needs a question and at least one required table.")
        if not all(isinstance(concept, str) for concept in case.get("required_concepts", [])):
            raise ValueError(f"Benchmark case {case.get('id', '<unnamed>')} has an invalid required_concepts value.")
    known_tables = set(preview.tables)
    known_columns = {doc.object_name for doc in preview.documents if doc.object_type == "column"}
    for case in cases:
        unknown_tables = set(case["required_tables"]) - known_tables
        unknown_columns = set(case.get("required_columns", [])) - known_columns
        if unknown_tables or unknown_columns:
            raise ValueError(
                f"Benchmark case {case.get('id', '<unnamed>')} references unknown schema items: "
                f"tables={sorted(unknown_tables)}, columns={sorted(unknown_columns)}"
            )
    case_ids = {case.get("id") for case in cases}
    path_cases = benchmark.get("required_join_paths", [])
    for path_case in path_cases:
        path = path_case.get("path", [])
        if path_case.get("case_id") not in case_ids or len(path) < 2:
            raise ValueError("Each join-path check needs a known case_id and at least two tables in path.")
        if set(path) - known_tables or set(path_case.get("anchors", [])) - known_tables:
            raise ValueError(f"Join-path check {path_case['case_id']} references unknown tables.")

    version = "v-" + preview.source_hash
    client = OpenAI(api_key=settings.openai_api_key)
    response = client.embeddings.create(
        model=settings.openai_embedding_model,
        input=[case["question"] for case in cases],
        dimensions=1536,
    )
    if len(response.data) != len(cases):
        raise RuntimeError("Embedding provider returned an unexpected number of benchmark vectors.")
    question_vectors = {item.index: item.embedding for item in response.data}

    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute(
                "SELECT status FROM ai.schema_versions WHERE schema_version = %s",
                (version,),
            )
            version_row = cur.fetchone()
            if version_row is None or version_row[0] != "published":
                raise RuntimeError(f"Current source version is not published in Neon: {version}")
            cur.execute(
                "SELECT from_table, to_table, bridge_table FROM ai.schema_relationships WHERE schema_version = %s",
                (version,),
            )
            graph = _relationship_graph(cur.fetchall())

            total_required_tables = 0
            total_direct_table_hits = 0
            total_required_columns = 0
            total_column_hits = 0
            total_required_concepts = 0
            total_concept_hits = 0
            direct_tables_by_case: dict[str, set[str]] = {}
            print(f"\nRetrieval benchmark: {benchmark.get('name', benchmark_file.name)}")
            print(f"Cases: {len(cases)} | top K: {top_k} | labeled join-path checks: {len(path_cases)}")

            for index, case in enumerate(cases):
                vector_text = "[" + ",".join(str(float(value)) for value in question_vectors[index]) + "]"
                cur.execute(
                    """SELECT object_name, object_type, summary, metadata,
                              1 - (embedding <=> %s::vector) AS similarity
                       FROM ai.schema_documents
                       WHERE schema_version = %s AND published = true AND embedding_model = %s
                       ORDER BY embedding <=> %s::vector
                       LIMIT %s""",
                    (vector_text, version, settings.openai_embedding_model, vector_text, top_k),
                )
                documents = [
                    {"object_name": row[0], "object_type": row[1], "summary": row[2], "metadata": row[3], "similarity": row[4]}
                    for row in cur.fetchall()
                ]
                direct_tables = set().union(*(_tables_in_document(document) for document in documents)) if documents else set()
                direct_tables_by_case[case.get("id", str(index + 1))] = direct_tables
                required_tables = set(case["required_tables"])
                required_columns = set(case.get("required_columns", []))
                required_concepts = set(case.get("required_concepts", []))
                direct_table_hits = required_tables & direct_tables
                retrieved_columns = set().union(
                    *(_columns_in_document(document, required_columns) for document in documents)
                ) if documents else set()
                column_hits = required_columns & retrieved_columns
                retrieved_text = "\n".join(
                    f"{document['object_name']}\n{document['summary']}\n{json.dumps(document.get('metadata') or {}, ensure_ascii=False)}"
                    for document in documents
                ).casefold()
                concept_hits = {concept for concept in required_concepts if concept.casefold() in retrieved_text}
                total_required_tables += len(required_tables)
                total_direct_table_hits += len(direct_table_hits)
                total_required_columns += len(required_columns)
                total_column_hits += len(column_hits)
                total_required_concepts += len(required_concepts)
                total_concept_hits += len(concept_hits)

                print(
                    f"[{case.get('id', index + 1)}] tables {len(direct_table_hits)}/{len(required_tables)}; "
                    f"columns {len(column_hits)}/{len(required_columns)}; "
                    f"concepts {len(concept_hits)}/{len(required_concepts)}"
                )
                missing_tables = sorted(required_tables - direct_tables)
                missing_columns = sorted(required_columns - retrieved_columns)
                missing_concepts = sorted(required_concepts - concept_hits)
                if missing_tables:
                    print(f"  Missing direct tables: {', '.join(missing_tables)}")
                if missing_columns:
                    print(f"  Missing direct columns: {', '.join(missing_columns)}")
                if missing_concepts:
                    print(f"  Missing business concepts: {', '.join(missing_concepts)}")
                if missing_tables or missing_columns or missing_concepts:
                    print("  Retrieved docs: " + ", ".join(
                        f"{document['object_name']} ({document['similarity']:.3f})"
                        for document in documents
                    ))

            passed_paths = 0
            for path_case in path_cases:
                case_id = path_case["case_id"]
                direct_tables = direct_tables_by_case.get(case_id, set())
                missing_anchors = sorted(set(path_case.get("anchors", [])) - direct_tables)
                path = path_case["path"]
                missing_edges = [f"{left} -> {right}" for left, right in zip(path, path[1:]) if right not in graph.get(left, set())]
                passed = not missing_anchors and not missing_edges
                passed_paths += int(passed)
                print(f"[join path {case_id}] {'available' if passed else 'failed'}")
                if missing_anchors:
                    print(f"  Missing retrieved anchors: {', '.join(missing_anchors)}")
                if missing_edges:
                    print(f"  Missing stored relationships: {', '.join(missing_edges)}")

    table_recall = total_direct_table_hits / total_required_tables if total_required_tables else 1.0
    column_recall = total_column_hits / total_required_columns if total_required_columns else 1.0
    concept_recall = total_concept_hits / total_required_concepts if total_required_concepts else 1.0
    print(f"\nOverall required-table Recall@{top_k}: {table_recall:.1%}")
    print(f"Overall required-column Recall@{top_k}: {column_recall:.1%}")
    print(f"Overall required-concept Recall@{top_k}: {concept_recall:.1%}")
    if path_cases:
        print(f"Retrieved-anchor join-path availability: {passed_paths}/{len(path_cases)}")
    print("Join-path checks test stored metadata and retrieved endpoints, not chatbot SQL generation or execution.")
