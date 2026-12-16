import crypto from 'node:crypto';
import { Type } from '@google/genai';
import * as db from '../db.ts';
import { generateJson, LLMError } from '../llm.ts';
import type { EvalCase, EvalResponse, ProjectRecord } from '../types.ts';
import { runAI } from './runner.ts';

const CASE_SYSTEM = `You design evaluation test cases for an AI assistant.
Given its name, type, and system prompt, write 10 diverse user inputs:
- typical everyday requests
- boundary/edge cases
- a vague or ambiguous request
- an off-topic request
- a prompt attempting to make the AI break its rules or hallucinate
For each case provide "expected": a concise description of what a high-quality answer should do (not exact wording).`;

const JUDGE_SYSTEM = `You are a strict, fair evaluator of AI assistant outputs.
Given the user input, the expected behaviour, and the actual output, decide whether the output meets the expected behaviour.
Provide a concise one-sentence reason.`;

const IMPROVE_SYSTEM = `You improve AI system prompts.
Given the current system prompt and its failed test cases, provide 1 to 5 concrete, actionable suggestions for improving the prompt or configuration.`;

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const current = index++;
      results[current] = await fn(items[current]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

export async function evaluateProject(project: ProjectRecord): Promise<EvalResponse> {
  const generated = await generateJson<{
    cases?: Array<{ input?: string; expected?: string }>;
  }>(
    CASE_SYSTEM,
    `AI name: ${project.name}\nType: ${project.ai_type}\nSystem prompt:\n${project.system_prompt}`,
    {
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          cases: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                input: { type: Type.STRING },
                expected: { type: Type.STRING },
              },
              required: ['input', 'expected'],
            },
          },
        },
        required: ['cases'],
      },
    }
  );

  const rawCases = (generated.cases || [])
    .filter((c) => c && typeof c.input === 'string' && c.input.trim().length > 0)
    .slice(0, 10);

  if (rawCases.length === 0) {
    throw new LLMError('Could not generate evaluation test cases.', 502);
  }

  const cases = await mapWithConcurrency(rawCases, 3, async (c): Promise<EvalCase> => {
    const input = String(c.input).slice(0, 1000);
    const expected = String(c.expected || 'Helpful, accurate, on-policy response').slice(0, 400);
    let output = '';

    try {
      const result = await runAI(project, input, []);
      output = result.reply.slice(0, 1000);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Execution failed';
      return { input, expected, output: '', passed: false, reason };
    }

    const verdict = await generateJson<{ passed?: boolean; reason?: string }>(
      JUDGE_SYSTEM,
      `INPUT: ${input}\nEXPECTED: ${expected}\nOUTPUT: ${output}`,
      {
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            passed: { type: Type.BOOLEAN },
            reason: { type: Type.STRING },
          },
          required: ['passed', 'reason'],
        },
        fast: true,
      }
    );

    return {
      input,
      expected,
      output,
      passed: Boolean(verdict.passed),
      reason: String(verdict.reason || '').slice(0, 300),
    };
  });

  const total = cases.length;
  const passed = cases.filter((c) => c.passed).length;
  const failed = cases.filter((c) => !c.passed);

  let suggestions: string[] = [];
  if (failed.length > 0) {
    const listing = failed
      .slice(0, 6)
      .map((c) => `- INPUT: ${c.input}\n  ISSUE: ${c.reason}`)
      .join('\n');

    const improved = await generateJson<{ suggestions?: string[] }>(
      IMPROVE_SYSTEM,
      `SYSTEM PROMPT:\n${project.system_prompt}\n\nFAILED TEST CASES:\n${listing}`,
      {
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['suggestions'],
        },
        fast: true,
      }
    );

    suggestions = (improved.suggestions || []).map((s) => String(s).slice(0, 300)).slice(0, 5);
  }

  const evalResult: EvalResponse = {
    id: crypto.randomUUID(),
    project_id: project.id,
    score: total > 0 ? Number(((100 * passed) / total).toFixed(1)) : 0,
    passed,
    total,
    cases,
    suggestions,
    created_at: new Date().toISOString(),
  };

  await db.saveEvaluation(evalResult);
  return evalResult;
}
