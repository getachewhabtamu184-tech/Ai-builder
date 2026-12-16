import { Type } from '@google/genai';
import { settings } from '../config.ts';
import { generateJson } from '../llm.ts';
import * as safety from '../safety.ts';
import type { AISpec, ProjectConfig, ProjectRecord } from '../types.ts';

const WRITER_SYSTEM = `You write production-quality system prompts for AI assistants.
Given an AI specification, write the complete system prompt the finished AI will run with.
Be concrete: define the role, tone, capabilities, boundaries (what it should and should not do), how to handle missing or uncertain information, and expected answer length/format.
Write in second person ("You are ..."). Do not include JSON blocks or markdown headings.`;

const REFINE_SYSTEM = `You refine AI assistant system prompts.
Given the current system prompt and a user change request, return the updated system prompt (keeping everything that still applies) and a concise one-line summary of what changed.`;

const TYPE_HINTS: Record<string, string> = {
  chatbot: 'a helpful conversational assistant',
  agent: 'an assistant that uses tools (calculator, current time, project documents) whenever accurate computation or lookup helps',
  rag: 'a document-grounded assistant that answers strictly from uploaded documents',
  text_classifier: 'a precise text classifier',
  image_classifier: 'a precise visual image classifier',
  data_analyst: 'a rigorous data analyst answering questions from uploaded CSV datasets',
  voice_assistant: 'a voice-first assistant whose replies are concise, natural to read aloud, and free of markdown lists',
  content_generator: 'a skilled writing, translation, and content creation assistant',
};

const LANG_NAMES: Record<string, string> = {
  en: 'English',
  am: 'Amharic',
  fr: 'French',
  ar: 'Arabic',
  sw: 'Swahili',
  om: 'Afaan Oromo',
};

function fallbackPrompt(spec: AISpec): string {
  const hint = TYPE_HINTS[spec.ai_type] || 'a helpful AI assistant';
  return `You are ${spec.name}, ${hint}. Your goal is: ${spec.goal}. Be accurate, clear, and helpful. If you do not know something or lack required context, state that honestly instead of guessing.`;
}

function languageRule(spec: AISpec): string {
  const langs = spec.languages.map((code) => LANG_NAMES[code] || code);
  return `Reply in the language the user writes in. Supported languages: ${langs.join(', ')}.`;
}

export function finalizePrompt(spec: AISpec, persona: string): string {
  const disclaimers = safety.disclaimersFor(`${spec.goal} ${spec.name}`);
  const notes = [...new Set([...spec.safety_notes, ...disclaimers])];
  return [persona.trim(), languageRule(spec), ...notes].filter(Boolean).join('\n\n');
}

export async function build(spec: AISpec): Promise<{ system_prompt: string; config: ProjectConfig }> {
  const out = await generateJson<{ system_prompt?: string }>(
    WRITER_SYSTEM,
    `AI specification:\n${JSON.stringify(spec, null, 2)}`,
    {
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          system_prompt: { type: Type.STRING },
        },
        required: ['system_prompt'],
      },
    }
  );

  const persona = (out.system_prompt || '').trim() || fallbackPrompt(spec);
  const config: ProjectConfig = {
    model: settings.model,
    labels: spec.labels,
    tools: spec.tools,
    top_k: 4,
    voice_enabled: spec.ai_type === 'voice_assistant',
    tflite_ready: spec.ai_type === 'image_classifier',
  };

  return {
    system_prompt: finalizePrompt(spec, persona),
    config,
  };
}

export async function refine(
  project: ProjectRecord,
  instruction: string
): Promise<{ system_prompt: string; change_summary: string }> {
  const prompt = `CURRENT SYSTEM PROMPT:\n${project.system_prompt}\n\nCHANGE REQUEST:\n${instruction}`;
  const out = await generateJson<{ system_prompt?: string; change_summary?: string }>(
    REFINE_SYSTEM,
    prompt,
    {
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          system_prompt: { type: Type.STRING },
          change_summary: { type: Type.STRING },
        },
        required: ['system_prompt', 'change_summary'],
      },
    }
  );

  return {
    system_prompt: (out.system_prompt || '').trim() || project.system_prompt,
    change_summary: (out.change_summary || instruction).trim().slice(0, 140),
  };
}

export function effectivePrompt(project: ProjectRecord): string {
  let prompt = project.system_prompt;
  if (project.ai_type === 'text_classifier' || project.ai_type === 'image_classifier') {
    const labels = project.config.labels?.length ? project.config.labels : project.spec.labels || [];
    prompt += `\n\nYou are a classifier. Allowed labels: ${JSON.stringify(labels)}. Reply with ONLY JSON: {"label": "<one allowed label>", "confidence": <number 0 to 1>, "reason": "<short reason>"}.`;
  }
  return prompt;
}
