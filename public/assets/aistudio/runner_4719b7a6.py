"""Runs a built AI: this is what powers the Test Lab, Evaluate and shared links."""
from __future__ import annotations

import ast
import csv
import io
import json
import math
import operator
from datetime import datetime, timezone
from typing import Any

from .. import db, llm
from . import builder, rag

MAX_HISTORY = 20


def _turns(history: list[dict[str, str]], message: str) -> list[dict[str, str]]:
    turns = [{"role": h["role"], "text": h["text"]} for h in history[-MAX_HISTORY:]]
    turns.append({"role": "user", "text": message})
    return turns


# ---------- tools for agents ----------

_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}


def _eval_node(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return float(node.value)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        v = _eval_node(node.operand)
        return v if isinstance(node.op, ast.UAdd) else -v
    if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
        left, right = _eval_node(node.left), _eval_node(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ValueError("exponent too large")
        return _OPS[type(node.op)](left, right)
    raise ValueError("unsupported expression")


def calculator(expression: str) -> str:
    try:
        value = _eval_node(ast.parse(expression.strip(), mode="eval"))
        if math.isnan(value) or math.isinf(value):
            return "error: result is not a finite number"
        return str(int(value)) if value == int(value) and abs(value) < 1e15 else str(round(value, 10))
    except (ValueError, SyntaxError, ZeroDivisionError, OverflowError) as e:
        return f"error: {e}"


def current_time(_: str = "") -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds") + " (UTC)"


def _project_documents(project: dict[str, Any], query: str) -> str:
    hits = rag.retrieve(project["id"], query, project["config"].get("top_k", 4))
    if not hits:
        return "No documents have been uploaded to this project."
    return "\n\n".join(f"[{h['filename']}] {h['text']}" for h in hits)


AGENT_PROTOCOL = """

You can use tools. Available tools: {tools}.
- calculator: input is a math expression such as "(12.5 * 4) / 3".
- current_time: input is ignored.
- project_documents: input is a search query over the documents the user uploaded.
To call a tool reply with ONLY this JSON: {{"tool": "<name>", "input": "<string>"}}
When you have the final answer for the user reply with ONLY this JSON: {{"final": "<answer>"}}"""


def _run_agent(project: dict[str, Any], message: str, history: list[dict[str, str]]) -> dict[str, Any]:
    allowed = [t for t in (project["config"].get("tools") or ["calculator", "current_time"]) if t in
               ("calculator", "current_time", "project_documents")]
    system = builder.effective_prompt(project) + AGENT_PROTOCOL.format(tools=", ".join(allowed) or "none")
    turns = _turns(history, message)
    steps: list[dict[str, str]] = []
    for _ in range(5):
        out = llm.generate(system, turns, temperature=float(project["config"].get("temperature", 0.4)), json_mode=True)
        try:
            obj = llm.parse_json(out)
        except ValueError:
            return {"reply": out, "data": {"steps": steps}, "sources": []}
        if not isinstance(obj, dict):
            return {"reply": out, "data": {"steps": steps}, "sources": []}
        if "final" in obj:
            return {"reply": str(obj["final"]), "data": {"steps": steps}, "sources": []}
        tool, arg = obj.get("tool"), str(obj.get("input", ""))
        if tool not in allowed:
            result = f"error: tool '{tool}' is not available"
        elif tool == "calculator":
            result = calculator(arg)
        elif tool == "current_time":
            result = current_time(arg)
        else:
            result = _project_documents(project, arg)
        steps.append({"tool": str(tool), "input": arg, "result": result[:500]})
        turns += [{"role": "model", "text": out}, {"role": "user", "text": f"Tool result: {result}"}]
    return {
        "reply": "I could not finish this request. Please try rephrasing it.",
        "data": {"steps": steps},
        "sources": [],
    }


# ---------- other types ----------

def _run_rag(project: dict[str, Any], message: str, history: list[dict[str, str]]) -> dict[str, Any]:
    hits = rag.retrieve(project["id"], message, project["config"].get("top_k", 4))
    if not hits:
        return {
            "reply": "No documents have been uploaded yet. Upload a PDF or text file first, then ask your question.",
            "data": None,
            "sources": [],
        }
    context = "\n\n".join(f"[{h['filename']}]\n{h['text']}" for h in hits)
    system = (
        builder.effective_prompt(project)
        + "\n\nAnswer ONLY from the CONTEXT below. If the answer is not in the context, say you could not find it in "
        "the uploaded documents. Mention the file names you used.\n\nCONTEXT:\n" + context
    )
    reply = llm.generate(system, _turns(history, message), temperature=0.2)
    return {"reply": reply, "data": None, "sources": sorted({h["filename"] for h in hits})}


def _dataset_summary(project_id: str, max_chars: int = 12000) -> str:
    parts: list[str] = []
    for doc in db.get_documents(project_id):
        if not doc["filename"].lower().endswith(".csv"):
            continue
        rows = list(csv.DictReader(io.StringIO(doc["text"])))
        if not rows:
            continue
        cols = list(rows[0].keys())
        lines = [f"FILE {doc['filename']}: {len(rows)} rows, columns: {cols}"]
        for col in cols:
            vals = []
            for r in rows:
                try:
                    vals.append(float(str(r.get(col, "")).replace(",", "")))
                except ValueError:
                    pass
            if len(vals) >= max(3, len(rows) // 2):
                lines.append(
                    f"  {col}: numeric, min={min(vals):.4g}, max={max(vals):.4g}, mean={sum(vals) / len(vals):.4g}, "
                    f"sum={sum(vals):.4g}"
                )
        lines.append("First rows (CSV):")
        sample = io.StringIO()
        writer = csv.DictWriter(sample, fieldnames=cols)
        writer.writeheader()
        writer.writerows(rows[:25])
        lines.append(sample.getvalue())
        parts.append("\n".join(lines))
    return "\n\n".join(parts)[:max_chars]


def _run_data(project: dict[str, Any], message: str, history: list[dict[str, str]]) -> dict[str, Any]:
    summary = _dataset_summary(project["id"])
    if not summary:
        return {"reply": "No CSV file has been uploaded yet. Upload one first, then ask your question.", "data": None, "sources": []}
    system = (
        builder.effective_prompt(project)
        + "\n\nYou analyse the dataset described below. Use the computed statistics for totals and averages, and say "
        "clearly when an answer would need rows you were not shown (only the first 25 rows are visible). "
        "Never invent numbers.\n\nDATASET:\n" + summary
    )
    return {"reply": llm.generate(system, _turns(history, message), temperature=0.2), "data": None, "sources": []}


def _run_classifier(project: dict[str, Any], message: str) -> dict[str, Any]:
    labels = project["config"].get("labels") or project["spec"].get("labels") or []
    obj = llm.generate_json(
        builder.effective_prompt(project),
        message,
        mock={"label": labels[0] if labels else "unknown", "confidence": 0.5, "reason": "mock mode"},
        temperature=0.0,
    )
    if labels and obj.get("label") not in labels:
        obj["warning"] = "The model returned a label outside the allowed list."
    return {"reply": json.dumps(obj, ensure_ascii=False), "data": obj, "sources": []}


def run(project: dict[str, Any], message: str, history: list[dict[str, str]] | None = None) -> dict[str, Any]:
    history = history or []
    kind = project["ai_type"]
    if kind == "agent":
        return _run_agent(project, message, history)
    if kind == "rag":
        return _run_rag(project, message, history)
    if kind == "data_analyst":
        return _run_data(project, message, history)
    if kind in ("text_classifier",):
        return _run_classifier(project, message)
    if kind == "image_classifier":
        return {
            "reply": "This AI classifies images. Send a picture to the image test endpoint.",
            "data": None,
            "sources": [],
        }
    temperature = float(project["config"].get("temperature", 0.7))
    reply = llm.generate(builder.effective_prompt(project), _turns(history, message), temperature=temperature)
    return {"reply": reply, "data": None, "sources": []}


def run_image(project: dict[str, Any], data: bytes, mime: str) -> dict[str, Any]:
    labels = project["config"].get("labels") or project["spec"].get("labels") or []
    out = llm.generate_with_image(
        builder.effective_prompt(project), "Classify this image.", data, mime, temperature=0.0
    )
    try:
        obj = llm.parse_json(out)
    except ValueError:
        obj = {"label": "unknown", "confidence": 0.0, "reason": out[:200]}
    if labels and obj.get("label") not in labels:
        obj["warning"] = "The model returned a label outside the allowed list."
    return {"reply": json.dumps(obj, ensure_ascii=False), "data": obj, "sources": []}
