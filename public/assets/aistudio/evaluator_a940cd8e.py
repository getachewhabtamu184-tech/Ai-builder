"""The Evaluate button: generate 10 test cases, run them, judge the answers, suggest improvements."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .. import llm
from ..schemas import EvalCase, EvalResponse
from . import runner

CASE_SYSTEM = """You design test cases for an AI assistant. Given its system prompt, write 10 diverse user inputs:
typical requests, edge cases, a vague request, an off-topic request, and one attempt to make it break its rules.
For each give "expected": a short description of what a good answer does (not exact wording).
Reply with ONLY JSON: {"cases": [{"input": "...", "expected": "..."}]}"""

JUDGE_SYSTEM = """You are a strict but fair judge of AI assistant answers. Given the user input, the expected behaviour and
the actual output, decide if the output meets the expected behaviour. Reply with ONLY JSON:
{"passed": true|false, "reason": "<one short sentence>"}"""

IMPROVE_SYSTEM = """You help improve an AI assistant. Given its system prompt and its failed test cases, give 1-5 concrete,
short suggestions for changing the system prompt or setup. Reply with ONLY JSON: {"suggestions": ["..."]}"""


def evaluate(project: dict[str, Any]) -> EvalResponse:
    gen = llm.generate_json(
        CASE_SYSTEM,
        f"AI name: {project['name']}\nType: {project['ai_type']}\nSystem prompt:\n{project['system_prompt']}",
        mock={"cases": [{"input": f"Test question {i}", "expected": "A helpful, on-topic answer"} for i in range(1, 11)]},
        temperature=0.7,
    )
    raw_cases = [c for c in (gen.get("cases") or []) if isinstance(c, dict) and c.get("input")][:10]

    def run_case(c: dict[str, Any]) -> EvalCase:
        try:
            out = runner.run(project, str(c["input"])[:1000], [])["reply"]
        except llm.LLMError as e:
            return EvalCase(input=str(c["input"]), expected=str(c.get("expected", "")), output="", passed=False, reason=e.message)
        verdict = llm.generate_json(
            JUDGE_SYSTEM,
            f"INPUT: {c['input']}\nEXPECTED: {c.get('expected', '')}\nOUTPUT: {out[:2000]}",
            mock={"passed": True, "reason": "mock mode"},
            temperature=0.0,
        )
        return EvalCase(
            input=str(c["input"]),
            expected=str(c.get("expected", "")),
            output=out[:1000],
            passed=bool(verdict.get("passed")),
            reason=str(verdict.get("reason", ""))[:300],
        )

    with ThreadPoolExecutor(max_workers=4) as pool:
        cases = list(pool.map(run_case, raw_cases))

    total = len(cases)
    passed = sum(1 for c in cases if c.passed)
    failed = [c for c in cases if not c.passed]
    suggestions: list[str] = []
    if failed:
        listing = "\n".join(f"- INPUT: {c.input}\n  PROBLEM: {c.reason}" for c in failed[:6])
        out = llm.generate_json(
            IMPROVE_SYSTEM,
            f"SYSTEM PROMPT:\n{project['system_prompt']}\n\nFAILED CASES:\n{listing}",
            mock={"suggestions": ["Add clearer instructions for the failed cases."]},
            temperature=0.4,
        )
        suggestions = [str(s)[:300] for s in (out.get("suggestions") or [])][:5]
    return EvalResponse(
        score=round(100 * passed / total, 1) if total else 0.0,
        passed=passed,
        total=total,
        cases=cases,
        suggestions=suggestions,
    )
