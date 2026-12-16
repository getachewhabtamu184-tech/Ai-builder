import { ArrowLeft, Check, Globe, Lock, Moon, Send, Server, Shield, Smartphone, Sun, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, clearProjectsCache } from '../api';
import { AI_TYPE_LABELS, STRINGS } from '../i18n';
import type { AIType, ChatTurn, UILanguage } from '../types';

export function SettingsView({
  uiLang,
  onSetUiLang,
  theme,
  onSetTheme,
  privacyMode,
  onSetPrivacyMode,
  onReplayOnboarding,
}: {
  uiLang: UILanguage;
  onSetUiLang: (lang: UILanguage) => void;
  theme: 'light' | 'dark';
  onSetTheme: (theme: 'light' | 'dark') => void;
  privacyMode: boolean;
  onSetPrivacyMode: (val: boolean) => void;
  onReplayOnboarding: () => void;
}) {
  const t = STRINGS[uiLang];
  const [cacheCleared, setCacheCleared] = useState(false);

  const handleClearCache = () => {
    clearProjectsCache();
    setCacheCleared(true);
    setTimeout(() => setCacheCleared(false), 2000);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t.settingsTitle}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">{t.settingsSubtitle}</p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        {/* Language */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Globe className="w-5 h-5 text-slate-500 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.languageLabel}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">English / አማርኛ</div>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onSetUiLang('en')}
              className={`min-h-[38px] px-4 rounded-md text-xs font-semibold transition-colors ${
                uiLang === 'en'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onSetUiLang('am')}
              className={`min-h-[38px] px-4 rounded-md text-xs font-semibold transition-colors ${
                uiLang === 'am'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              አማርኛ
            </button>
          </div>
        </div>

        {/* Theme */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {theme === 'dark' ? (
              <Moon className="w-5 h-5 text-slate-500 mt-0.5 shrink-0" />
            ) : (
              <Sun className="w-5 h-5 text-slate-500 mt-0.5 shrink-0" />
            )}
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.themeLabel}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Material 3 light and dark surfaces</div>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onSetTheme('light')}
              className={`min-h-[38px] px-4 rounded-md text-xs font-semibold transition-colors ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.themeLight}
            </button>
            <button
              type="button"
              onClick={() => onSetTheme('dark')}
              className={`min-h-[38px] px-4 rounded-md text-xs font-semibold transition-colors ${
                theme === 'dark'
                  ? 'bg-slate-900 text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.themeDark}
            </button>
          </div>
        </div>

        {/* Analytics-Free Privacy Mode */}
        <div className="p-6 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-slate-500 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.privacyLabel}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t.privacyDesc}</div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={privacyMode}
            onClick={() => onSetPrivacyMode(!privacyMode)}
            className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
              privacyMode ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                privacyMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Offline Cache & Tour */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.cacheLabel}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Saved AI specs and prompts are cached locally for offline viewing.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearCache}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              {cacheCleared ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Trash2 className="w-3.5 h-3.5" />}
              {cacheCleared ? 'Cleared' : t.clearCache}
            </button>
            <button
              type="button"
              onClick={onReplayOnboarding}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t.replayTour}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function GuideView({ uiLang }: { uiLang: UILanguage }) {
  const t = STRINGS[uiLang];
  const endpoints = [
    { method: 'POST', path: '/api/spec', purpose: 'Instruction in, structured AI Spec JSON (or up to 3 clarifying questions) out' },
    { method: 'POST', path: '/api/build', purpose: 'Compiles AI Spec into system prompt, config, and v1 saved project' },
    { method: 'POST', path: '/api/projects/:id/test', purpose: 'Executes chatbot, tool agent, RAG, CSV analyst, or text classifier' },
    { method: 'POST', path: '/api/projects/:id/test-image', purpose: 'Multimodal image classification via Gemini Vision' },
    { method: 'POST', path: '/api/projects/:id/documents', purpose: 'Extracts PDF/TXT/CSV, chunks text, and indexes embeddings' },
    { method: 'POST', path: '/api/projects/:id/refine', purpose: 'Refines system prompt by instruction and creates version v2, v3...' },
    { method: 'POST', path: '/api/projects/:id/rollback', purpose: 'Restores any prior project version cleanly' },
    { method: 'POST', path: '/api/projects/:id/evaluate', purpose: 'Auto-generates 10 test cases, scores outputs, and suggests fixes' },
    { method: 'GET', path: '/api/projects/:id/export?lang=...', purpose: 'Streams a runnable ZIP project in 11 programming languages' },
    { method: 'POST', path: '/api/public/:token/chat', purpose: 'Hosted live endpoint for shareable AI links' },
  ];

  return (
    <div className="max-w-4xl space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t.guideTitle}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
          How the full-stack pipeline works, REST backend endpoints, and Android APK packaging instructions.
        </p>
      </div>

      {/* Pipeline Overview */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Server className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Backend API Architecture
          </h2>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          All Gemini model calls, vector embeddings, document extraction, tool execution, rate limiting, and project persistence run strictly on the Node.js/Express backend. The API key stays on the server and is never bundled into client assets or exported projects.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Method</th>
                <th className="py-2.5 pr-4 font-semibold">Endpoint</th>
                <th className="py-2.5 font-semibold">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {endpoints.map((ep) => (
                <tr key={ep.path} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-4 font-mono font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                    {ep.method}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {ep.path}
                  </td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-400">{ep.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Android APK Guide */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Building the Android APK
          </h2>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Wrap the compiled web bundle with Capacitor or export a Kotlin starter project, point it to your deployed Docker/Cloud Run backend URL, and generate a debug or signed release APK in Android Studio:
        </p>
        <pre className="rounded-lg bg-slate-950 text-slate-100 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
          <code>{`npm install\nnpm run build\nnpm install @capacitor/core @capacitor/cli @capacitor/android\nnpx cap init "AI Builder AI" com.habtamu.aibuilderai --web-dir=dist\nnpx cap add android\nnpx cap sync\nnpx cap open android   # Build > Generate Signed Bundle / APK`}</code>
        </pre>
      </div>
    </div>
  );
}

export function AboutView({ uiLang }: { uiLang: UILanguage }) {
  const t = STRINGS[uiLang];
  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t.aboutTitle}
        </h1>
        <p className="text-base font-semibold text-blue-600 dark:text-blue-400">
          {t.credit}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        <p>
          AI Builder AI turns plain-language instructions into working AI systems. Describe what you need, answer up to three smart clarifying questions when helpful, test immediately in Test Lab, evaluate quality with 10 automated test cases, refine with full version rollback, and export runnable projects in 11 programming languages.
        </p>
        <p>
          Honest scope: AI Builder AI configures and orchestrates pretrained Gemini models with structured system prompts, safe tool execution, semantic document retrieval (RAG), CSV statistical summaries, and multimodal vision—rather than training large neural networks from scratch on a mobile device.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.privacyTitle} & Safety Commitments
          </h2>
        </div>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          <li>Refuses requests intended for malware, phishing, fraud, non-consensual deepfakes, or impersonation.</li>
          <li>Adds clear "AI can make mistakes" notices on health, medical, legal, and financial AIs.</li>
          <li>Stores projects and uploaded documents only to run your AIs; you can delete any project or file at any time.</li>
          <li>Zero third-party advertising trackers or hidden telemetry.</li>
        </ul>
      </div>
    </div>
  );
}

export function SharedView({
  token,
  uiLang,
  onExit,
}: {
  token: string;
  uiLang: UILanguage;
  onExit: () => void;
}) {
  const t = STRINGS[uiLang];
  const [info, setInfo] = useState<{
    name: string;
    goal: string;
    ai_type: AIType;
    safety_notes: string[];
    active_version: number;
  } | null>(null);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api
      .getPublicAI(token)
      .then((res) =>
        setInfo({
          name: res.name,
          goal: res.goal,
          ai_type: res.ai_type as AIType,
          safety_notes: res.safety_notes,
          active_version: res.active_version,
        })
      )
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load shared AI.'));
  }, [token]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean || sending) return;
    setSending(true);
    setError('');
    const nextHistory = [...messages];
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setInput('');
    try {
      const res = await api.chatPublicAI(token, clean, nextHistory);
      setMessages((prev) => [...prev, { role: 'model', text: res.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <button
        type="button"
        onClick={onExit}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Studio
      </button>

      {error && !info ? (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-6 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      ) : info ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[520px]">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {AI_TYPE_LABELS[info.ai_type]?.[uiLang] || info.ai_type} · v{info.active_version}
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{info.name}</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">{info.goal}</p>
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
            {messages.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-12">
                Ask {info.name} anything to begin.
              </p>
            ) : (
              messages.map((m, i) => (
                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))
            )}
          </div>

          {error && <div className="px-5 pb-2 text-xs text-red-600 dark:text-red-400">{error}</div>}

          <form onSubmit={send} className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.chatPlaceholder}
              className="flex-1 min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="min-h-[44px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              {t.sendButton}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

export function OnboardingModal({
  uiLang,
  onClose,
}: {
  uiLang: UILanguage;
  onClose: () => void;
}) {
  const t = STRINGS[uiLang];
  const [step, setStep] = useState(0);

  const slides = [
    {
      title: '1. Describe Any AI in Plain Language',
      body: 'Type or speak what you want—like a pharmacy chatbot, document Q&A assistant, CSV sales analyst, or crop leaf detector.',
    },
    {
      title: '2. Test, Evaluate & Refine Instantly',
      body: 'Chat live in Test Lab, run 10 automated evaluation test cases, refine behavior in seconds, and roll back across versions.',
    },
    {
      title: '3. Export Everywhere',
      body: 'Share a live link, copy REST API snippets, or download runnable code ZIPs in Python, TypeScript, Kotlin, Java, Dart, Go, and more.',
    },
  ];

  const current = slides[step];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 space-y-6 shadow-xl">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">{t.appName}</div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{current.title}</h2>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{current.body}</p>
        <div className="text-xs text-slate-500 dark:text-slate-400">{t.credit}</div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            {t.onboardingSkip}
          </button>
          <div className="flex items-center gap-1.5">
            {slides.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === step ? 'w-5 bg-blue-600' : 'w-1.5 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
          {step < slides.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="min-h-[40px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {t.onboardingNext}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {t.onboardingStart}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
