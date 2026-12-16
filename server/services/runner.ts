import { Type } from '@google/genai';
import * as db from '../db.ts';
import { generateJson, generateText, generateWithImage, parseJsonStrict } from '../llm.ts';
import type { AgentStep, ChartPayload, ChatTurn, ProjectRecord, RunResult } from '../types.ts';
import { effectivePrompt } from './builder.ts';
import { retrieve } from './rag.ts';

const MAX_HISTORY = 20;

function buildTurns(history: ChatTurn[], message: string): ChatTurn[] {
  return [...history.slice(-MAX_HISTORY), { role: 'user', text: message }];
}

// ---------- Safe recursive-descent math evaluator (no eval/Function) ----------
function safeEvaluateMath(expr: string): string {
  const clean = expr.replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/%.()^]+$/.test(clean)) {
    return 'error: unsupported expression';
  }
  let pos = 0;

  function parseExpression(): number {
    let val = parseTerm();
    while (pos < clean.length && (clean[pos] === '+' || clean[pos] === '-')) {
      const op = clean[pos++];
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (pos < clean.length && (clean[pos] === '*' || clean[pos] === '/' || clean[pos] === '%')) {
      const op = clean[pos++];
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) throw new Error('division by zero');
      val = op === '*' ? val * right : op === '/' ? val / right : val % right;
    }
    return val;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (pos < clean.length && clean[pos] === '^') {
      pos++;
      const exp = parsePower();
      if (Math.abs(exp) > 1000) throw new Error('exponent too large');
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (clean[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (clean[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (clean[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (clean[pos] !== ')') throw new Error('missing closing parenthesis');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < clean.length && /[0-9.]/.test(clean[pos])) pos++;
    if (start === pos) throw new Error('unexpected token');
    const num = Number(clean.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('invalid number');
    return num;
  }

  try {
    const result = parseExpression();
    if (pos !== clean.length) return 'error: unexpected trailing characters';
    if (!Number.isFinite(result)) return 'error: result is not finite';
    return Number.isInteger(result) ? String(result) : String(Number(result.toFixed(10)));
  } catch (err) {
    return `error: ${err instanceof Error ? err.message : 'invalid math expression'}`;
  }
}

function currentTimeTool(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

async function projectDocumentsTool(project: ProjectRecord, query: string): Promise<string> {
  const hits = await retrieve(project.id, query, project.config.top_k || 4);
  if (hits.length === 0) {
    return 'No documents have been uploaded to this project yet.';
  }
  return hits.map((h) => `[${h.filename}] ${h.text}`).join('\n\n');
}

const AGENT_PROTOCOL = `

You have access to tools. Available tools: {tools}.
- calculator: input is a math expression such as "(12.5 * 4) / 3".
- current_time: input is ignored.
- project_documents: input is a search query over uploaded project documents.
To invoke a tool, reply ONLY with JSON: {"tool": "<name>", "input": "<string>"}
When you have the final answer for the user, reply ONLY with JSON: {"final": "<answer>"}`;

async function runAgent(project: ProjectRecord, message: string, history: ChatTurn[]): Promise<RunResult> {
  const allowedTools = (project.config.tools?.length ? project.config.tools : ['calculator', 'current_time']).filter(
    (t) => ['calculator', 'current_time', 'project_documents'].includes(t)
  );
  const system = effectivePrompt(project) + AGENT_PROTOCOL.replace('{tools}', allowedTools.join(', ') || 'none');
  const turns = buildTurns(history, message);
  const steps: AgentStep[] = [];
  const usedSources = new Set<string>();

  for (let i = 0; i < 5; i++) {
    const obj = await generateJson<{ tool?: string; input?: string; final?: string }>(system, turns, {
      fast: true,
    });
    if (typeof obj.final === 'string') {
      return {
        reply: obj.final,
        data: { steps },
        sources: [...usedSources],
      };
    }

    const toolName = String(obj.tool || '');
    const toolInput = String(obj.input || '');
    let result = '';
    if (!allowedTools.includes(toolName)) {
      result = `error: tool '${toolName}' is not enabled`;
    } else if (toolName === 'calculator') {
      result = safeEvaluateMath(toolInput);
    } else if (toolName === 'current_time') {
      result = currentTimeTool();
    } else {
      result = await projectDocumentsTool(project, toolInput);
      const hits = await retrieve(project.id, toolInput, project.config.top_k || 4);
      hits.forEach((h) => usedSources.add(h.filename));
    }

    steps.push({ tool: toolName, input: toolInput, result: result.slice(0, 500) });
    turns.push(
      { role: 'model', text: JSON.stringify(obj) },
      { role: 'user', text: `Tool result: ${result}` }
    );
  }

  return {
    reply: 'I reached the maximum number of tool steps. Please try breaking your request into smaller parts.',
    data: { steps },
    sources: [...usedSources],
  };
}

async function runRag(project: ProjectRecord, message: string, history: ChatTurn[]): Promise<RunResult> {
  const hits = await retrieve(project.id, message, project.config.top_k || 4);
  if (hits.length === 0) {
    return {
      reply: 'No documents have been uploaded yet. Upload a PDF, TXT, or MD file in the workspace panel first, then ask your question.',
      data: null,
      sources: [],
    };
  }
  const context = hits.map((h) => `[${h.filename}]\n${h.text}`).join('\n\n');
  const system = `${effectivePrompt(project)}\n\nAnswer ONLY from the CONTEXT below. If the answer is not in the context, state clearly that you could not find it in the uploaded documents. Mention the file names you used.\n\nCONTEXT:\n${context}`;
  const reply = await generateText(system, buildTurns(history, message), { fast: true });
  return {
    reply,
    data: null,
    sources: [...new Set(hits.map((h) => h.filename))],
  };
}

// ---------- CSV parsing & analytics ----------
function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (current.trim().length > 0) lines.push(current);
      current = '';
      if (ch === '\r' && csvText[i + 1] === '\n') i++;
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) lines.push(current);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (ch === ',' && !quoted) {
        cells.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    cells.push(cell.trim());
    return cells;
  };

  const headers = splitLine(lines[0]).map((h, i) => h || `column_${i + 1}`);
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? '';
    });
    rows.push(row);
  }
  return rows;
}

export async function getDatasetSummary(projectId: string): Promise<{
  summaryText: string;
  files: Array<{
    filename: string;
    rowCount: number;
    columns: string[];
    numericColumns: Array<{ name: string; min: number; max: number; mean: number; sum: number }>;
  }>;
}> {
  const docs = await db.getDocuments(projectId);
  const parts: string[] = [];
  const files: Array<{
    filename: string;
    rowCount: number;
    columns: string[];
    numericColumns: Array<{ name: string; min: number; max: number; mean: number; sum: number }>;
  }> = [];

  for (const doc of docs) {
    if (!doc.filename.toLowerCase().endsWith('.csv')) continue;
    const rows = parseCsvRows(doc.text);
    if (rows.length === 0) continue;
    const cols = Object.keys(rows[0]);
    const numericCols: Array<{ name: string; min: number; max: number; mean: number; sum: number }> = [];
    const lines = [`FILE ${doc.filename}: ${rows.length} rows, columns: ${cols.join(', ')}`];

    for (const col of cols) {
      const nums: number[] = [];
      for (const r of rows) {
        const cleaned = (r[col] || '').replace(/[$,%\s]/g, '');
        if (cleaned !== '' && !Number.isNaN(Number(cleaned))) {
          nums.push(Number(cleaned));
        }
      }
      if (nums.length >= Math.max(2, Math.floor(rows.length / 2))) {
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        const sum = nums.reduce((a, b) => a + b, 0);
        const mean = sum / nums.length;
        numericCols.push({ name: col, min, max, mean, sum });
        lines.push(`  ${col}: numeric, min=${min.toFixed(2)}, max=${max.toFixed(2)}, mean=${mean.toFixed(2)}, sum=${sum.toFixed(2)}`);
      } else {
        const counts = new Map<string, number>();
        for (const r of rows) {
          const val = (r[col] || '').trim();
          if (val) counts.set(val, (counts.get(val) || 0) + 1);
        }
        const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
        if (top.length > 0) {
          lines.push(`  ${col}: categorical, top values: ${top.map(([k, v]) => `${k} (${v})`).join(', ')}`);
        }
      }
    }

    lines.push('First 25 rows:');
    lines.push(cols.join(','));
    rows.slice(0, 25).forEach((r) => {
      lines.push(cols.map((c) => JSON.stringify(r[c] ?? '')).join(','));
    });

    parts.push(lines.join('\n'));
    files.push({ filename: doc.filename, rowCount: rows.length, columns: cols, numericColumns: numericCols });
  }

  return {
    summaryText: parts.join('\n\n').slice(0, 14000),
    files,
  };
}

async function runDataAnalyst(project: ProjectRecord, message: string, history: ChatTurn[]): Promise<RunResult> {
  const { summaryText, files } = await getDatasetSummary(project.id);
  if (!summaryText) {
    return {
      reply: 'No CSV file has been uploaded yet. Upload a CSV spreadsheet in the workspace panel first, then ask your question.',
      data: null,
      sources: [],
    };
  }

  const system = `${effectivePrompt(project)}

You analyze the CSV dataset described below. Use the computed statistics for totals, averages, mins, and maxes, and clearly note if a breakdown depends on rows beyond the first 25 visible rows. Never invent numbers.
Also return an optional "chart" object if a bar or line chart helps answer the question (max 10 data points).

DATASET:
${summaryText}`;

  const out = await generateJson<{
    reply?: string;
    chart?: ChartPayload | null;
  }>(system, buildTurns(history, message), {
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        reply: { type: Type.STRING },
        chart: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            title: { type: Type.STRING },
            type: { type: Type.STRING, enum: ['bar', 'line'] },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.NUMBER },
                },
                required: ['label', 'value'],
              },
            },
          },
          required: ['title', 'type', 'items'],
        },
      },
      required: ['reply'],
    },
    fast: true,
  });

  const validChart =
    out.chart && Array.isArray(out.chart.items) && out.chart.items.length > 0 ? out.chart : undefined;

  return {
    reply: out.reply || 'Analysis complete.',
    data: validChart ? { chart: validChart } : null,
    sources: files.map((f) => f.filename),
  };
}

async function runTextClassifier(project: ProjectRecord, message: string): Promise<RunResult> {
  const labels = project.config.labels?.length ? project.config.labels : project.spec.labels || [];
  const obj = await generateJson<{
    label?: string;
    confidence?: number;
    reason?: string;
    warning?: string;
  }>(effectivePrompt(project), message, {
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        label: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        reason: { type: Type.STRING },
      },
      required: ['label', 'confidence', 'reason'],
    },
    fast: true,
  });

  if (labels.length > 0 && obj.label && !labels.includes(obj.label)) {
    obj.warning = 'The model returned a label outside the configured allowed list.';
  }

  return {
    reply: `${obj.label ?? 'unknown'} (${Math.round((obj.confidence ?? 0) * 100)}% confidence) — ${obj.reason ?? ''}`,
    data: {
      label: obj.label,
      confidence: obj.confidence,
      reason: obj.reason,
      warning: obj.warning,
    },
    sources: [],
  };
}

export async function runAI(
  project: ProjectRecord,
  message: string,
  history: ChatTurn[] = []
): Promise<RunResult> {
  switch (project.ai_type) {
    case 'agent':
      return runAgent(project, message, history);
    case 'rag':
      return runRag(project, message, history);
    case 'data_analyst':
      return runDataAnalyst(project, message, history);
    case 'text_classifier':
      return runTextClassifier(project, message);
    case 'image_classifier':
      return {
        reply: 'This AI classifies images. Upload a photo in the Image Tester panel below to classify it.',
        data: null,
        sources: [],
      };
    default: {
      const reply = await generateText(effectivePrompt(project), buildTurns(history, message), {
        fast: true,
      });
      return { reply, data: null, sources: [] };
    }
  }
}

export async function runImageClassifier(
  project: ProjectRecord,
  imageBase64: string,
  mimeType: string
): Promise<RunResult> {
  const labels = project.config.labels?.length ? project.config.labels : project.spec.labels || [];
  const raw = await generateWithImage(
    effectivePrompt(project),
    'Classify this image according to your instructions and allowed labels.',
    imageBase64,
    mimeType
  );

  let parsed: { label?: string; confidence?: number; reason?: string; warning?: string };
  try {
    parsed = parseJsonStrict(raw);
  } catch {
    parsed = { label: 'unknown', confidence: 0, reason: raw.slice(0, 200) };
  }

  if (labels.length > 0 && parsed.label && !labels.includes(parsed.label)) {
    parsed.warning = 'The model returned a label outside the configured allowed list.';
  }

  return {
    reply: `${parsed.label ?? 'unknown'} (${Math.round((parsed.confidence ?? 0) * 100)}% confidence) — ${parsed.reason ?? ''}`,
    data: {
      label: parsed.label,
      confidence: parsed.confidence,
      reason: parsed.reason,
      warning: parsed.warning,
    },
    sources: [],
  };
}
