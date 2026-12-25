# Schema Trainer

The trainer is a Python batch command. It reads a training-only Markdown guide and DDL schema file from `.env`, parses their schema and business knowledge, previews the prepared documents, embeds changed documents with OpenAI, and publishes a version plus relationship graph to Neon pgvector. It does not run a web server or inspect the live business schema. The training DDL contains table definitions and comments only; it does not contain the executable setup's sample rows or 20,000-row insert logic.

## Configure once

Copy `.env.example` to `.env` and set:

- `GUIDE_PATH` and `SCHEMA_PATH` to the training source files.
- `DATABASE_URL` to the Neon database connection string. Use your rotated password and keep `.env` private.
- `OPENAI_API_KEY` to your OpenAI API key. Keep it private.

Relative file paths resolve from this trainer directory. The sample values point to `training_sources/walmart_training_guide.md` and `training_sources/walmart_training_schema.sql`.

## Run

Use Python 3.10 or newer. From PowerShell in this directory:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python trainer.py --preview
python trainer.py
```

`--preview` only parses the files and prints table, document, and relationship counts. The second command embeds changed documents and publishes the index. Re-running with the same files and embedding model reuses existing vectors. Edit the source files and rerun the command when the schema or business rules change.

After publishing, run `python trainer.py --verify` to check that the current source version is marked published in Neon and that its stored document, embedding-model, and relationship counts match the parsed files. Verification is read-only and does not call OpenAI.

Run `python trainer.py --evaluate` to benchmark schema retrieval against the labeled questions in `BENCHMARK_PATH`. Publish the current source version first; evaluation fails if the current files do not match a published version. It embeds only the benchmark questions, searches the published documents, and reports required-table, required-column, and required-business-concept recall at the configured top K. It also checks whether labeled join paths exist in the stored relationship graph and whether their endpoint tables were retrieved. This evaluates retrieval coverage; it does not test SQL generation or execution.

The command creates the `ai` schema and its version, document, and relationship tables. It stores static schema/business knowledge only. The 20,000 generated orders are described in the guide as dataset context, but their rows and insert logic are not embedded.

## Scope

This is the trainer only. It produces the published knowledge index consumed later by the chatbot. Chat UI, SQL generation, SQL safety checks, and query execution are not part of this command.
