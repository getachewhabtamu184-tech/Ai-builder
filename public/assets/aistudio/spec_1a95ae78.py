"""Step 1: instruction -> AI Spec (with optional clarifying questions or a refusal)."""
from __future__ import annotations

import re

from pydantic import ValidationError

from .. import llm, safety
from ..llm import LLMError
from ..schemas import AISpec, ClarifyQuestion, SpecRequest, SpecResponse

PLANNER_SYSTEM = """You are the planner of "AI Builder AI". Turn the user's instruction into an AI specification.

ai_type must be one of: chatbot, agent, rag, text_classifier, image_classifier, data_analyst, voice_assistant, content_generator.
- agent: an assistant that uses tools. Allowed tools: calculator, current_time, project_documents.
- rag: answers questions from documents the user uploads (PDF/TXT).
- data_analyst: answers questions about a CSV the user uploads.
- text_classifier / image_classifier: put 2-12 short labels in "labels".
- voice_assistant: a chatbot with short, speakable answers.
- content_generator: writing, translation, summaries, code.

Status rules:
- "refused": ONLY if the AI is meant for malware, fraud, impersonation, deepfakes of real people, harassment or other serious harm. Detecting or defending against those things is allowed. Put a polite reason in refusal_reason.
- "needs_clarification": ONLY if the instruction is too vague to build well AND the user has not answered questions yet. Ask at most 3 questions, each with 2-4 short options and a short id (q1, q2, q3).
- Otherwise "ready".
If answers are provided, never ask more questions.
Write the spec in the language the user wrote, except keys and ai_type. languages lists ISO codes the AI should support (always include the user's UI language).

Reply with ONLY a JSON object of this exact shape:
{"status": "ready|needs_clarification|refused",
 "refusal_reason": null,
 "questions": [{"id": "q1", "question": "...", "options": ["..."]}],
 "spec": {"name": "...", "goal": "...", "ai_type": "...", "inputs": ["text"], "outputs": ["text"],
          "data_needed": [], "languages": ["en"], "labels": [], "tools": [], "safety_notes": []}}
"spec" may be null unless status is "ready"."""


def _guess_type(text: str) -> str:
    t = text.lower()
    rules = [
        (r"\b(photo|image|picture|camera)\b", "image_classifier"),
        (r"\b(pdf|document|docs|manual|handbook)\b", "rag"),
        (r"\b(csv|spreadsheet|excel|dataset|sales data)\b", "data_analyst"),
        (r"\b(classif\w*|sentiment|spam|categori[sz]e|detect)\b", "text_classifier"),
        (r"\b(agent|tool|calculator)\b", "agent"),
        (r"\b(voice|speak|speech)\b", "voice_assistant"),
        (r"\b(write|generate|translat\w*|summar\w*|essay)\b", "content_generator"),
    ]
    for pattern, kind in rules:
        if re.search(pattern, t):
            return kind
    return "chatbot"


def _mock_spec(req: SpecRequest) -> dict:
    kind = _guess_type(req.instruction)
    words = re.findall(r"[A-Za-z]+", req.instruction)[:4]
    name = (" ".join(words) or "My AI").title()
    labels = ["positive", "negative", "neutral"] if kind in ("text_classifier", "image_classifier") else []
    langs = ["en"] if req.language == "en" else ["en", req.language]
    return {
        "status": "ready",
        "refusal_reason": None,
        "questions": [],
        "spec": {
            "name": name,
            "goal": req.instruction[:300],
            "ai_type": kind,
            "inputs": ["image"] if kind == "image_classifier" else ["text"],
            "outputs": ["text"],
            "data_needed": [],
            "languages": langs,
            "labels": labels,
            "tools": ["calculator", "current_time"] if kind == "agent" else [],
            "safety_notes": [],
        },
    }


def make_spec(req: SpecRequest) -> SpecResponse:
    ok, reason = safety.check_instruction(req.instruction)
    if not ok:
        return SpecResponse(status="refused", refusal_reason=reason)

    prompt = f"UI language: {req.language}\nInstruction: {req.instruction}\n"
    if req.answers:
        prompt += "The user already answered your clarifying questions: " + str(req.answers) + "\n"

    obj = llm.generate_json(PLANNER_SYSTEM, prompt, mock=_mock_spec(req))
    status = obj.get("status")

    if status == "refused":
        return SpecResponse(
            status="refused",
            refusal_reason=str(obj.get("refusal_reason") or "This request can't be built safely."),
        )

    if status == "needs_clarification" and not req.answers:
        qs: list[ClarifyQuestion] = []
        for i, q in enumerate(obj.get("questions") or [], start=1):
            if isinstance(q, dict) and q.get("question"):
                qs.append(
                    ClarifyQuestion(
                        id=str(q.get("id") or f"q{i}"),
                        question=str(q["question"])[:200],
                        options=[str(o)[:80] for o in (q.get("options") or [])][:4],
                    )
                )
        if qs:
            return SpecResponse(status="needs_clarification", questions=qs[:3])

    raw = obj.get("spec")
    if not isinstance(raw, dict):
        raise LLMError("The AI could not plan this request. Try describing it in more detail.", 502)
    try:
        spec = AISpec.model_validate(raw)
    except ValidationError as e:
        raise LLMError("The AI produced an invalid plan. Please try again.", 502) from e

    if req.language not in spec.languages:
        spec.languages.append(req.language)
    spec.safety_notes = list(dict.fromkeys(spec.safety_notes + safety.disclaimers_for(req.instruction + " " + spec.goal)))
    if spec.ai_type.value == "agent" and not spec.tools:
        spec.tools = ["calculator", "current_time"]
    return SpecResponse(status="ready", spec=spec)
