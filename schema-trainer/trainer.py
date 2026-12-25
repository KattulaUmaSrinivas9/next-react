from __future__ import annotations

import argparse
import sys
from pathlib import Path

from openai import OpenAI

from config import settings
from evaluator import evaluate_retrieval
from indexer import IndexPreview, build_index
from store import cached_embeddings, ensure_storage, publish_version, verify_published_version


VECTOR_DIMENSIONS = 1536


def source_path(value: str) -> Path:
    path = Path(value).expanduser()
    if not path.is_absolute():
        path = Path(__file__).resolve().parent / path
    return path.resolve()


def load_preview() -> IndexPreview:
    guide_file = source_path(settings.guide_path)
    sql_file = source_path(settings.schema_path)
    if not guide_file.is_file():
        raise FileNotFoundError(f"Guide file not found: {guide_file}")
    if not sql_file.is_file():
        raise FileNotFoundError(f"Training schema file not found: {sql_file}")
    markdown = guide_file.read_text(encoding="utf-8-sig")
    master_sql = sql_file.read_text(encoding="utf-8-sig")
    preview = build_index(markdown, master_sql)
    if not preview.tables:
        raise ValueError("No supported CREATE TABLE definitions were found in the master SQL file.")
    return preview


def show_preview(preview: IndexPreview) -> None:
    print(f"Source version: v-{preview.source_hash[:16]}")
    print(f"Tables found: {len(preview.tables)}")
    print(f"Documents prepared: {len(preview.documents)}")
    print(f"Relationship paths: {len(preview.relationships)}")
    for object_type, count in sorted(preview.public_dict()["document_counts"].items()):
        print(f"  {object_type}: {count}")
    print("\nTables:")
    for table in preview.tables:
        print(f"  {table}")
    if preview.warnings:
        print("\nWarnings:")
        for warning in preview.warnings:
            print(f"  - {warning}")


def embed_changed_documents(preview: IndexPreview) -> tuple[list[list[float]], int]:
    if not settings.database_url:
        raise RuntimeError("Set DATABASE_URL in the trainer .env file before publishing.")
    if settings.batch_size < 1:
        raise ValueError("BATCH_SIZE must be at least 1.")
    if not settings.openai_api_key:
        raise RuntimeError("Set OPENAI_API_KEY in the trainer .env file before publishing.")
    ensure_storage()
    cached = cached_embeddings(
        [doc.content_hash for doc in preview.documents],
        settings.openai_embedding_model,
    )
    missing_by_hash = {
        doc.content_hash: doc.summary
        for doc in preview.documents
        if doc.content_hash not in cached
    }
    generated: dict[str, list[float]] = {}
    if missing_by_hash:
        client = OpenAI(api_key=settings.openai_api_key)
        missing = list(missing_by_hash.items())
        for start in range(0, len(missing), settings.batch_size):
            batch = missing[start : start + settings.batch_size]
            result = client.embeddings.create(
                model=settings.openai_embedding_model,
                input=[summary for _, summary in batch],
                dimensions=VECTOR_DIMENSIONS,
            )
            if len(result.data) != len(batch):
                raise RuntimeError("Embedding provider returned an unexpected number of vectors.")
            for (content_hash, _), item in zip(batch, result.data):
                generated[content_hash] = item.embedding

    vectors = [cached.get(doc.content_hash) or generated[doc.content_hash] for doc in preview.documents]
    if any(len(vector) != VECTOR_DIMENSIONS for vector in vectors):
        raise RuntimeError(f"Embedding vectors must have {VECTOR_DIMENSIONS} dimensions.")
    return vectors, len(generated)


def train(preview: IndexPreview) -> None:
    vectors, newly_embedded = embed_changed_documents(preview)
    version = "v-" + preview.source_hash
    publish_version(
        version,
        preview.source_hash,
        settings.openai_embedding_model,
        preview.documents,
        preview.relationships,
        vectors,
    )
    print(f"\nPublished schema version: {version}")
    print(f"Documents reused from previous versions: {len(preview.documents) - newly_embedded}")
    print(f"Documents newly embedded: {newly_embedded}")
    print(f"Relationship paths stored: {len(preview.relationships)}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Index static schema documentation into Neon pgvector.")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--preview", action="store_true", help="Parse source files without connecting to Neon or calling OpenAI.")
    group.add_argument("--verify", action="store_true", help="Check the current source version against published Neon rows without calling OpenAI.")
    group.add_argument("--evaluate", action="store_true", help="Measure retrieval coverage with the labeled benchmark questions.")
    args = parser.parse_args()
    try:
        preview = load_preview()
        show_preview(preview)
        if args.preview:
            print("\nPreview only; no embeddings or database rows were written.")
            return 0
        if args.verify:
            version = "v-" + preview.source_hash
            result = verify_published_version(
                version,
                preview.source_hash,
                settings.openai_embedding_model,
                len(preview.documents),
                len(preview.relationships),
            )
            print(f"\nVerified published schema version: {version}")
            print(f"Status: {result['status']}")
            print(f"Published documents: {result['document_count']}")
            print(f"Relationship paths: {result['relationship_count']}")
            return 0
        if args.evaluate:
            evaluate_retrieval(preview)
            return 0
        train(preview)
        return 0
    except Exception as exc:
        print(f"Trainer failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
