import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { settings } from './server/config.ts';
import * as db from './server/db.ts';
import {
  corsMiddleware,
  createRateLimiter,
  errorHandler,
  requestLogger,
  sanitizeFilename,
} from './server/middleware.ts';
import * as builder from './server/services/builder.ts';
import * as evaluator from './server/services/evaluator.ts';
import * as exporter from './server/services/exporter.ts';
import * as rag from './server/services/rag.ts';
import * as runner from './server/services/runner.ts';
import * as specService from './server/services/spec.ts';
import { TEMPLATES } from './server/services/templates.ts';
import type { AISpec, ChatTurn } from './server/types.ts';

const app = express();
app.set('trust proxy', 1);

app.use(corsMiddleware);
app.use(express.json({ limit: '2mb' }));
app.use(requestLogger);

const generalLimiter = createRateLimiter(settings.rateLimitMaxGeneralRequests, 'api');
const aiLimiter = createRateLimiter(settings.rateLimitMaxAiRequests, 'ai');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: settings.maxUploadBytes },
});

function getRequestBaseUrl(req: express.Request): string {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (host) return `${String(proto).split(',')[0]}://${String(host).split(',')[0]}`;
  return settings.publicBaseUrl;
}

function validateHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is { role: 'user' | 'model'; text: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        (item.role === 'user' || item.role === 'model') &&
        typeof item.text === 'string'
    )
    .slice(-20)
    .map((item) => ({ role: item.role, text: item.text.slice(0, settings.maxMessageChars) }));
}

// ---------------- Health & Metadata ----------------

app.get('/api/health', generalLimiter, async (_req, res, next) => {
  try {
    const stats = await db.getDbStats();
    const keyConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      service: 'AI Builder AI Backend',
      developer: 'Software Engineer Habtamu Getachew',
      model: settings.model,
      embeddingModel: settings.embeddingModel,
      geminiConfigured: keyConfigured,
      stats,
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/templates', generalLimiter, (_req, res) => {
  res.json({ templates: TEMPLATES });
});

app.get('/api/export/languages', generalLimiter, (_req, res) => {
  res.json({ languages: exporter.SUPPORTED_LANGUAGES });
});

// ---------------- Core Pipeline: Spec & Build ----------------

app.post('/api/spec', aiLimiter, async (req, res, next) => {
  try {
    const { instruction, language, answers } = req.body ?? {};
    if (typeof instruction !== 'string' || !instruction.trim()) {
      res.status(400).json({ error: 'Instruction is required.', code: 'INVALID_INPUT' });
      return;
    }
    if (instruction.length > settings.maxInstructionChars) {
      res.status(400).json({
        error: `Instruction must be ${settings.maxInstructionChars} characters or fewer.`,
        code: 'INVALID_INPUT',
      });
      return;
    }

    const cleanAnswers: Record<string, string> | undefined =
      answers && typeof answers === 'object' && !Array.isArray(answers)
        ? Object.fromEntries(
            Object.entries(answers)
              .slice(0, 5)
              .map(([k, v]) => [String(k).slice(0, 32), String(v).slice(0, 200)])
          )
        : undefined;

    const result = await specService.makeSpec({
      instruction: instruction.trim(),
      language: typeof language === 'string' ? language.slice(0, 10) : 'en',
      answers: cleanAnswers,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/build', aiLimiter, async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const spec = body.spec as AISpec | undefined;
    if (!spec || typeof spec !== 'object' || typeof spec.name !== 'string' || typeof spec.ai_type !== 'string') {
      res.status(400).json({ error: 'A valid AI spec object is required.', code: 'INVALID_INPUT' });
      return;
    }

    const built = await builder.build(spec);
    const { project, version } = await db.createProject({
      spec,
      system_prompt: built.system_prompt,
      config: built.config,
    });

    const baseUrl = getRequestBaseUrl(req);
    res.status(201).json({
      project,
      version,
      versions: [version],
      snippets: exporter.apiSnippets(project.share_token, baseUrl),
    });
  } catch (err) {
    next(err);
  }
});

// ---------------- Projects & Versioning ----------------

app.get('/api/projects', generalLimiter, async (_req, res, next) => {
  try {
    const projects = await db.listProjects();
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

app.get('/api/projects/:id', generalLimiter, async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const [versions, documents, evaluations, datasetSummary] = await Promise.all([
      db.getVersions(project.id),
      db.getDocuments(project.id),
      db.getEvaluations(project.id),
      runner.getDatasetSummary(project.id),
    ]);

    res.json({
      project,
      versions,
      documents: documents.map((d) => ({
        id: d.id,
        project_id: d.project_id,
        filename: d.filename,
        mime_type: d.mime_type,
        size_bytes: d.size_bytes,
        char_count: d.char_count,
        chunk_count: d.chunk_count,
        created_at: d.created_at,
      })),
      evaluations,
      datasetSummary: datasetSummary.files,
      snippets: exporter.apiSnippets(project.share_token, getRequestBaseUrl(req)),
    });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/projects/:id', generalLimiter, async (req, res, next) => {
  try {
    const deleted = await db.deleteProject(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.post('/api/projects/:id/refine', aiLimiter, async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    if (!instruction) {
      res.status(400).json({ error: 'Refinement instruction is required.', code: 'INVALID_INPUT' });
      return;
    }
    if (instruction.length > 2000) {
      res.status(400).json({ error: 'Refinement instruction must be 2000 characters or fewer.', code: 'INVALID_INPUT' });
      return;
    }

    const refined = await builder.refine(project, instruction);
    const updated = await db.addVersion({
      projectId: project.id,
      system_prompt: refined.system_prompt,
      change_summary: refined.change_summary,
    });
    if (!updated) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }

    const versions = await db.getVersions(project.id);
    res.json({
      project: updated.project,
      version: updated.version,
      versions,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/projects/:id/rollback', generalLimiter, async (req, res, next) => {
  try {
    const targetVersion = Number(req.body?.version);
    if (!Number.isInteger(targetVersion) || targetVersion < 1) {
      res.status(400).json({ error: 'A valid target version number is required.', code: 'INVALID_INPUT' });
      return;
    }
    const restored = await db.rollbackProject(req.params.id, targetVersion);
    if (!restored) {
      res.status(404).json({ error: 'Project or target version not found.', code: 'NOT_FOUND' });
      return;
    }
    const versions = await db.getVersions(req.params.id);
    res.json({
      project: restored.project,
      version: restored.version,
      versions,
    });
  } catch (err) {
    next(err);
  }
});

// ---------------- Documents (RAG & CSV Data Analyst) ----------------

app.post('/api/projects/:id/documents', aiLimiter, upload.single('file'), async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please select a file to upload.', code: 'INVALID_INPUT' });
      return;
    }

    const safeName = sanitizeFilename(req.file.originalname);
    const doc = await rag.ingestDocument(
      project,
      safeName,
      req.file.mimetype || 'application/octet-stream',
      req.file.buffer
    );
    const datasetSummary = await runner.getDatasetSummary(project.id);

    res.status(201).json({
      document: {
        id: doc.id,
        project_id: doc.project_id,
        filename: doc.filename,
        mime_type: doc.mime_type,
        size_bytes: doc.size_bytes,
        char_count: doc.char_count,
        chunk_count: doc.chunk_count,
        created_at: doc.created_at,
      },
      datasetSummary: datasetSummary.files,
    });
  } catch (err) {
    if (err instanceof rag.DocumentError) {
      res.status(err.status).json({ error: err.message, code: 'DOCUMENT_ERROR' });
      return;
    }
    next(err);
  }
});

app.delete('/api/projects/:id/documents/:docId', generalLimiter, async (req, res, next) => {
  try {
    const ok = await db.deleteDocument(req.params.id, req.params.docId);
    if (!ok) {
      res.status(404).json({ error: 'Document not found.', code: 'NOT_FOUND' });
      return;
    }
    const datasetSummary = await runner.getDatasetSummary(req.params.id);
    res.json({ ok: true, datasetSummary: datasetSummary.files });
  } catch (err) {
    next(err);
  }
});

// ---------------- Test Lab & Vision Classifier ----------------

app.post('/api/projects/:id/test', aiLimiter, async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message is required.', code: 'INVALID_INPUT' });
      return;
    }
    if (message.length > settings.maxMessageChars) {
      res.status(400).json({
        error: `Message must be ${settings.maxMessageChars} characters or fewer.`,
        code: 'INVALID_INPUT',
      });
      return;
    }

    const history = validateHistory(req.body?.history);
    const result = await runner.runAI(project, message, history);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Convenience alias matching the documentation API table (`POST /api/test`)
app.post('/api/test', aiLimiter, async (req, res, next) => {
  try {
    const projectId = typeof req.body?.project_id === 'string' ? req.body.project_id : '';
    const project = await db.getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message is required.', code: 'INVALID_INPUT' });
      return;
    }
    const history = validateHistory(req.body?.history);
    const result = await runner.runAI(project, message, history);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/projects/:id/test-image', aiLimiter, upload.single('image'), async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please select an image file.', code: 'INVALID_INPUT' });
      return;
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const mime = req.file.mimetype || 'image/jpeg';
    if (!allowedMimes.includes(mime)) {
      res.status(400).json({
        error: 'Unsupported image format. Upload JPEG, PNG, WebP, or GIF.',
        code: 'INVALID_IMAGE',
      });
      return;
    }

    const result = await runner.runImageClassifier(project, req.file.buffer.toString('base64'), mime);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ---------------- Evaluation (10 Auto-Generated Cases) ----------------

app.post('/api/projects/:id/evaluate', aiLimiter, async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const evalResult = await evaluator.evaluateProject(project);
    res.json(evalResult);
  } catch (err) {
    next(err);
  }
});

// ---------------- Export (ZIP, File Preview, Share Links) ----------------

app.get('/api/projects/:id/export/preview', generalLimiter, async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const lang = String(req.query.lang || 'python');
    const preview = exporter.generateProjectFiles(project, lang);
    res.json({
      ...preview,
      snippets: exporter.apiSnippets(project.share_token, getRequestBaseUrl(req)),
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unsupported language')) {
      res.status(400).json({ error: err.message, code: 'UNSUPPORTED_LANGUAGE' });
      return;
    }
    next(err);
  }
});

app.get('/api/projects/:id/export', generalLimiter, async (req, res, next) => {
  try {
    const project = await db.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const lang = String(req.query.lang || 'python');
    const { buffer, filename } = await exporter.exportZip(project, lang);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unsupported language')) {
      res.status(400).json({ error: err.message, code: 'UNSUPPORTED_LANGUAGE' });
      return;
    }
    next(err);
  }
});

app.post('/api/export', generalLimiter, async (req, res, next) => {
  try {
    const projectId = String(req.body?.project_id || '');
    const lang = String(req.body?.language || 'python');
    const project = await db.getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.', code: 'NOT_FOUND' });
      return;
    }
    const { buffer, filename } = await exporter.exportZip(project, lang);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unsupported language')) {
      res.status(400).json({ error: err.message, code: 'UNSUPPORTED_LANGUAGE' });
      return;
    }
    next(err);
  }
});

// ---------------- Public Share Link Endpoints ----------------

app.get('/api/public/:token', generalLimiter, async (req, res, next) => {
  try {
    const project = await db.getProjectByToken(req.params.token);
    if (!project) {
      res.status(404).json({ error: 'Shared AI not found.', code: 'NOT_FOUND' });
      return;
    }
    res.json({
      id: project.id,
      name: project.name,
      goal: project.goal,
      ai_type: project.ai_type,
      languages: project.spec.languages,
      labels: project.config.labels,
      safety_notes: project.spec.safety_notes,
      active_version: project.active_version,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/public/:token/chat', aiLimiter, async (req, res, next) => {
  try {
    const project = await db.getProjectByToken(req.params.token);
    if (!project) {
      res.status(404).json({ error: 'Shared AI not found.', code: 'NOT_FOUND' });
      return;
    }
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message is required.', code: 'INVALID_INPUT' });
      return;
    }
    const history = validateHistory(req.body?.history);
    const result = await runner.runAI(project, message, history);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
});

app.use(errorHandler);

// ---------------- Vite Dev / Static Production Setup ----------------

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(settings.port, '0.0.0.0', () => {
    console.log(`AI Builder AI server listening on http://0.0.0.0:${settings.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
