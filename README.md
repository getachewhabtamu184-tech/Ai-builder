# AI Builder AI

**Developed by Software Engineer Habtamu Getachew**

AI Builder AI turns plain-language instructions into working AI systems, lets you test and evaluate them immediately, refine them across versions, and export runnable source code in 11 languages.

## Features

- **Instruction to AI Spec**: Converts plain-language prompts into structured specifications (`chatbot`, `agent`, `rag`, `text_classifier`, `image_classifier`, `data_analyst`, `voice_assistant`, `content_generator`) with up to 3 clarifying questions when needed.
- **Test Lab & Live Refinement**: Multi-turn testing, tool execution trace (`calculator`, `current_time`, `project_documents`), semantic RAG over PDF/TXT/MD/CSV/JSON files, CSV statistics + SVG charts, Vision image classification, voice input/output, and versioned prompt refinement (`v1`, `v2`, ...) with rollback.
- **10-Case Auto-Evaluator**: Generates 10 diverse test inputs, scores the built AI, and proposes actionable prompt refinements.
- **11-Language Code Export**: Generates downloadable `.zip` projects for Python (FastAPI), Node.js, TypeScript, Kotlin, Java, Dart (Flutter), C++, C#, PHP, Go, and SQL, plus hosted shareable links and REST API snippets.
- **Bilingual & Responsive**: English and Amharic UI with Light/Dark themes and offline project caching.
- **Safety**: Refuses harmful AI requests (malware, fraud, impersonation, deepfakes) and attaches clear disclaimers to health, legal, and financial AIs.

## Run Locally

```bash
npm install
export GEMINI_API_KEY="your_key"
npm run dev
```

For production:

```bash
npm run build
npm start
```

Or via Docker:

```bash
docker build -t ai-builder-ai .
docker run -p 3000:3000 -e GEMINI_API_KEY="your_key" ai-builder-ai
```
