import { extractText as extractPdfText } from 'unpdf';
import * as db from '../db.ts';
import { embedTexts, extractPdfTextWithGemini } from '../llm.ts';
import type { DocumentChunk, ProjectDocument, ProjectRecord } from '../types.ts';

const TEXT_EXTENSIONS = ['.txt', '.md', '.csv', '.json', '.log'];
const MAX_CHARS = 1_000_000;
const MAX_CHUNKS_PER_DOC = 350;

export class DocumentError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'DocumentError';
    this.status = status;
  }
}

export async function extractDocumentText(filename: string, data: Buffer): Promise<string> {
  const lower = filename.toLowerCase();
  let text = '';

  if (lower.endsWith('.pdf')) {
    try {
      const pdfResult = await extractPdfText(new Uint8Array(data), { mergePages: true });
      const extracted = pdfResult.text as string | string[] | undefined;
      text = Array.isArray(extracted) ? extracted.join('\n\n') : String(extracted || '');
    } catch {
      text = '';
    }
    if (!text.trim()) {
      // Fallback to Gemini native PDF reading for scanned or complex PDFs
      try {
        text = await extractPdfTextWithGemini(data.toString('base64'));
      } catch {
        throw new DocumentError('Could not read text from this PDF. It may be corrupted or password-protected.');
      }
    }
  } else if (TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    text = data.toString('utf8');
  } else {
    throw new DocumentError('Unsupported file type. Upload PDF, TXT, MD, CSV, JSON, or LOG.');
  }

  const trimmed = text.trim();
  if (!trimmed) {
    throw new DocumentError('No readable text found in this file.');
  }
  return trimmed.slice(0, MAX_CHARS);
}

export function chunkText(text: string, size = 900, overlap = 150): string[] {
  const normalized = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const chunks: string[] = [];
  let i = 0;

  while (i < normalized.length && chunks.length < MAX_CHUNKS_PER_DOC) {
    let end = Math.min(normalized.length, i + size);
    if (end < normalized.length) {
      const paraCut = normalized.lastIndexOf('\n\n', end);
      const sentCut = normalized.lastIndexOf('. ', end);
      const cut = Math.max(paraCut, sentCut);
      if (cut > i + Math.floor(size / 2)) {
        end = cut + 1;
      }
    }
    const piece = normalized.slice(i, end).trim();
    if (piece) chunks.push(piece);
    if (end >= normalized.length) break;
    i = Math.max(end - overlap, i + 1);
  }

  return chunks;
}

export async function ingestDocument(
  project: ProjectRecord,
  filename: string,
  mimeType: string,
  data: Buffer
): Promise<ProjectDocument> {
  const text = await extractDocumentText(filename, data);
  const shouldIndex = project.ai_type === 'rag' || project.ai_type === 'agent' || !filename.toLowerCase().endsWith('.csv');

  let chunksWithEmbeddings: Array<{ text: string; embedding: number[] }> = [];
  if (shouldIndex) {
    const pieces = chunkText(text);
    if (pieces.length > 0) {
      const vectors = await embedTexts(pieces);
      chunksWithEmbeddings = pieces.map((piece, idx) => ({
        text: piece,
        embedding: vectors[idx] || [],
      }));
    }
  }

  return db.addDocumentWithChunks({
    projectId: project.id,
    filename,
    mimeType,
    sizeBytes: data.byteLength,
    text,
    chunks: chunksWithEmbeddings,
  });
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export async function retrieve(
  projectId: string,
  query: string,
  k = 4
): Promise<Array<DocumentChunk & { score: number }>> {
  const rows = await db.getChunks(projectId);
  if (rows.length === 0) return [];

  const [queryVec] = await embedTexts([query]);
  if (!queryVec) return [];

  const scored = rows.map((row) => ({
    ...row,
    score: cosineSimilarity(queryVec, row.embedding),
  }));

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}
