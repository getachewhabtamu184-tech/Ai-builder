# AI Builder AI: Master Prompt for Google AI Studio

Paste PROMPT 1 first. When it works, paste PROMPT 2 to 6 one at a time. Do not paste everything at once; AI Studio gives better results in stages.

---

## PROMPT 1: Core app

Build a mobile-first app named **AI Builder AI**. Credit shown on the splash screen and the About page: **"Developed by Software Engineer Habtamu Getachew"**.

**Purpose:** The user types (or speaks) an instruction such as "Build me a chatbot for my pharmacy" or "Make an AI that detects ripe tomatoes from photos", and the app builds that AI, lets the user test it, and exports it.

**How the builder works (core pipeline):**
1. **Understand**: send the instruction to the Gemini API. Return a structured JSON "AI Spec": `{name, goal, ai_type, inputs, outputs, data_needed, model_choice, languages, safety_notes}`.
2. **Clarify**: if the instruction is vague, ask at most 3 short multiple-choice questions, then continue.
3. **Build**: depending on `ai_type`, create one of:
   - Chatbot / assistant with a system prompt, personality and memory
   - Agent with tools (web search, calculator, form filling)
   - Document Q&A (RAG): user uploads PDF/TXT, the AI answers only from them
   - Text classifier (sentiment, spam, topic) using few-shot prompting
   - Image classifier or detector using Gemini vision (and an on-device TFLite option)
   - Data analysis AI: user uploads CSV, gets answers and charts
   - Voice assistant (speech to text, AI, text to speech)
   - Content generator (writing, translation, summaries, code)
4. **Test**: show a live test chat/panel for the built AI, with a "Refine" box ("make it more formal", "answer in Amharic").
5. **Export**: save the AI as a project and export as (a) a shareable link, (b) a REST API snippet, (c) source code ZIP in the language the user picks.

**Screens:** Splash, Home (instruction box + microphone + example chips), Clarify, Building progress, Test Lab, My AIs (saved projects), Export, Settings (language, theme, API key field), About.

**Design:** Material 3, dark and light theme, clean and fast, big touch targets, smooth animations, works offline for viewing saved projects. Languages: English and Amharic UI.

**Rules the app must follow:**
- Never build AIs meant for malware, fraud, impersonation, deepfakes of real people, or other harm. Show a polite refusal.
- Show a short "AI can make mistakes" note on health, legal and financial AIs.
- Handle errors, empty states, slow networks and rate limits gracefully.

Generate clean, commented, production-quality code and a README.

---

## PROMPT 2: Multi-language code export

Add an **Export Code** feature. The user chooses a language and the app generates a complete, runnable project for the AI it built, with a README and run instructions:
Python (FastAPI), JavaScript/Node.js, TypeScript, Kotlin (Android), Java, Dart (Flutter), C++ (TFLite inference), C#, PHP, Go, and SQL (for the data schema). Include a `.env.example` and never hardcode API keys.

## PROMPT 3: Backend

Create a small backend (Python FastAPI) with endpoints: `POST /spec` (instruction to AI Spec), `POST /build`, `POST /test`, `POST /export`, `GET /projects`. The Gemini API key must live only on the backend as an environment variable. The mobile app calls this backend. Add request validation, rate limiting, logging and CORS. Provide a Dockerfile.

## PROMPT 4: Storage and accounts

Add sign-in (email and Google), cloud-saved projects (Firebase Auth and Firestore), and a local cache (Room/SQLite) so "My AIs" works offline. Add project versioning (v1, v2, ...) so the user can roll back after a refinement.

## PROMPT 5: Templates and quality

Add a **Template Gallery** with ready AIs: Customer Support Bot, Study Tutor, Health Information Assistant, Resume Reviewer, Crop Disease Detector, Business Data Analyst, Translator (English/Amharic), Voice Assistant. Add an **Evaluate** button that runs 10 auto-generated test cases against the built AI and shows a pass/fail score with suggestions to improve it.

## PROMPT 6: Polish and release

Add onboarding (3 screens), app icon, splash screen, in-app Help, crash-safe error handling, analytics-free privacy mode, and a Privacy Policy page. Prepare the project so it builds a debug and a signed release APK in Android Studio.

---

## Getting the APK

Google AI Studio generates and previews the app code. Download or export the code (ZIP, or push to GitHub where AI Studio offers it), then see `AI_Builder_AI_Documentation.md`, section "Build the APK".
