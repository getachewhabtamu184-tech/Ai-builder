"""Template Gallery: ready-made instructions. Sending one to POST /spec builds the AI."""
from __future__ import annotations

TEMPLATES: list[dict[str, str]] = [
    {
        "id": "customer-support",
        "title": "Customer Support Bot",
        "ai_type": "chatbot",
        "instruction": "Build a friendly customer support bot for a small shop. It answers questions about opening hours, "
        "prices and returns, apologises when something went wrong, and asks for an email address when it cannot help.",
    },
    {
        "id": "study-tutor",
        "title": "Study Tutor",
        "ai_type": "chatbot",
        "instruction": "Build a patient study tutor for university students. It explains concepts step by step, gives "
        "examples, then asks a short quiz question to check understanding.",
    },
    {
        "id": "health-info",
        "title": "Health Information Assistant",
        "ai_type": "chatbot",
        "instruction": "Build a health information assistant that explains common conditions and healthy habits in plain "
        "language, never diagnoses, and tells users when to see a doctor.",
    },
    {
        "id": "resume-reviewer",
        "title": "Resume Reviewer",
        "ai_type": "content_generator",
        "instruction": "Build an AI that reviews a pasted resume for a software developer job, lists strengths and "
        "weaknesses, and rewrites weak bullet points with measurable results.",
    },
    {
        "id": "crop-disease",
        "title": "Crop Disease Detector",
        "ai_type": "image_classifier",
        "instruction": "Build an AI that looks at a photo of a maize or tomato leaf and says whether it is healthy or shows "
        "a common disease (rust, blight, leaf spot), with a short care tip.",
    },
    {
        "id": "business-analyst",
        "title": "Business Data Analyst",
        "ai_type": "data_analyst",
        "instruction": "Build a data analyst for a shop's sales CSV. It answers questions about totals, best products and "
        "trends, and never invents numbers.",
    },
    {
        "id": "translator",
        "title": "Translator (English / Amharic)",
        "ai_type": "content_generator",
        "instruction": "Build a translator between English and Amharic that keeps the tone, explains tricky phrases "
        "briefly, and offers a formal and a casual version when it matters.",
    },
    {
        "id": "voice-assistant",
        "title": "Voice Assistant",
        "ai_type": "voice_assistant",
        "instruction": "Build a voice assistant that answers in one or two short spoken-style sentences, can do simple "
        "maths and tell the time, and asks a follow-up question when the request is unclear.",
    },
    {
        "id": "sentiment",
        "title": "Review Sentiment Classifier",
        "ai_type": "text_classifier",
        "instruction": "Build a classifier that labels customer reviews as positive, negative or neutral.",
    },
    {
        "id": "doc-qa",
        "title": "Document Q&A",
        "ai_type": "rag",
        "instruction": "Build an AI that answers questions only from the PDF documents I upload and tells me which file the "
        "answer came from.",
    },
]
