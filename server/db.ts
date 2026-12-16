import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { settings } from './config.ts';
import type {
  AISpec,
  DocumentChunk,
  EvalResponse,
  ProjectConfig,
  ProjectDocument,
  ProjectRecord,
  ProjectVersion,
} from './types.ts';

interface DBState {
  projects: ProjectRecord[];
  versions: ProjectVersion[];
  documents: ProjectDocument[];
  chunks: DocumentChunk[];
  evaluations: EvalResponse[];
}

const EMPTY_STATE: DBState = {
  projects: [],
  versions: [],
  documents: [],
  chunks: [],
  evaluations: [],
};

let cache: DBState | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function ensureLoaded(): Promise<DBState> {
  if (cache) return cache;
  await fs.mkdir(settings.dataDir, { recursive: true });
  try {
    const raw = await fs.readFile(settings.dbFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DBState>;
    cache = {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
      evaluations: Array.isArray(parsed.evaluations) ? parsed.evaluations : [],
    };
  } catch {
    cache = {
      projects: [],
      versions: [],
      documents: [],
      chunks: [],
      evaluations: [],
    };
    await persist(cache);
  }
  return cache;
}

function persist(state: DBState): Promise<void> {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(settings.dataDir, { recursive: true });
    const tmpFile = path.join(
      settings.dataDir,
      `.ai_builder_db.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    );
    await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    await fs.rename(tmpFile, settings.dbFile);
  });
  return writeQueue;
}

export async function createProject(params: {
  spec: AISpec;
  system_prompt: string;
  config: ProjectConfig;
}): Promise<{ project: ProjectRecord; version: ProjectVersion }> {
  const db = await ensureLoaded();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const shareToken = crypto.randomBytes(9).toString('base64url');

  const project: ProjectRecord = {
    id,
    name: params.spec.name,
    goal: params.spec.goal,
    ai_type: params.spec.ai_type,
    spec: params.spec,
    system_prompt: params.system_prompt,
    config: params.config,
    active_version: 1,
    share_token: shareToken,
    created_at: now,
    updated_at: now,
  };

  const version: ProjectVersion = {
    id: crypto.randomUUID(),
    project_id: id,
    version: 1,
    system_prompt: params.system_prompt,
    config: params.config,
    change_summary: 'Initial build',
    created_at: now,
  };

  db.projects.unshift(project);
  db.versions.push(version);
  await persist(db);
  return { project, version };
}

export async function listProjects(): Promise<ProjectRecord[]> {
  const db = await ensureLoaded();
  return [...db.projects].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function getProject(id: string): Promise<ProjectRecord | null> {
  const db = await ensureLoaded();
  return db.projects.find((p) => p.id === id) ?? null;
}

export async function getProjectByToken(token: string): Promise<ProjectRecord | null> {
  const db = await ensureLoaded();
  return db.projects.find((p) => p.share_token === token) ?? null;
}

export async function getVersions(projectId: string): Promise<ProjectVersion[]> {
  const db = await ensureLoaded();
  return db.versions
    .filter((v) => v.project_id === projectId)
    .sort((a, b) => b.version - a.version);
}

export async function addVersion(params: {
  projectId: string;
  system_prompt: string;
  config?: ProjectConfig;
  change_summary: string;
}): Promise<{ project: ProjectRecord; version: ProjectVersion } | null> {
  const db = await ensureLoaded();
  const project = db.projects.find((p) => p.id === params.projectId);
  if (!project) return null;

  const existingVersions = db.versions.filter((v) => v.project_id === params.projectId);
  const nextVersionNumber = existingVersions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
  const now = new Date().toISOString();
  const nextConfig = params.config ?? project.config;

  const version: ProjectVersion = {
    id: crypto.randomUUID(),
    project_id: params.projectId,
    version: nextVersionNumber,
    system_prompt: params.system_prompt,
    config: nextConfig,
    change_summary: params.change_summary,
    created_at: now,
  };

  project.system_prompt = params.system_prompt;
  project.config = nextConfig;
  project.active_version = nextVersionNumber;
  project.updated_at = now;

  db.versions.push(version);
  await persist(db);
  return { project, version };
}

export async function rollbackProject(
  projectId: string,
  targetVersion: number
): Promise<{ project: ProjectRecord; version: ProjectVersion } | null> {
  const db = await ensureLoaded();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return null;

  const target = db.versions.find(
    (v) => v.project_id === projectId && v.version === targetVersion
  );
  if (!target) return null;

  const existingVersions = db.versions.filter((v) => v.project_id === projectId);
  const nextVersionNumber = existingVersions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
  const now = new Date().toISOString();

  const restored: ProjectVersion = {
    id: crypto.randomUUID(),
    project_id: projectId,
    version: nextVersionNumber,
    system_prompt: target.system_prompt,
    config: target.config,
    change_summary: `Rolled back to v${targetVersion}`,
    created_at: now,
  };

  project.system_prompt = target.system_prompt;
  project.config = target.config;
  project.active_version = nextVersionNumber;
  project.updated_at = now;

  db.versions.push(restored);
  await persist(db);
  return { project, version: restored };
}

export async function deleteProject(projectId: string): Promise<boolean> {
  const db = await ensureLoaded();
  const before = db.projects.length;
  db.projects = db.projects.filter((p) => p.id !== projectId);
  if (db.projects.length === before) return false;

  db.versions = db.versions.filter((v) => v.project_id !== projectId);
  db.documents = db.documents.filter((d) => d.project_id !== projectId);
  db.chunks = db.chunks.filter((c) => c.project_id !== projectId);
  db.evaluations = db.evaluations.filter((e) => e.project_id !== projectId);
  await persist(db);
  return true;
}

export async function addDocumentWithChunks(params: {
  projectId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  text: string;
  chunks: Array<{ text: string; embedding: number[] }>;
}): Promise<ProjectDocument> {
  const db = await ensureLoaded();
  const docId = crypto.randomUUID();
  const now = new Date().toISOString();

  const doc: ProjectDocument = {
    id: docId,
    project_id: params.projectId,
    filename: params.filename,
    mime_type: params.mimeType,
    size_bytes: params.sizeBytes,
    char_count: params.text.length,
    chunk_count: params.chunks.length,
    text: params.text,
    created_at: now,
  };

  db.documents.push(doc);

  params.chunks.forEach((chunk, idx) => {
    db.chunks.push({
      id: crypto.randomUUID(),
      project_id: params.projectId,
      document_id: docId,
      filename: params.filename,
      chunk_index: idx,
      text: chunk.text,
      embedding: chunk.embedding,
    });
  });

  await persist(db);
  return doc;
}

export async function getDocuments(projectId: string): Promise<ProjectDocument[]> {
  const db = await ensureLoaded();
  return db.documents.filter((d) => d.project_id === projectId);
}

export async function deleteDocument(projectId: string, docId: string): Promise<boolean> {
  const db = await ensureLoaded();
  const before = db.documents.length;
  db.documents = db.documents.filter((d) => !(d.project_id === projectId && d.id === docId));
  if (db.documents.length === before) return false;
  db.chunks = db.chunks.filter((c) => !(c.project_id === projectId && c.document_id === docId));
  await persist(db);
  return true;
}

export async function getChunks(projectId: string): Promise<DocumentChunk[]> {
  const db = await ensureLoaded();
  return db.chunks.filter((c) => c.project_id === projectId);
}

export async function saveEvaluation(evalResult: EvalResponse): Promise<void> {
  const db = await ensureLoaded();
  db.evaluations.unshift(evalResult);
  // Keep latest 10 evaluations per project
  const forProject = db.evaluations.filter((e) => e.project_id === evalResult.project_id);
  if (forProject.length > 10) {
    const keepIds = new Set(forProject.slice(0, 10).map((e) => e.id));
    db.evaluations = db.evaluations.filter(
      (e) => e.project_id !== evalResult.project_id || keepIds.has(e.id)
    );
  }
  await persist(db);
}

export async function getEvaluations(projectId: string): Promise<EvalResponse[]> {
  const db = await ensureLoaded();
  return db.evaluations.filter((e) => e.project_id === projectId);
}

export async function getDbStats(): Promise<{
  projects: number;
  versions: number;
  documents: number;
  evaluations: number;
}> {
  const db = await ensureLoaded();
  return {
    projects: db.projects.length,
    versions: db.versions.length,
    documents: db.documents.length,
    evaluations: db.evaluations.length,
  };
}
