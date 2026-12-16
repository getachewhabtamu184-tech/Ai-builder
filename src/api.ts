import type {
  AISpec,
  ChatTurn,
  DatasetSummaryFile,
  EvalResponse,
  ExportLanguageOption,
  ProjectBundle,
  ProjectDocumentMeta,
  ProjectRecord,
  ProjectVersion,
  RunResult,
  SpecResponse,
  TemplateItem,
} from './types';

const CACHE_KEY = 'ai_builder_ai_cached_projects_v1';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError('Network error. Check your connection and try again.', 0, 'NETWORK_ERROR');
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON error body
  }

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : 'HTTP_ERROR'
    );
  }

  return data as T;
}

export function saveProjectsToCache(projects: ProjectRecord[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadProjectsFromCache(): ProjectRecord[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProjectRecord[]) : [];
  } catch {
    return [];
  }
}

export function clearProjectsCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore
  }
}

export const api = {
  health: () =>
    requestJson<{
      ok: boolean;
      service: string;
      developer: string;
      model: string;
      embeddingModel: string;
      geminiConfigured: boolean;
      stats: { projects: number; versions: number; documents: number; evaluations: number };
    }>('/api/health'),

  getTemplates: () => requestJson<{ templates: TemplateItem[] }>('/api/templates'),

  getExportLanguages: () => requestJson<{ languages: ExportLanguageOption[] }>('/api/export/languages'),

  createSpec: (payload: { instruction: string; language: string; answers?: Record<string, string> }) =>
    requestJson<SpecResponse>('/api/spec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  buildProject: (spec: AISpec) =>
    requestJson<{
      project: ProjectRecord;
      version: ProjectVersion;
      versions: ProjectVersion[];
      snippets: Record<string, string>;
    }>('/api/build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spec }),
    }),

  listProjects: async (): Promise<ProjectRecord[]> => {
    const res = await requestJson<{ projects: ProjectRecord[] }>('/api/projects');
    saveProjectsToCache(res.projects);
    return res.projects;
  },

  getProject: (id: string) => requestJson<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}`),

  deleteProject: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  refineProject: (id: string, instruction: string) =>
    requestJson<{ project: ProjectRecord; version: ProjectVersion; versions: ProjectVersion[] }>(
      `/api/projects/${encodeURIComponent(id)}/refine`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction }),
      }
    ),

  rollbackProject: (id: string, version: number) =>
    requestJson<{ project: ProjectRecord; version: ProjectVersion; versions: ProjectVersion[] }>(
      `/api/projects/${encodeURIComponent(id)}/rollback`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      }
    ),

  uploadDocument: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return requestJson<{ document: ProjectDocumentMeta; datasetSummary: DatasetSummaryFile[] }>(
      `/api/projects/${encodeURIComponent(id)}/documents`,
      { method: 'POST', body: form }
    );
  },

  deleteDocument: (projectId: string, docId: string) =>
    requestJson<{ ok: boolean; datasetSummary: DatasetSummaryFile[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(docId)}`,
      { method: 'DELETE' }
    ),

  testAI: (id: string, message: string, history: ChatTurn[]) =>
    requestJson<RunResult>(`/api/projects/${encodeURIComponent(id)}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
    }),

  testImage: (id: string, file: File) => {
    const form = new FormData();
    form.append('image', file);
    return requestJson<RunResult>(`/api/projects/${encodeURIComponent(id)}/test-image`, {
      method: 'POST',
      body: form,
    });
  },

  evaluateProject: (id: string) =>
    requestJson<EvalResponse>(`/api/projects/${encodeURIComponent(id)}/evaluate`, {
      method: 'POST',
    }),

  previewExport: (id: string, lang: string) =>
    requestJson<{
      rootFolder: string;
      filename: string;
      files: Record<string, string>;
      snippets: Record<string, string>;
    }>(`/api/projects/${encodeURIComponent(id)}/export/preview?lang=${encodeURIComponent(lang)}`),

  getExportZipUrl: (id: string, lang: string) =>
    `/api/projects/${encodeURIComponent(id)}/export?lang=${encodeURIComponent(lang)}`,

  getPublicAI: (token: string) =>
    requestJson<{
      id: string;
      name: string;
      goal: string;
      ai_type: string;
      languages: string[];
      labels: string[];
      safety_notes: string[];
      active_version: number;
    }>(`/api/public/${encodeURIComponent(token)}`),

  chatPublicAI: (token: string, message: string, history: ChatTurn[]) =>
    requestJson<RunResult>(`/api/public/${encodeURIComponent(token)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
    }),
};
