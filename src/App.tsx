import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FolderKanban,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Settings,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError, loadProjectsFromCache } from './api';
import { AboutView, GuideView, OnboardingModal, SettingsView, SharedView } from './components/InfoViews';
import { ProjectsView } from './components/ProjectsView';
import { TemplatesView } from './components/TemplatesView';
import { TestLabWorkspace } from './components/TestLabWorkspace';
import { AI_TYPE_LABELS, STRINGS } from './i18n';
import type {
  AppView,
  ClarifyQuestion,
  ProjectBundle,
  ProjectRecord,
  TemplateItem,
  UILanguage,
} from './types';

type BuilderStage = 'compose' | 'clarify' | 'refused' | 'building' | 'workspace';

const EXAMPLE_PROMPTS: Array<{ en: string; am: string; text: string }> = [
  {
    en: 'Pharmacy Customer Chatbot',
    am: 'የፋርማሲ ደንበኛ ቻትቦት',
    text: 'Build me a friendly chatbot for my pharmacy that answers opening hours and medicine availability in English and Amharic.',
  },
  {
    en: 'Ripe Tomato Detector (Vision)',
    am: 'የቲማቲም ብስለት መለያ (ምስል)',
    text: 'Make an image AI that detects whether tomatoes in photos are ripe, unripe, or spoiled with harvest tips.',
  },
  {
    en: 'PDF Study Assistant (RAG)',
    am: 'የPDF ጥናት ረዳት',
    text: 'Build a document Q&A AI that answers questions strictly from uploaded biology PDF notes and cites the source file.',
  },
  {
    en: 'Sales CSV Data Analyst',
    am: 'የሽያጭ CSV ተንታኝ',
    text: 'Create a data analyst AI for my shop sales CSV that calculates totals, identifies top products, and plots trends.',
  },
];

export default function App() {
  const [uiLang, setUiLang] = useState<UILanguage>(() => {
    try {
      return localStorage.getItem('ai_builder_lang') === 'am' ? 'am' : 'en';
    } catch {
      return 'en';
    }
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('ai_builder_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ai_builder_privacy') === 'true';
    } catch {
      return false;
    }
  });

  const [view, setView] = useState<AppView>('builder');
  const [sharedToken, setSharedToken] = useState<string>('');
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Builder state
  const [stage, setStage] = useState<BuilderStage>('compose');
  const [instruction, setInstruction] = useState('');
  const [listening, setListening] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [builderError, setBuilderError] = useState('');
  const [questions, setQuestions] = useState<ClarifyQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [refusalReason, setRefusalReason] = useState('');
  const [buildStep, setBuildStep] = useState(0);
  const [activeBundle, setActiveBundle] = useState<ProjectBundle | null>(null);

  // Catalog & Projects
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [buildingTemplateId, setBuildingTemplateId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>(() => loadProjectsFromCache());
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);

  const t = STRINGS[uiLang];

  // Sync theme on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('ai_builder_theme', theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('ai_builder_lang', uiLang);
    } catch {
      // Ignore
    }
  }, [uiLang]);

  useEffect(() => {
    try {
      localStorage.setItem('ai_builder_privacy', String(privacyMode));
    } catch {
      // Ignore
    }
  }, [privacyMode]);

  // Listen to online/offline events & URL hash share links
  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const checkHash = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#share=')) {
        const token = hash.slice('#share='.length).trim();
        if (token) {
          setSharedToken(token);
          setView('shared');
        }
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('hashchange', checkHash);
    };
  }, []);

  // Load templates & projects
  useEffect(() => {
    api
      .getTemplates()
      .then((res) => setTemplates(res.templates))
      .catch(() => {
        // Offline or unreachable
      });

    refreshProjects();
  }, []);

  const refreshProjects = async () => {
    setProjectsLoading(true);
    try {
      const list = await api.listProjects();
      setProjects(list);
      setOffline(false);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NETWORK_ERROR') {
        setOffline(true);
      }
      setProjects(loadProjectsFromCache());
    } finally {
      setProjectsLoading(false);
    }
  };

  const resetBuilder = () => {
    setView('builder');
    setStage('compose');
    setInstruction('');
    setAnswers({});
    setQuestions([]);
    setBuilderError('');
    setRefusalReason('');
    setActiveBundle(null);
  };

  const runSpecAndBuild = async (inst: string, clarifyAnswers?: Record<string, string>) => {
    const clean = inst.trim();
    if (!clean) return;

    setPlanning(true);
    setBuilderError('');
    setRefusalReason('');

    try {
      const specRes = await api.createSpec({
        instruction: clean,
        language: uiLang,
        answers: clarifyAnswers,
      });

      if (specRes.status === 'refused') {
        setRefusalReason(specRes.refusal_reason || 'This request cannot be built safely.');
        setStage('refused');
        return;
      }

      if (specRes.status === 'needs_clarification' && specRes.questions?.length) {
        setQuestions(specRes.questions);
        setAnswers({});
        setStage('clarify');
        return;
      }

      if (!specRes.spec) {
        throw new Error('Could not generate a valid AI specification.');
      }

      setStage('building');
      setBuildStep(1);
      await new Promise((r) => setTimeout(r, 260));
      setBuildStep(2);

      const built = await api.buildProject(specRes.spec);
      setBuildStep(3);
      await new Promise((r) => setTimeout(r, 220));

      const bundle: ProjectBundle = {
        project: built.project,
        versions: built.versions,
        documents: [],
        evaluations: [],
        datasetSummary: [],
        snippets: built.snippets,
      };
      setActiveBundle(bundle);
      setStage('workspace');
      refreshProjects();
    } catch (err) {
      setBuilderError(err instanceof Error ? err.message : 'Something went wrong while building your AI.');
      setStage('compose');
    } finally {
      setPlanning(false);
    }
  };

  const handleTemplateLaunch = async (tpl: TemplateItem) => {
    setBuildingTemplateId(tpl.id);
    setInstruction(tpl.instruction);
    setView('builder');
    await runSpecAndBuild(tpl.instruction);
    setBuildingTemplateId(null);
  };

  const handleOpenProject = async (id: string) => {
    setBuilderError('');
    try {
      const bundle = await api.getProject(id);
      setActiveBundle(bundle);
      setView('builder');
      setStage('workspace');
    } catch (err) {
      const cached = projects.find((p) => p.id === id);
      if (cached) {
        setActiveBundle({
          project: cached,
          versions: [],
          documents: [],
          evaluations: [],
          datasetSummary: [],
          snippets: {},
        });
        setView('builder');
        setStage('workspace');
      } else {
        setBuilderError(err instanceof Error ? err.message : 'Could not open project.');
      }
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await api.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (activeBundle?.project.id === id) {
        resetBuilder();
      }
    } catch {
      // Ignore
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setBuilderError('Voice input is not supported in this browser. Please type your instruction.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = uiLang === 'am' ? 'am-ET' : 'en-US';
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const text = event.results?.[0]?.[0]?.transcript || '';
      if (text) setInstruction((prev) => (prev ? `${prev} ${text}` : text));
    };
    rec.start();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 pb-20 md:pb-0">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => {
              setView('builder');
              if (stage !== 'workspace') setStage('compose');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            {t.appName}
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'builder', label: t.navBuilder },
                { id: 'templates', label: t.navTemplates },
                { id: 'projects', label: t.navProjects },
                { id: 'settings', label: t.navSettings },
                { id: 'about', label: t.navAbout },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  if (item.id === 'projects') refreshProjects();
                }}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                  view === item.id
                    ? 'text-blue-600 dark:text-blue-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={resetBuilder}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.newAiCta}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {view === 'shared' && sharedToken && (
          <SharedView
            token={sharedToken}
            uiLang={uiLang}
            onExit={() => {
              window.location.hash = '';
              setSharedToken('');
              setView('builder');
            }}
          />
        )}

        {view === 'templates' && (
          <TemplatesView
            templates={templates}
            uiLang={uiLang}
            buildingTemplateId={buildingTemplateId}
            onUseTemplate={handleTemplateLaunch}
          />
        )}

        {view === 'projects' && (
          <ProjectsView
            projects={projects}
            uiLang={uiLang}
            offline={offline}
            loading={projectsLoading}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            onGoToBuilder={resetBuilder}
          />
        )}

        {view === 'settings' && (
          <SettingsView
            uiLang={uiLang}
            onSetUiLang={setUiLang}
            theme={theme}
            onSetTheme={setTheme}
            privacyMode={privacyMode}
            onSetPrivacyMode={setPrivacyMode}
            onReplayOnboarding={() => setShowOnboarding(true)}
          />
        )}

        {view === 'guide' && <GuideView uiLang={uiLang} />}

        {view === 'about' && <AboutView uiLang={uiLang} />}

        {view === 'builder' && (
          <>
            {stage === 'workspace' && activeBundle ? (
              <TestLabWorkspace
                bundle={activeBundle}
                uiLang={uiLang}
                onBundleChange={(next) => {
                  setActiveBundle(next);
                  setProjects((prev) =>
                    prev.map((p) => (p.id === next.project.id ? next.project : p))
                  );
                }}
                onBackToBuilder={() => setStage('compose')}
                onOpenShared={(token) => {
                  setSharedToken(token);
                  setView('shared');
                }}
              />
            ) : stage === 'clarify' ? (
              <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {t.clarifyTitle}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400">{t.clarifySubtitle}</p>
                </div>

                <div className="space-y-5">
                  {questions.map((q, idx) => (
                    <div key={q.id} className="space-y-2.5">
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {idx + 1}. {q.question}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {q.options.map((opt) => {
                          const selected = answers[q.id] === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                              className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors ${
                                selected
                                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={answers[q.id] || ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder={t.clarifyCustomPlaceholder}
                        className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setStage('compose')}
                    className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    {t.clarifyBack}
                  </button>
                  <button
                    type="button"
                    onClick={() => runSpecAndBuild(instruction, answers)}
                    disabled={planning}
                    className="min-h-[44px] px-6 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2"
                  >
                    {planning && <Loader2 className="w-4 h-4 animate-spin" />}
                    {t.clarifyContinue}
                  </button>
                </div>
              </div>
            ) : stage === 'refused' ? (
              <div className="max-w-xl mx-auto rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 p-7 space-y-4">
                <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
                  <ShieldAlert className="w-5 h-5 shrink-0" />
                  <h2 className="text-lg font-bold">{t.refusalTitle}</h2>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {refusalReason}
                </p>
                <button
                  type="button"
                  onClick={() => setStage('compose')}
                  className="min-h-[44px] px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                >
                  {t.refusalAction}
                </button>
              </div>
            ) : stage === 'building' ? (
              <div className="max-w-lg mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 space-y-5">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t.pipelineTitle}</h2>
                <div className="space-y-3.5">
                  {[
                    { step: 1, label: t.stepUnderstand },
                    { step: 2, label: t.stepDesign },
                    { step: 3, label: t.stepProvision },
                  ].map((item) => {
                    const done = buildStep > item.step;
                    const active = buildStep === item.step;
                    return (
                      <div key={item.step} className="flex items-center gap-3 text-sm">
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : active ? (
                          <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                        ) : (
                          <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" />
                        )}
                        <span
                          className={
                            done || active
                              ? 'text-slate-900 dark:text-slate-100 font-medium'
                              : 'text-slate-400 dark:text-slate-500'
                          }
                        >
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Compose Hero + Studio Overview */
              <div className="space-y-12">
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  <div className="lg:col-span-7 space-y-5">
                    <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {t.credit}
                    </div>
                    <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.15] text-balance">
                      {t.heroTitle}
                    </h1>
                    <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                      {t.heroSubtitle}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => setView('templates')}
                        className="font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1"
                      >
                        {t.templatesTitle}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setView('guide')}
                        className="font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        {t.guideTitle}
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setShowOnboarding(true)}
                        className="font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        {t.replayTour}
                      </button>
                    </div>
                  </div>

                  {/* Builder Composer Card */}
                  <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                    <label
                      htmlFor="ai-instruction"
                      className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {t.instructionLabel}
                    </label>
                    <textarea
                      id="ai-instruction"
                      rows={5}
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      placeholder={t.instructionPlaceholder}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                    />

                    {builderError && (
                      <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{builderError}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={toggleVoiceInput}
                        className={`min-h-[44px] px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors shrink-0 ${
                          listening
                            ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-600'
                            : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        {listening ? t.voiceListening : t.voiceListen}
                      </button>

                      <button
                        type="button"
                        onClick={() => runSpecAndBuild(instruction)}
                        disabled={planning || !instruction.trim()}
                        className="flex-1 min-h-[44px] px-5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        {planning ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        {planning ? t.buildingButton : t.buildButton}
                      </button>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {t.examplesHeading}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {EXAMPLE_PROMPTS.map((ex) => (
                          <button
                            key={ex.en}
                            type="button"
                            onClick={() => setInstruction(ex.text)}
                            className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors truncate"
                          >
                            {uiLang === 'am' ? ex.am : ex.en}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Supported AI Architectures Strip */}
                <section className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    8 Supported AI Architectures
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {(Object.keys(AI_TYPE_LABELS) as Array<keyof typeof AI_TYPE_LABELS>).map((key) => (
                      <div
                        key={key}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1"
                      >
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {AI_TYPE_LABELS[key][uiLang]}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {key}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 py-5 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div>
            <strong className="font-semibold text-slate-700 dark:text-slate-300">{t.appName}</strong>
            {' · '}
            {t.credit}
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setView('guide')}
              className="hover:text-slate-900 dark:hover:text-slate-100"
            >
              {t.navGuide}
            </button>
            <button
              type="button"
              onClick={() => setView('about')}
              className="hover:text-slate-900 dark:hover:text-slate-100"
            >
              {t.privacyTitle}
            </button>
            <span>AI can make mistakes. Verify important information.</span>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Nav (under 15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4"
      >
        {(
          [
            { id: 'builder', label: t.navBuilder, icon: Sparkles },
            { id: 'templates', label: t.navTemplates, icon: Layers },
            { id: 'projects', label: t.navProjects, icon: FolderKanban },
            { id: 'settings', label: t.navSettings, icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                if (item.id === 'projects') refreshProjects();
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {showOnboarding && (
        <OnboardingModal uiLang={uiLang} onClose={() => setShowOnboarding(false)} />
      )}
    </div>
  );
}
