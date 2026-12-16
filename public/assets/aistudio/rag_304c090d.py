"""Document ingestion (text extraction, chunking, embeddings) and retrieval."""
from __future__ import annotations

import io
import re

import numpy as np

from .. import db, llm

TEXT_EXTENSIONS = (".txt", ".md", ".csv", ".json", ".log")
MAX_CHARS = 1_000_000
MAX_CHUNKS_PER_DOC = 400


class DocumentError(Exception):
    pass


def extract_text(filename: str, data: bytes) -> str:
    name = filename.lower()
    if name.endswith(".pdf"):
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(data))
            text = "\n\n".join((page.extract_text() or "") for page in reader.pages)
        except Exception as e:
            raise DocumentError("Could not read this PDF. It may be corrupted or password-protected.") from e
    elif name.endswith(TEXT_EXTENSIONS):
        text = data.decode("utf-8", errors="replace")
    else:
        raise DocumentError("Unsupported file type. Upload PDF, TXT, MD, CSV or JSON.")
    text = text.strip()
    if not text:
        raise DocumentError("No text found in this file. Scanned PDFs (images of text) are not supported.")
    return text[:MAX_CHARS]


def chunk_text(text: str, size: int = 900, overlap: int = 150) -> list[str]:
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    chunks: list[str] = []
    i = 0
    while i < len(text):
        end = min(len(text), i + size)
        if end < len(text):
            cut = max(text.rfind("\n\n", i, end), text.rfind(". ", i, end))
            if cut > i + size // 2:
                end = cut + 1
        piece = text[i:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(text):
            break
        i = max(end - overlap, i + 1)
    return chunks[:MAX_CHUNKS_PER_DOC]


def ingest(project_id: str, filename: str, text: str, *, build_index: bool) -> int:
    """Stores the document. Builds the embedding index when the AI type needs retrieval. Returns chunk count."""
    doc_id = db.add_document(project_id, filename, text)
    if not build_index:
        return 0
    chunks = chunk_text(text)
    if chunks:
        db.add_chunks(project_id, doc_id, chunks, llm.embed(chunks))
    return len(chunks)


def retrieve(project_id: str, query: str, k: int = 4) -> list[dict]:
    rows = db.get_chunks(project_id)
    if not rows:
        return []
    qv = np.array(llm.embed([query])[0], dtype=np.float32)
    mat = np.array([r["embedding"] for r in rows], dtype=np.float32)
    qn = np.linalg.norm(qv) or 1.0
    norms = np.linalg.norm(mat, axis=1)
    norms[norms == 0] = 1.0
    scores = (mat @ qv) / (norms * qn)
    top = np.argsort(-scores)[:k]
    return [{**rows[i], "score": float(scores[i])} for i in top]
