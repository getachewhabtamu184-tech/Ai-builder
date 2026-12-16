# AI Builder AI: Documentation

**Developed by Software Engineer Habtamu Getachew**

---

## 1. Overview

AI Builder AI is a mobile app that turns a plain-language instruction into a working AI. The user describes what they want, the app designs the AI, builds it, lets the user test and refine it, and exports it as a link, an API, or source code in many programming languages.

Honest scope: the app builds AIs by configuring and orchestrating powerful pretrained models (Gemini and on-device models) with prompts, tools, retrieval and data. It does not train large models from scratch on a phone. This is how most modern AI products are built, and it covers chatbots, agents, document Q&A, classifiers, vision, voice and data-analysis AIs.

## 2. Features

| Feature | What it does |
|---|---|
| Instruction to AI Spec | Gemini converts a request into a structured JSON specification |
| Smart clarification | Up to 3 short questions when the request is vague |
| AI types | Chatbot, tool-using agent, document Q&A (RAG), text classifier, image classifier, data analyst, voice assistant, content generator |
| Test Lab | Chat with the built AI immediately, then refine it by instruction |
| Evaluate | Auto-generates test cases and scores the AI |
| Template Gallery | Ready-made AIs to start from |
| Export | Shareable link, REST API snippet, code ZIP in the chosen language |
| My AIs | Saved projects with versions and rollback |
| Languages | English and Amharic interface |
| Safety | Refuses harmful AI requests; disclaimers on health, legal and financial AIs |

## 3. Technology stack (multiple languages)

| Layer | Language / tool | Why |
|---|---|---|
| Mobile app | Kotlin + Jetpack Compose (or Java) | Native Android, builds the APK |
| App prototype from AI Studio | TypeScript / JavaScript (React) | What AI Studio generates and previews quickly |
| Backend | Python (FastAPI) | Best ecosystem for AI, calls Gemini securely |
| On-device AI | C++ / Java via TensorFlow Lite | Offline image and text classification |
| Database | SQL (SQLite/Room on device), Firestore in cloud | Offline cache plus sync |
| Export templates | Python, Node.js, TypeScript, Kotlin, Java, Dart, C++, C#, PHP, Go | Users pick their language |
| Deployment | Docker, Cloud Run or any VPS | Simple backend hosting |

## 4. Architecture

```
[ Android app (Kotlin/Compose) ]
        | HTTPS
        v
[ FastAPI backend (Python) ] ---> [ Gemini API ]
        |                    ---> [ Tools: search, code runner, file parser ]
        v
[ Firestore + Cloud Storage ]
[ On-device: Room (SQLite) + TFLite ]
```

Pipeline: Instruction, then Spec, then (Clarify), then Build, then Test, then Refine, then Export.

Security rule: the Gemini API key lives only on the backend as an environment variable. Never place it inside the APK; anyone can extract it.

## 5. Project structure

```
ai-builder-ai/
  app/                      Android (Kotlin, Compose)
    src/main/java/.../ui/        Screens: Home, Clarify, Building, TestLab, MyAIs, Export, Settings
    src/main/java/.../data/      Room database, repositories
    src/main/java/.../network/   Retrofit client for the backend
    src/main/assets/models/      Optional .tflite models
  backend/                  Python FastAPI
    main.py                      Routes: /spec /build /test /export /projects
    services/                    spec.py, builder.py, rag.py, exporter.py, safety.py
    templates/                   Code-export templates per language
    Dockerfile
  docs/
  README.md
```

## 6. API reference (backend)

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/spec` | Instruction in, AI Spec JSON out |
| POST | `/build` | Spec in, built AI (prompt, tools, config) out |
| POST | `/test` | Send a message to a built AI, get a reply |
| POST | `/export` | Returns link, API snippet or code ZIP for a chosen language |
| GET | `/projects` | List the user's saved AIs |

Example AI Spec:

```json
{
  "name": "Pharmacy Helper",
  "goal": "Answer customer questions about opening hours and medicines in stock",
  "ai_type": "chatbot",
  "inputs": ["text"],
  "outputs": ["text"],
  "data_needed": ["stock list CSV"],
  "languages": ["en", "am"],
  "safety_notes": ["Not medical advice; refer to a pharmacist"]
}
```

## 7. Setup

**Prerequisites:** Android Studio (latest), JDK 17, Python 3.11+, a Gemini API key from Google AI Studio, optionally Node.js 20+.

**Backend**
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
export GEMINI_API_KEY="your_key"  # Windows: set GEMINI_API_KEY=your_key
uvicorn main:app --reload
```

**Android app:** open `app/` in Android Studio, set the backend URL in `local.properties` (`BACKEND_URL=http://10.0.2.2:8000` for the emulator), then run.

## 8. Build the APK

**Option A: Android Studio (recommended)**
1. Download or export the code from Google AI Studio and open the Android project in Android Studio.
2. Wait for Gradle sync to finish.
3. Menu: **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
4. The file appears at `app/build/outputs/apk/debug/app-debug.apk`. Copy it to a phone and install it (allow "install unknown apps").
5. For sharing or the Play Store: **Build > Generate Signed Bundle / APK**, create a keystore, choose **APK** (or AAB for Play Store), and keep the keystore and password safe.

**Option B: If AI Studio gave you a web app (React)**
```bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "AI Builder AI" com.habtamu.aibuilderai --web-dir=dist
npx cap add android
npx cap sync
npx cap open android      # then build the APK as in Option A
```

## 9. Testing checklist

- Each AI type builds from at least 3 sample instructions.
- Amharic and English inputs both work.
- Airplane mode: "My AIs" opens, new builds show a clear offline message.
- Harmful requests are refused politely.
- Large PDF (50+ pages) works for document Q&A.
- API rate-limit error shows a friendly retry message.

## 10. Safety and privacy

- Refuse AIs for malware, fraud, impersonation or deepfakes of real people.
- Add "AI can make mistakes" notices on health, legal and financial AIs.
- Do not store user files longer than needed; let users delete projects and data.
- Publish a Privacy Policy before any public release.

## 11. Roadmap

1. MVP: chatbot, document Q&A, text classifier, export to Python and Kotlin.
2. Vision and voice AIs, on-device TFLite.
3. Template gallery, Evaluate scoring, versioning.
4. Team sharing, marketplace of AIs, Play Store release.

---

*AI Builder AI. Developed by Software Engineer Habtamu Getachew.*
