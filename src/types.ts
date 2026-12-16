export type AIType =
  | 'chatbot'
  | 'agent'
  | 'rag'
  | 'text_classifier'
  | 'image_classifier'
  | 'data_analyst'
  | 'voice_assistant'
  | 'content_generator';

export interface AISpec {
  name: string;
  goal: string;
  ai_type: AIType;
  inputs: string[];
  outputs: string[];
  data_needed: string[];
  languages: string[];
  labels: string[];
  tools: string[];
  safety_notes: string[];
}

export interface ClarifyQuestion {
  id: string;
  question: string;
  options: string[];
}

export interface SpecResponse {
  status: 'ready' | 'needs_clarification' | 'refused';
  refusal_reason?: string | null;
  questions?: ClarifyQuestion[];
  spec?: AISpec | null;
}

export interface ProjectConfig {
  model: string;
  labels: string[];
  tools: string[];
  top_k: number;
  voice_enabled?: boolean;
  tflite_ready?: boolean;
}

export interface ProjectVersion {
  id: string;
  project_id: string;
  version: number;
  system_prompt: string;
  config: ProjectConfig;
  change_summary: string;
  created_at: string;
}

export interface ProjectDocumentMeta {
  id: string;
  project_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  char_count: number;
  chunk_count: number;
  created_at: string;
}

export interface DatasetSummaryFile {
  filename: string;
  rowCount: number;
  columns: string[];
  numericColumns: Array<{ name: string; min: number; max: number; mean: number; sum: number }>;
}

export interface EvalCase {
  input: string;
  expected: string;
  output: string;
  passed: boolean;
  reason: string;
}

export interface EvalResponse {
  id: string;
  project_id: string;
  score: number;
  passed: number;
  total: number;
  cases: EvalCase[];
  suggestions: string[];
  created_at: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  goal: string;
  ai_type: AIType;
  spec: AISpec;
  system_prompt: string;
  config: ProjectConfig;
  active_version: number;
  share_token: string;
  created_at: string;
  updated_at: string;
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AgentStep {
  tool: string;
  input: string;
  result: string;
}

export interface ChartPayload {
  title: string;
  type: 'bar' | 'line';
  items: Array<{ label: string; value: number }>;
}

export interface RunResult {
  reply: string;
  data: {
    steps?: AgentStep[];
    chart?: ChartPayload;
    label?: string;
    confidence?: number;
    reason?: string;
    warning?: string;
  } | null;
  sources: string[];
}

export interface TemplateItem {
  id: string;
  title: string;
  title_am: string;
  category: 'assistants' | 'data_docs' | 'vision_classifiers';
  ai_type: AIType;
  description: string;
  description_am: string;
  instruction: string;
}

export interface ExportLanguageOption {
  id: string;
  label: string;
  runtime: string;
}

export interface ProjectBundle {
  project: ProjectRecord;
  versions: ProjectVersion[];
  documents: ProjectDocumentMeta[];
  evaluations: EvalResponse[];
  datasetSummary: DatasetSummaryFile[];
  snippets: Record<string, string>;
}

export type UILanguage = 'en' | 'am';
export type AppView = 'builder' | 'templates' | 'projects' | 'guide' | 'about' | 'settings' | 'shared';
