import path from 'node:path';

export const settings = {
  port: Number(process.env.PORT || 3000),
  model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2',
  dataDir: path.resolve(process.cwd(), 'data'),
  dbFile: path.resolve(process.cwd(), 'data', 'ai_builder_db.json'),
  publicBaseUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  maxUploadBytes: 12 * 1024 * 1024, // 12 MB
  maxInstructionChars: 4000,
  maxMessageChars: 8000,
  rateLimitWindowMs: 60_000,
  rateLimitMaxAiRequests: 45,
  rateLimitMaxGeneralRequests: 180,
};
