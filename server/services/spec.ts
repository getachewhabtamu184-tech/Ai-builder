import { Type } from '@google/genai';
import { generateJson, LLMError } from '../llm.ts';
import * as safety from '../safety.ts';
import type { AISpec, AIType, ClarifyQuestion, SpecRequest, SpecResponse } from '../types.ts';

const VALID_TYPES: AIType[] = [
  'chatbot',
  'agent',
  'rag',
  'text_classifier',
  'image_classifier',
  'data_analyst',
  'voice_assistant',
  'content_generator',
];

const PLANNER_SYSTEM = `You are the architect of "AI Builder AI". Turn the user's plain-language instruction into a structured AI specification.

ai_type MUST be one of: chatbot, agent, rag, text_classifier, image_classifier, data_analyst, voice_assistant, content_generator.
- chatbot: conversational assistant with persona, domain rules, and memory.
- agent: assistant that uses tools. Allowed tools: calculator, current_time, project_documents.
- rag: answers questions strictly from uploaded documents (PDF/TXT/MD).
- text_classifier: classifies text into 2-12 short labels listed in "labels".
- image_classifier: classifies or detects items in uploaded photos/images into 2-12 short labels listed in "labels".
- data_analyst: analyzes uploaded CSV/spreadsheet data, computes trends, and answers data questions.
- voice_assistant: spoken-style assistant with concise, natural replies without markdown clutter.
- content_generator: writing, translation, summaries, resume reviews, code helpers.

Status rules:
- "refused": ONLY if the requested AI is meant for malware, fraud, phishing, impersonation, deepfakes of real people, harassment, or other serious harm. Defensive/educational detectors ARE allowed. Put a polite explanation in refusal_reason.
- "needs_clarification": ONLY if the instruction is genuinely too vague to build well AND the user has NOT already answered clarifying questions. Ask at most 3 short questions, each with 2-4 concise options and id (q1, q2, q3).
- Otherwise "ready". If answers are provided, ALWAYS return "ready" (never ask more questions).

Keep keys and ai_type in English; write human-readable name/goal/questions in the user's language. Always include the user's UI language code in languages.`;

const SPEC_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    status: { type: Type.STRING, enum: ['ready', 'needs_clarification', 'refused'] },
    refusal_reason: { type: Type.STRING, nullable: true },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          question: { type: Type.STRING },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['id', 'question', 'options'],
      },
    },
    spec: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        name: { type: Type.STRING },
        goal: { type: Type.STRING },
        ai_type: { type: Type.STRING, enum: VALID_TYPES },
        inputs: { type: Type.ARRAY, items: { type: Type.STRING } },
        outputs: { type: Type.ARRAY, items: { type: Type.STRING } },
        data_needed: { type: Type.ARRAY, items: { type: Type.STRING } },
        languages: { type: Type.ARRAY, items: { type: Type.STRING } },
        labels: { type: Type.ARRAY, items: { type: Type.STRING } },
        tools: { type: Type.ARRAY, items: { type: Type.STRING } },
        safety_notes: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['name', 'goal', 'ai_type', 'inputs', 'outputs', 'languages'],
    },
  },
  required: ['status'],
};

interface RawPlannerOutput {
  status?: string;
  refusal_reason?: string | null;
  questions?: Array<{ id?: string; question?: string; options?: string[] }>;
  spec?: Partial<AISpec> | null;
}

export async function makeSpec(req: SpecRequest): Promise<SpecResponse> {
  const instruction = req.instruction.trim();
  const uiLang = (req.language || 'en').trim() || 'en';

  const safetyCheck = safety.checkInstruction(instruction);
  if (!safetyCheck.ok) {
    return {
      status: 'refused',
      refusal_reason: safetyCheck.reason || 'This request cannot be built safely.',
    };
  }

  let prompt = `UI language: ${uiLang}\nInstruction: ${instruction}\n`;
  if (req.answers && Object.keys(req.answers).length > 0) {
    prompt += `User answers to clarifying questions: ${JSON.stringify(req.answers)}\n`;
  }

  const obj = await generateJson<RawPlannerOutput>(PLANNER_SYSTEM, prompt, {
    responseSchema: SPEC_RESPONSE_SCHEMA,
  });

  if (obj.status === 'refused') {
    return {
      status: 'refused',
      refusal_reason: String(obj.refusal_reason || 'This request cannot be built safely.'),
    };
  }

  if (obj.status === 'needs_clarification' && (!req.answers || Object.keys(req.answers).length === 0)) {
    const questions: ClarifyQuestion[] = (obj.questions || [])
      .filter((q) => q && typeof q.question === 'string' && q.question.trim().length > 0)
      .slice(0, 3)
      .map((q, idx) => ({
        id: String(q.id || `q${idx + 1}`),
        question: String(q.question).slice(0, 220),
        options: Array.isArray(q.options)
          ? q.options.map((o) => String(o).slice(0, 80)).filter(Boolean).slice(0, 4)
          : [],
      }));
    if (questions.length > 0) {
      return { status: 'needs_clarification', questions };
    }
  }

  const rawSpec = obj.spec;
  if (!rawSpec || typeof rawSpec !== 'object' || !rawSpec.name || !rawSpec.ai_type) {
    throw new LLMError('Could not plan this request. Please describe your AI in a bit more detail.', 502);
  }

  const aiType: AIType = VALID_TYPES.includes(rawSpec.ai_type as AIType)
    ? (rawSpec.ai_type as AIType)
    : 'chatbot';

  const languages = Array.isArray(rawSpec.languages)
    ? [...new Set(rawSpec.languages.map((l) => String(l).trim()).filter(Boolean))]
    : ['en'];
  if (!languages.includes(uiLang)) {
    languages.push(uiLang);
  }

  const disclaimers = safety.disclaimersFor(`${instruction} ${rawSpec.goal || ''} ${rawSpec.name || ''}`);
  const safetyNotes = [...new Set([...(rawSpec.safety_notes || []).map(String), ...disclaimers])];

  let tools = Array.isArray(rawSpec.tools)
    ? rawSpec.tools.map(String).filter((t) => ['calculator', 'current_time', 'project_documents'].includes(t))
    : [];
  if (aiType === 'agent' && tools.length === 0) {
    tools = ['calculator', 'current_time'];
  }

  let labels = Array.isArray(rawSpec.labels) ? rawSpec.labels.map(String).filter(Boolean).slice(0, 12) : [];
  if ((aiType === 'text_classifier' || aiType === 'image_classifier') && labels.length < 2) {
    labels = ['positive', 'negative', 'neutral'];
  }

  const spec: AISpec = {
    name: String(rawSpec.name).trim().slice(0, 80),
    goal: String(rawSpec.goal || instruction).trim().slice(0, 400),
    ai_type: aiType,
    inputs: Array.isArray(rawSpec.inputs) && rawSpec.inputs.length > 0 ? rawSpec.inputs.map(String) : [aiType === 'image_classifier' ? 'image' : 'text'],
    outputs: Array.isArray(rawSpec.outputs) && rawSpec.outputs.length > 0 ? rawSpec.outputs.map(String) : ['text'],
    data_needed: Array.isArray(rawSpec.data_needed) ? rawSpec.data_needed.map(String) : [],
    languages,
    labels,
    tools,
    safety_notes: safetyNotes,
  };

  return { status: 'ready', spec };
}
