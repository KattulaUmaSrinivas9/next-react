# Python chat worker

The Python worker consumes chat requests from RabbitMQ. It embeds natural-language questions, retrieves the latest published schema index from Neon pgvector, expands relevant join paths, generates read-only SQL, runs it against PostgreSQL, and publishes JSON table or chart responses back through RabbitMQ.

## Environment

Configure these values in `python-worker/.env` locally and in the Python worker's production environment:

- `RABBITMQ_URL`: broker URL reachable by both Next.js and Python.
- `CHAT_REQUEST_QUEUE`: durable request queue; default `chat.requests`.
- `CHAT_RESPONSE_EXCHANGE`: durable fanout response exchange; default `chat.responses.fanout`.
- `CHAT_WORKER_PREFETCH`: concurrent unacknowledged requests; default `1`.
- `VECTOR_DATABASE_URL`: Neon URL for the schema trainer's `ai.schema_versions`, `ai.schema_documents`, and `ai.schema_relationships` tables.
- `DATABASE_URL`: business database URL used for SQL execution. Use a database role with read-only grants.
- `OPENAI_API_KEY`: used for question embeddings and SQL generation. Keep it in environment secrets, never in source control.
- `OPENAI_EMBEDDING_MODEL`: default `text-embedding-3-small`; it must match the model used by the schema trainer.
- `OPENAI_CHAT_MODEL`: SQL generation model; default `gpt-4.1-mini`.
- `SCHEMA_RETRIEVAL_TOP_K`: nearest schema documents; default `12`.
- `SCHEMA_RELATIONSHIP_MAX_HOPS`: maximum join-path length; default `4`.

If the index and business data live in the same Neon database, set `VECTOR_DATABASE_URL` and `DATABASE_URL` to the same URL. They remain separate settings so they can use separate read-only roles or separate databases later.

## Local development

Copy `.env.example` to `.env`, replace every placeholder with your own values, and keep `.env` private. Start RabbitMQ and run the Next.js app as described in the root README. From `python-worker`:

```powershell
py -m venv .venv
.venv\Scripts\activate
py -m pip install -e .
uvicorn app.main:app --env-file .env --host 127.0.0.1 --port 8000
```

The FastAPI lifespan starts the RabbitMQ consumer. `/health` confirms only that the HTTP process is up; check logs for `chat.worker.started` and `chat.queue.message_received` to confirm queue consumption.

## Query behavior

Natural-language questions are embedded with the trainer's embedding model. The worker finds the latest published schema version, retrieves the nearest schema documents, and adds stored relationship paths between retrieved tables. The SQL model receives that context and must return one `SELECT` or `WITH ... SELECT` statement.

Generated SQL is parsed, limited to retrieved tables, executed in a read-only transaction with a 10-second statement timeout, and limited to 500 rows. Directly pasted `SELECT` queries remain supported. A read-only database role is still required.

The worker returns the existing frontend contract. It returns a table by default, or a chart response when the model's chart choice and result columns validate. Numeric database values remain JSON numbers for charts.

## Message flow

1. Next.js publishes `{ userId, conversationId, messageId, text, createdAt }` to the durable request queue.
2. Python retrieves schema context, generates and validates SQL, executes it, and formats `{ type: "table" | "chart", ... }` JSON.
3. Python publishes `{ userId, conversationId, messageId, response }` to the fanout exchange; active Next.js Socket.IO instances deliver it to the matching user/conversation room.

RabbitMQ request delivery is at least once, so a request can be processed more than once. The temporary response queues are live-only and are removed when their Socket.IO instance stops consuming.
