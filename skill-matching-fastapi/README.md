# Sikora matching service

This Python service owns Sikora's matching algorithm. Node sends it the current profile and candidate profiles, and it ranks them using:

1. Complementary skills: what one person teaches and the other wants to learn.
2. Lightweight TF-IDF similarity across profile bios and skills.

It intentionally does not connect to PostgreSQL itself and does not require pgvector, PyTorch, Sentence Transformers, or a model download.

## Run

From the repository root:

```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r skill-matching-fastapi/requirements.txt
uvicorn app.main:app --app-dir skill-matching-fastapi --reload
```

The service runs on `http://127.0.0.1:8000`. API documentation is available at `/docs`.

Node calls `POST /matches` with profile data loaded from PostgreSQL.

## Test

```sh
PYTHONPATH=skill-matching-fastapi python3 -m unittest discover -s skill-matching-fastapi/tests
```
