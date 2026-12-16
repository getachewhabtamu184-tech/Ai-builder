"""Step 2: AI Spec -> system prompt + config. Also refine (new version) and the effective runtime prompt."""
from __future__ import annotations

import json
from typing import Any

from .. import llm, safety
from ..config import settings
from ..schemas import AISpec

WRITER_SYSTEM = """You write system prompts for AI assistants. Given an AI specification, write the system prompt that the
finished AI will run with. Be concrete: role, tone, what it should and should not do, how to handle missing information,
answer length and format. Write in second person ("You are ..."). Do not include JSON or markdown headings.
Reply with ONLY a JSON object: {"system_prompt": "..."}"""

REFINE_SYSTEM = """You improve system prompts. Given the current system prompt and a change request, return the updated
system prompt (keep everything that still applies) and a one-line summary of what changed.
Reply with ONLY a JSON object: {"system_prompt": "...", "change_summary": "..."}"""

TYPE_HINTS = {
    "chatbot": "a helpful conversational assistant",
    "agent": "an assistant that can use tools when they help (calculator, current time, project documents)",
    "rag": "an assistant that answers only from the documents the user uploaded",
    "text_classifier": "a text classifier",
    "image_classifier": "an image classifier",
    "data_analyst": "a data analyst that answers questions about an uploaded CSV file",
    "voice_assistant": "a voice assistant: answers are short, natural to read aloud, and have no markdown or lists",
    "content_generator": "a writing and content assistant",
}


def _fallback_prompt(spec: AISpec) -> str:
    hint = TYPE_HINTS[spec.ai_type.value]
    return (
        f"You are {spec.name}, {hint}. Your goal: {spec.goal or 'help the user'}. "
        "Be accurate, concise and friendly. If you do not know something, say so instead of guessing."
    )


def _language_rule(spec: AISpec) -> str:
    names = {"en": "English", "am": "Amharic", "fr": "French", "ar": "Arabic", "sw": "Swahili", "om": "Afaan Oromo"}
    langs = [names.get(code, code) for code in spec.languages]
    return f"Reply in the language the user writes in. Supported languages: {', '.join(langs)}."


def finalize_prompt(spec: AISpec, persona: str) -> str:
    parts = [persona.strip(), _language_rule(spec)]
    parts += list(dict.fromkeys(spec.safety_notes + safety.disclaimers_for(spec.goal + " " + spec.name)))
    return "\n\n".join(p for p in parts if p)


def build(spec: AISpec) -> tuple[str, dict[str, Any]]:
    """Returns (system_prompt, config)."""
    obj = llm.generate_json(
        WRITER_SYSTEM,
        "AI specification:\n" + spec.model_dump_json(indent=2),
        mock={"system_prompt": _fallback_prompt(spec)},
        temperature=0.4,
    )
    persona = str(obj.get("system_prompt") or "").strip() or _fallback_prompt(spec)
    config: dict[str, Any] = {
        "model": settings.model,
        "temperature": 0.2 if spec.ai_type.value in ("text_classifier", "image_classifier", "data_analyst") else 0.7,
        "labels": spec.labels,
        "tools": spec.tools,
        "top_k": 4,
    }
    return finalize_prompt(spec, persona), config


def refine(project: dict[str, Any], instruction: str) -> tuple[str, str]:
    """Returns (new_system_prompt, change_summary)."""
    prompt = f"CURRENT SYSTEM PROMPT:\n{project['system_prompt']}\n\nCHANGE REQUEST:\n{instruction}"
    obj = llm.generate_json(
        REFINE_SYSTEM,
        prompt,
        mock={
            "system_prompt": project["system_prompt"] + f"\n\nAdditional instruction: {instruction}",
            "change_summary": instruction[:80],
        },
        temperature=0.3,
    )
    new_prompt = str(obj.get("system_prompt") or "").strip() or project["system_prompt"]
    summary = str(obj.get("change_summary") or instruction)[:120]
    return new_prompt, summary


def effective_prompt(project: dict[str, Any]) -> str:
    """The full prompt used at runtime (also what gets exported)."""
    prompt = project["system_prompt"]
    if project["ai_type"] in ("text_classifier", "image_classifier"):
        labels = project["config"].get("labels") or project["spec"].get("labels") or []
        prompt += (
            f"\n\nYou are a classifier. Allowed labels: {json.dumps(labels, ensure_ascii=False)}. "
            'Reply with ONLY JSON: {"label": "<one allowed label>", "confidence": <number 0 to 1>, "reason": "<short reason>"}.'
        )
    return prompt
