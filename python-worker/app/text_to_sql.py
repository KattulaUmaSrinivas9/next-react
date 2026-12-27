"""Retrieve the published schema guide, generate safe SQL, and format results."""

import asyncio
import json
import logging
import os
import re
from collections import deque
from typing import Any

import psycopg
from openai import OpenAI

from app.sql_execution import execute_read_query

logger = logging.getLogger(__name__)

EMBEDDING_MODEL = os.getenv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small")
CHAT_MODEL = os.getenv("OPENAI_CHAT_MODEL", "gpt-4.1-mini")
VECTOR_TOP_K = int(os.getenv("SCHEMA_RETRIEVAL_TOP_K", "12"))
MAX_RELATIONSHIP_HOPS = int(os.getenv("SCHEMA_RELATIONSHIP_MAX_HOPS", "4"))
VECTOR_DIMENSIONS = 1536
MAX_CONTEXT_CHARS = 42_000


def _database_url(variable_name: str, fallback: str | None = None) -> str:
    value = os.getenv(variable_name) or fallback
    if not value:
        raise RuntimeError(f"Set {variable_name} in the Python worker environment.")
    return value


def _embed_question(client: OpenAI, question: str) -> list[float]:
    result = client.embeddings.create(
        model=EMBEDDING_MODEL,
        input=question,
        dimensions=VECTOR_DIMENSIONS,
    )
    vector = result.data[0].embedding
    if len(vector) != VECTOR_DIMENSIONS:
        raise RuntimeError(f"Embedding model returned {len(vector)} values; expected {VECTOR_DIMENSIONS}.")
    return vector


def _table_from_metadata(metadata: dict[str, Any]) -> set[str]:
    tables: set[str] = set()
    schema = metadata.get("schema")
    table = metadata.get("table")
    if isinstance(table, str) and table:
        tables.add(f"{schema}.{table}" if isinstance(schema, str) and schema else table)
    for key in ("from_table", "to_table"):
        value = metadata.get(key)
        if isinstance(value, str) and value:
            tables.add(value)
    join_tables = metadata.get("join_tables")
    if isinstance(join_tables, list):
        tables.update(value for value in join_tables if isinstance(value, str) and value)
    return tables


def _tables_mentioned(text: str, known_tables: set[str]) -> set[str]:
    """Find schema tables named inside retrieved SQL examples and guide text."""
    lowered = text.casefold()
    mentioned: set[str] = set()
    for qualified_name in known_tables:
        _, table_name = qualified_name.rsplit(".", 1)
        table_pattern = rf"(?<![a-z0-9_]){re.escape(table_name.casefold())}(?![a-z0-9_])"
        if re.search(table_pattern, lowered):
            mentioned.add(qualified_name)
    return mentioned


def _find_relationship_path(
    start: str,
    target: str,
    graph: dict[str, list[tuple[str, dict[str, Any]]]],
) -> list[dict[str, Any]] | None:
    """Find a shortest path and return each relationship row on that path."""
    pending: deque[tuple[str, list[dict[str, Any]]]] = deque([(start, [])])
    visited = {start}
    while pending:
        current, path = pending.popleft()
        if current == target:
            return path
        if len(path) >= MAX_RELATIONSHIP_HOPS:
            continue
        for neighbor, relationship in graph.get(current, []):
            if neighbor not in visited:
                visited.add(neighbor)
                pending.append((neighbor, [*path, relationship]))
    return None


def _build_context(vector: list[float]) -> tuple[str, set[str], str]:
    """Load nearest documents and the shortest relationship paths between their tables."""
    vector_url = _database_url("VECTOR_DATABASE_URL", os.getenv("DATABASE_URL"))
    vector_literal = "[" + ",".join(str(value) for value in vector) + "]"
    with psycopg.connect(vector_url, connect_timeout=10) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """SELECT schema_version FROM ai.schema_versions
                   WHERE status = 'published'
                   ORDER BY published_at DESC NULLS LAST LIMIT 1"""
            )
            version_row = cursor.fetchone()
            if not version_row:
                raise RuntimeError("No published schema index was found in ai.schema_versions.")
            schema_version = version_row[0]

            cursor.execute(
                """SELECT object_name, object_type, summary, metadata,
                          (embedding <=> %s::vector) AS distance
                   FROM ai.schema_documents
                   WHERE schema_version = %s AND published = true AND embedding_model = %s
                   ORDER BY embedding <=> %s::vector
                   LIMIT %s""",
                (vector_literal, schema_version, EMBEDDING_MODEL, vector_literal, VECTOR_TOP_K),
            )
            nearest = cursor.fetchall()
            if not nearest:
                raise RuntimeError(f"Published schema version {schema_version} has no searchable documents.")

            cursor.execute(
                """SELECT from_table, to_table, join_condition, cardinality, bridge_table, description
                   FROM ai.schema_relationships WHERE schema_version = %s""",
                (schema_version,),
            )
            relationships = cursor.fetchall()

            cursor.execute(
                """SELECT DISTINCT metadata->>'schema', metadata->>'table'
                   FROM ai.schema_documents
                   WHERE schema_version = %s AND published = true
                     AND object_type IN ('table', 'column')
                     AND metadata->>'schema' IS NOT NULL AND metadata->>'table' IS NOT NULL""",
                (schema_version,),
            )
            known_tables = {
                f"{schema}.{table}"
                for schema, table in cursor.fetchall()
                if schema and table
            }

            seeds: set[str] = set()
            for object_name, _, summary, metadata, _ in nearest:
                if isinstance(metadata, dict):
                    seeds.update(_table_from_metadata(metadata))
                seeds.update(_tables_mentioned(f"{object_name}\n{summary}", known_tables))

            graph: dict[str, list[tuple[str, dict[str, Any]]]] = {}
            relationship_rows: list[dict[str, Any]] = []
            for from_table, to_table, join_condition, cardinality, bridge_table, description in relationships:
                row = {
                    "from_table": from_table,
                    "to_table": to_table,
                    "join_condition": join_condition,
                    "cardinality": cardinality,
                    "bridge_table": bridge_table,
                    "description": description,
                }
                graph.setdefault(from_table, []).append((to_table, row))
                graph.setdefault(to_table, []).append((from_table, row))
                relationship_rows.append(row)

            used_relationships: dict[tuple[str, str, str], dict[str, Any]] = {}
            tables = set(seeds)
            seed_list = sorted(seeds)
            for index, start in enumerate(seed_list):
                for target in seed_list[index + 1:]:
                    path = _find_relationship_path(start, target, graph)
                    if path:
                        for row in path:
                            key = (row["from_table"], row["to_table"], row["join_condition"])
                            used_relationships[key] = row
                            # Relationship paths can include real tables between the
                            # nearest-match tables, so every endpoint is queryable context.
                            tables.add(row["from_table"])
                            tables.add(row["to_table"])
                            if row["bridge_table"]:
                                tables.add(row["bridge_table"])

            # Add context documents for every table in the paths, including every column.
            expanded_docs: list[tuple[Any, ...]] = []
            if tables:
                cursor.execute(
                    """SELECT object_name, object_type, summary, metadata, 1.0 AS distance
                       FROM ai.schema_documents
                       WHERE schema_version = %s AND published = true
                         AND metadata->>'schema' IS NOT NULL
                         AND ((metadata->>'schema') || '.' || (metadata->>'table')) = ANY(%s)
                       ORDER BY object_type, object_name""",
                    (schema_version, sorted(tables)),
                )
                expanded_docs = cursor.fetchall()

    docs_by_key: dict[tuple[str, str], tuple[Any, ...]] = {}
    for row in [*nearest, *expanded_docs]:
        docs_by_key[(str(row[0]), str(row[1]))] = row

    allowed_tables = set(tables)
    # Include seed tables even when their table chunks were not in top-K.
    context_parts = [
        f"Published schema version: {schema_version}",
        "Retrieved schema and training guidance:",
    ]
    for row in docs_by_key.values():
        object_name, object_type, summary, metadata, distance = row
        if isinstance(metadata, dict):
            allowed_tables.update(_table_from_metadata(metadata))
        context_parts.append(f"[{object_type}] {object_name} (distance {float(distance):.3f})\n{summary}")
    if used_relationships:
        context_parts.append("Relationship paths between retrieved tables:")
        for row in used_relationships.values():
            context_parts.append(
                f"{row['from_table']} -> {row['to_table']}: {row['join_condition']} "
                f"({row['cardinality']}); {row['description']}"
            )
            if row["bridge_table"]:
                context_parts.append(f"Bridge table: {row['bridge_table']}")

    context = "\n\n".join(context_parts)[:MAX_CONTEXT_CHARS]
    return context, allowed_tables, schema_version


def _generate_sql(client: OpenAI, question: str, context: str) -> dict[str, Any]:
    result = client.chat.completions.create(
        model=CHAT_MODEL,
        temperature=0,
        response_format={"type": "json_object"},
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a careful PostgreSQL reporting assistant. Use only the supplied schema and training context. "
                    "Generate one read-only SELECT query (WITH ... SELECT is allowed). Never invent tables or columns. "
                    "Respect date boundaries and status/metric rules from the guide. Use explicit joins and avoid fanout "
                    "when aggregating across one-to-many or many-to-many relationships. For a general or total order "
                    "count, include every order status unless the user explicitly asks to exclude cancelled orders or "
                    "count only completed/valid orders. When asked for each month in or of this year, use the calendar "
                    "year from January 1 of the current year through January 1 of the next year, and generate all 12 "
                    "month buckets starting in January. Do not start the series at the current month; only use year-to-date "
                    "buckets when the user explicitly asks for year-to-date. Keep requested empty/future buckets with zero "
                    "counts. When the user asks for results by each member of a dimension "
                    "(for example, each subcategory), preserve members with zero matching facts: start from the dimension "
                    "table, use LEFT JOINs, and put fact-side filters in JOIN conditions instead of WHERE. For category "
                    "reports, classify each product through product_categories.is_primary = true so each product is "
                    "counted once at its most specific assigned category. If the user asks for top-level or root "
                    "categories, do not join those primary assignments directly to root rows: recursively follow each "
                    "assigned category's parent_category_id until parent_category_id IS NULL, then group by the root "
                    "category ID and name. This must handle arbitrary nesting. If zero-count top-level categories are "
                    "requested, start from all root categories and LEFT JOIN the pre-aggregated facts attributed to "
                    "those roots. If the user asks for subcategories, group by the primary assigned non-root category. "
                    "If the user says category without specifying top-level/root, group by primary assigned categories; "
                    "do not include non-root parent categories that have no primary product assignments just because "
                    "they have a parent_category_id. "
                    "Count distinct "
                    "order IDs when joining order items. For ambiguous requests, return "
                    "a clarification instead of guessing. Reply as JSON with keys: sql (string or null), title (string), "
                    "clarification (string or null), visualization (object). Visualization is either "
                    "{\"type\":\"table\"} or {\"type\":\"chart\",\"chartType\":\"auto|bar|line|pie\",\"xKey\":\"column alias\","
                    "\"series\":[{\"key\":\"numeric column alias\",\"label\":\"label\",\"color\":\"#2867d8\"}]}, "
                    "or long-format chart JSON {\"type\":\"chart\",\"chartType\":\"auto\",\"xKey\":\"week_start\","
                    "\"seriesBy\":\"subcategory\",\"valueKey\":\"order_count\"}. For general chart requests, set "
                    "chartType to auto so the frontend can choose from the data shape. Only set bar, line, or pie "
                    "when the user explicitly asks for that chart type. For daily, weekly, monthly, or yearly data "
                    "split by category, keep one SQL row per time bucket and category; use the time bucket as xKey, "
                    "the category as seriesBy, "
                    "and the numeric measure as valueKey. Interpret wording like 'average per week for every week' "
                    "as one count per week and subcategory, not one AVG collapsed across the month. Do not average "
                    "or collapse away time buckets when the user asks for each or every day, week, month, or year. "
                    "The frontend will pivot long-format "
                    "rows into line series. Only use AVG across the entire period when the user asks for one overall "
                    "average per subcategory. "
                    "Prefer a chart for grouped time trends or category comparisons; otherwise use a table."
                ),
            },
            {"role": "user", "content": f"Question:\n{question}\n\nSchema context:\n{context}"},
        ],
    )
    content = result.choices[0].message.content
    if not content:
        raise RuntimeError("The SQL model returned an empty response.")
    value = json.loads(content)
    if not isinstance(value, dict):
        raise RuntimeError("The SQL model response was not a JSON object.")
    return value


def _explicit_chart_type(question: str) -> str:
    """Only lock a chart type when the user names it; otherwise let the UI infer."""
    matches = [
        chart_type
        for chart_type in ("line", "bar", "pie")
        if re.search(rf"\b{chart_type}\s+(?:chart|graph)\b", question, re.IGNORECASE)
    ]
    return matches[0] if len(matches) == 1 else "auto"


def _format_response(title: str, visualization: Any, table: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(visualization, dict) or visualization.get("type") != "chart":
        return {**table, "title": title or table.get("title", "Query results")}

    chart_type = visualization.get("chartType")
    x_key = visualization.get("xKey")
    series = visualization.get("series")
    series_by = visualization.get("seriesBy")
    value_key = visualization.get("valueKey")
    columns = set(table.get("columns", []))
    if not isinstance(x_key, str) or x_key not in columns:
        return {**table, "title": title or table.get("title", "Query results")}

    if isinstance(series_by, str) and isinstance(value_key, str) and series_by in columns and value_key in columns:
        rows = table.get("rows", [])
        if not all(isinstance(row.get(value_key), int | float) for row in rows):
            return {**table, "title": title or table.get("title", "Query results")}
        response: dict[str, Any] = {
            "type": "chart",
            "title": title or "Query results",
            "xKey": x_key,
            "seriesBy": series_by,
            "valueKey": value_key,
            "data": rows,
        }
        if chart_type in {"auto", "bar", "line", "pie"}:
            response["chartType"] = chart_type
        return response

    if chart_type not in {"auto", "bar", "line", "pie"} or not isinstance(series, list):
        return {**table, "title": title or table.get("title", "Query results")}

    palette = ["#2867d8", "#e57454", "#37a876", "#9b6bd3"]
    clean_series: list[dict[str, str]] = []
    for item in series:
        if not isinstance(item, dict) or not isinstance(item.get("key"), str) or item["key"] not in columns:
            continue
        key = item["key"]
        if not all(isinstance(row.get(key), int | float) for row in table.get("rows", [])):
            continue
        clean_series.append({
            "key": key,
            "label": item.get("label") if isinstance(item.get("label"), str) else key,
            "color": item.get("color") if isinstance(item.get("color"), str) else palette[len(clean_series) % len(palette)],
        })
    if not clean_series:
        return {**table, "title": title or table.get("title", "Query results")}
    return {
        "type": "chart",
        "title": title or "Query results",
        "chartType": chart_type,
        "xKey": x_key,
        "series": clean_series,
        "data": table.get("rows", []),
    }


async def answer_question(question: str) -> dict[str, Any]:
    """Run retrieval, SQL generation, read-only execution, and JSON formatting."""
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return {"type": "text", "content": "AI reporting is not configured. Set OPENAI_API_KEY for the Python worker."}
    try:
        client = OpenAI(api_key=api_key)
        vector = await asyncio.to_thread(_embed_question, client, question)
        context, allowed_tables, version = await asyncio.to_thread(_build_context, vector)
        generated = await asyncio.to_thread(_generate_sql, client, question, context)
        clarification = generated.get("clarification")
        query = generated.get("sql")
        if isinstance(clarification, str) and clarification.strip():
            return {"type": "text", "content": clarification.strip()}
        if not isinstance(query, str) or not query.strip():
            return {"type": "text", "content": "I couldn't form a safe report query from that request. Please clarify the metric or date range."}
        logger.info(
            "chat.text_to_sql.query_generated schemaVersion=%s\nSQL:\n%s",
            version,
            query.strip(),
        )
        table = await execute_read_query(query, allowed_tables)
        if table.get("type") == "text":
            return table
        visualization = generated.get("visualization")
        if isinstance(visualization, dict) and visualization.get("type") == "chart":
            visualization = {
                **visualization,
                "chartType": _explicit_chart_type(question),
            }
        response = _format_response(str(generated.get("title") or "Query results"), visualization, table)
        logger.info("chat.text_to_sql.completed schemaVersion=%s responseType=%s rowCount=%s", version, response.get("type"), len(table.get("rows", [])))
        return response
    except ValueError as exc:
        logger.info("chat.text_to_sql.query_rejected errorType=%s", type(exc).__name__)
        return {"type": "text", "content": str(exc)}
    except Exception as exc:
        # Do not log exception text: provider/database errors can contain request details.
        logger.error("chat.text_to_sql.failed errorType=%s", type(exc).__name__)
        return {"type": "text", "content": "I couldn't complete that report. Check the Python worker configuration and logs, then try again."}
