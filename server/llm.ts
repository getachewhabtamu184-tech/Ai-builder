import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { ChatTurn } from './types.ts';
import { settings } from './config.ts';

export class LLMError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = 'LLM_ERROR') {
    super(message);
    this.name = 'LLMError';
    this.status = status;
    this.code = code;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new LLMError(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      503,
      'API_KEY_MISSING'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyUpstreamError(err: unknown): LLMError {
  if (err instanceof LLMError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  const statusCode = statusMatch ? Number(statusMatch[1]) : 502;

  if (statusCode === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg)) {
    return new LLMError(
      'The AI service is temporarily busy (rate limit reached). Please wait a moment and try again.',
      429,
      'RATE_LIMITED'
    );
  }
  if (statusCode === 401 || statusCode === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return new LLMError(
      'The server Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
      403,
      'API_KEY_INVALID'
    );
  }
  if (statusCode === 404 || /NOT_FOUND/i.test(msg)) {
    return new LLMError(
      `The configured model (${settings.model}) is unavailable. Check model configuration.`,
      404,
      'MODEL_NOT_FOUND'
    );
  }
  return new LLMError(
    `AI service request failed: ${msg.slice(0, 200)}`,
    statusCode >= 400 && statusCode < 600 ? statusCode : 502,
    'UPSTREAM_ERROR'
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const mapped = classifyUpstreamError(err);
      const retryable = mapped.status === 429 || mapped.status === 503 || mapped.status === 504;
      if (!retryable || attempt === maxAttempts) {
        throw mapped;
      }
      const delayMs = 600 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw classifyUpstreamError(lastError);
}

export function parseJsonStrict<T = Record<string, unknown>>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('Response did not contain valid JSON');
  }
}

export async function generateText(
  systemInstruction: string,
  turns: ChatTurn[],
  options?: { fast?: boolean }
): Promise<string> {
  const ai = getClient();
  const contents = turns.map((t) => ({
    role: t.role,
    parts: [{ text: t.text }],
  }));

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: settings.model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: options?.fast ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
        },
      },
    });
    const text = (response.text ?? '').trim();
    if (!text) {
      throw new LLMError('The AI returned an empty response. Please try again.', 502, 'EMPTY_RESPONSE');
    }
    return text;
  });
}

export async function generateJson<T = Record<string, unknown>>(
  systemInstruction: string,
  prompt: string | ChatTurn[],
  options?: { responseSchema?: unknown; fast?: boolean }
): Promise<T> {
  const ai = getClient();
  const contents =
    typeof prompt === 'string'
      ? prompt
      : prompt.map((t) => ({ role: t.role, parts: [{ text: t.text }] }));

  return withRetry(async () => {
    const config: Record<string, unknown> = {
      systemInstruction,
      responseMimeType: 'application/json',
      thinkingConfig: {
        thinkingLevel: options?.fast ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
      },
    };
    if (options?.responseSchema) {
      config.responseSchema = options.responseSchema;
    }
    const response = await ai.models.generateContent({
      model: settings.model,
      contents,
      config,
    });
    const raw = (response.text ?? '').trim();
    if (!raw) {
      throw new LLMError('The AI returned an empty structured response.', 502, 'EMPTY_RESPONSE');
    }
    try {
      return parseJsonStrict<T>(raw);
    } catch {
      throw new LLMError('The AI returned malformed JSON output. Please retry.', 502, 'MALFORMED_JSON');
    }
  });
}

export async function generateWithImage(
  systemInstruction: string,
  promptText: string,
  imageBase64: string,
  mimeType: string
): Promise<string> {
  const ai = getClient();
  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: settings.model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const text = (response.text ?? '').trim();
    if (!text) {
      throw new LLMError('Vision analysis returned an empty response.', 502, 'EMPTY_RESPONSE');
    }
    return text;
  });
}

export async function extractPdfTextWithGemini(pdfBase64: string): Promise<string> {
  const ai = getClient();
  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: settings.model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: pdfBase64,
            },
          },
          {
            text: 'Extract all readable text from this PDF document verbatim, preserving headings and paragraphs. Output only the extracted text.',
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    return (response.text ?? '').trim();
  });
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getClient();
  const vectors: number[][] = [];
  const batchSize = 16;

  for (let i = 0; i < texts.length; i += batchSize) {
    const slice = texts.slice(i, i + batchSize);
    const batchVectors = await withRetry(async () => {
      const result = await ai.models.embedContent({
        model: settings.embeddingModel,
        contents: slice,
      });
      const embeddings = result.embeddings ?? [];
      if (embeddings.length !== slice.length) {
        throw new LLMError('Embedding count mismatch from AI service.', 502, 'EMBEDDING_ERROR');
      }
      return embeddings.map((e) => e.values ?? []);
    });
    vectors.push(...batchVectors);
  }
  return vectors;
}
