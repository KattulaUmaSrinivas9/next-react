from __future__ import annotations

from datetime import datetime, timezone
from typing import Sequence

import psycopg
from psycopg.types.json import Jsonb

from config import settings
from indexer import Document, Relationship


SCHEMA_SQL = """
CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS ai;

CREATE TABLE IF NOT EXISTS ai.schema_versions (
    schema_version text PRIMARY KEY,
    status text NOT NULL CHECK (status IN ('draft','published','archived')),
    source_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);

CREATE TABLE IF NOT EXISTS ai.schema_documents (
    document_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    schema_version text NOT NULL REFERENCES ai.schema_versions(schema_version),
    object_name text NOT NULL,
    object_type text NOT NULL CONSTRAINT schema_documents_object_type_check
        CHECK (object_type IN ('table','column','relationship','metric','business_rule','query_example','query_hint')),
    summary text NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    embedding_model text NOT NULL,
    embedding vector(1536) NOT NULL,
    content_hash text NOT NULL,
    published boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ai.schema_documents
    ADD COLUMN IF NOT EXISTS embedding_model text NOT NULL DEFAULT 'text-embedding-3-small';
ALTER TABLE ai.schema_documents DROP CONSTRAINT IF EXISTS schema_documents_object_type_check;
ALTER TABLE ai.schema_documents ADD CONSTRAINT schema_documents_object_type_check
    CHECK (object_type IN ('table','column','relationship','metric','business_rule','query_example','query_hint'));

CREATE TABLE IF NOT EXISTS ai.schema_relationships (
    schema_version text NOT NULL REFERENCES ai.schema_versions(schema_version),
    from_table text NOT NULL,
    to_table text NOT NULL,
    join_condition text NOT NULL,
    cardinality text NOT NULL CHECK (cardinality IN ('one_to_one','one_to_many','many_to_one','many_to_many')),
    bridge_table text,
    description text NOT NULL,
    PRIMARY KEY (schema_version, from_table, to_table)
);

CREATE INDEX IF NOT EXISTS schema_documents_embedding_hnsw_idx
    ON ai.schema_documents USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS schema_documents_version_type_idx
    ON ai.schema_documents (schema_version, object_type, object_name);
CREATE INDEX IF NOT EXISTS schema_documents_metadata_idx
    ON ai.schema_documents USING gin (metadata);
CREATE INDEX IF NOT EXISTS schema_relationships_from_idx
    ON ai.schema_relationships (schema_version, from_table);
CREATE INDEX IF NOT EXISTS schema_relationships_to_idx
    ON ai.schema_relationships (schema_version, to_table);
"""


def connect() -> psycopg.Connection:
    if not settings.database_url:
        raise RuntimeError("Set DATABASE_URL in the trainer .env file before publishing.")
    return psycopg.connect(settings.database_url)


def ensure_storage() -> None:
    with connect() as conn:
        with conn.cursor() as cur:
            for statement in SCHEMA_SQL.split(";"):
                if statement.strip():
                    cur.execute(statement)


def cached_embeddings(content_hashes: Sequence[str], embedding_model: str) -> dict[str, list[float]]:
    if not content_hashes:
        return {}
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """SELECT DISTINCT ON (content_hash) content_hash, embedding::text
                   FROM ai.schema_documents
                   WHERE embedding_model = %s AND content_hash = ANY(%s)
                   ORDER BY content_hash, published DESC, updated_at DESC""",
                (embedding_model, list(content_hashes)),
            )
            rows = cur.fetchall()
    return {
        content_hash: [float(value) for value in vector_text.strip("[]").split(",")]
        for content_hash, vector_text in rows
    }


def publish_version(
    schema_version: str,
    source_hash: str,
    embedding_model: str,
    documents: Sequence[Document],
    relationships: Sequence[Relationship],
    embeddings: Sequence[Sequence[float]],
) -> None:
    if len(documents) != len(embeddings):
        raise ValueError("Document and embedding counts do not match.")

    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """INSERT INTO ai.schema_versions (schema_version, status, source_hash)
                   VALUES (%s, 'draft', %s)
                   ON CONFLICT (schema_version) DO UPDATE
                   SET status = 'draft', source_hash = EXCLUDED.source_hash, published_at = NULL""",
                (schema_version, source_hash),
            )
            cur.execute("DELETE FROM ai.schema_documents WHERE schema_version = %s", (schema_version,))
            cur.execute("DELETE FROM ai.schema_relationships WHERE schema_version = %s", (schema_version,))

            for doc, embedding in zip(documents, embeddings):
                vector_value = "[" + ",".join(str(float(value)) for value in embedding) + "]"
                cur.execute(
                    """INSERT INTO ai.schema_documents
                       (schema_version, object_name, object_type, summary, metadata, embedding_model, embedding, content_hash)
                       VALUES (%s, %s, %s, %s, %s, %s, %s::vector, %s)""",
                    (schema_version, doc.object_name, doc.object_type, doc.summary, Jsonb(doc.metadata), embedding_model, vector_value, doc.content_hash),
                )

            for relation in relationships:
                cur.execute(
                    """INSERT INTO ai.schema_relationships
                       (schema_version, from_table, to_table, join_condition, cardinality, bridge_table, description)
                       VALUES (%s, %s, %s, %s, %s, %s, %s)
                       ON CONFLICT (schema_version, from_table, to_table) DO UPDATE SET
                         join_condition = EXCLUDED.join_condition,
                         cardinality = EXCLUDED.cardinality,
                         bridge_table = EXCLUDED.bridge_table,
                         description = EXCLUDED.description""",
                    (schema_version, relation.from_table, relation.to_table, relation.join_condition,
                     relation.cardinality, relation.bridge_table, relation.description),
                )

            cur.execute("UPDATE ai.schema_versions SET status = 'archived' WHERE status = 'published' AND schema_version <> %s", (schema_version,))
            cur.execute("UPDATE ai.schema_documents SET published = false WHERE published = true")
            cur.execute("UPDATE ai.schema_documents SET published = true WHERE schema_version = %s", (schema_version,))
            cur.execute(
                "UPDATE ai.schema_versions SET status = 'published', published_at = %s WHERE schema_version = %s",
                (datetime.now(timezone.utc), schema_version),
            )


def verify_published_version(
    schema_version: str,
    source_hash: str,
    embedding_model: str,
    expected_document_count: int,
    expected_relationship_count: int,
) -> dict[str, int | str]:
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT status, source_hash FROM ai.schema_versions WHERE schema_version = %s",
                (schema_version,),
            )
            version_row = cur.fetchone()
            if version_row is None:
                raise RuntimeError(f"Published version not found in Neon: {schema_version}")
            status, stored_source_hash = version_row
            if status != "published":
                raise RuntimeError(f"Version {schema_version} has status {status!r}, expected 'published'.")
            if stored_source_hash != source_hash:
                raise RuntimeError(f"Version {schema_version} source hash does not match the current training files.")

            cur.execute(
                """SELECT count(*),
                          count(*) FILTER (WHERE published),
                          count(*) FILTER (WHERE embedding_model = %s)
                   FROM ai.schema_documents WHERE schema_version = %s""",
                (embedding_model, schema_version),
            )
            document_count, published_count, model_count = cur.fetchone()
            cur.execute(
                "SELECT count(*) FROM ai.schema_relationships WHERE schema_version = %s",
                (schema_version,),
            )
            relationship_count = cur.fetchone()[0]

    if document_count != expected_document_count:
        raise RuntimeError(
            f"Stored document count is {document_count}; expected {expected_document_count}."
        )
    if published_count != expected_document_count:
        raise RuntimeError(
            f"Published document count is {published_count}; expected {expected_document_count}."
        )
    if model_count != expected_document_count:
        raise RuntimeError(
            f"Documents using {embedding_model!r}: {model_count}; expected {expected_document_count}."
        )
    if relationship_count != expected_relationship_count:
        raise RuntimeError(
            f"Stored relationship count is {relationship_count}; expected {expected_relationship_count}."
        )

    return {
        "document_count": document_count,
        "relationship_count": relationship_count,
        "status": status,
    }
