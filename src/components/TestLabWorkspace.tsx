import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../api';
import { AI_TYPE_LABELS, STRINGS } from '../i18n';
import type {
  AgentStep,
  ChartPayload,
  ChatTurn,
  EvalResponse,
  ProjectBundle,
  RunResult,
  UILanguage,
} from '../types';
import { ExportStudio } from './ExportStudio';
import { SvgChart } from './SvgChart';

interface MessageItem {
  role: 'user' | 'model';
  text: string;
  sources?: string[];
  steps?: AgentStep[];
  chart?: ChartPayload;
  classification?: { label?: string; confidence?: number; reason?: string; warning?: string };
}

interface TestLabWorkspaceProps {
  bundle: ProjectBundle;
  uiLang: UILanguage;
  onBundleChange: (next: ProjectBundle) => void;
  onBackToBuilder: () => void;
  onOpenShared: (token: string) => void;
}

export function TestLabWorkspace({
  bundle,
  uiLang,
  onBundleChange,
  onBackToBuilder,
  onOpenShared,
}: TestLabWorkspaceProps) {
  const t = STRINGS[uiLang];
  const { project, versions, documents, evaluations, datasetSummary, snippets } = bundle;

  const [activeTab, setActiveTab] = useState<'lab' | 'export' | 'spec'>('lab');
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [inputMsg, setInputMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');

  // Refine & Rollback
  const [refineInput, setRefineInput] = useState('');
  const [refining, setRefining] = useState(false);
  const [refineMsg, setRefineMsg] = useState('');
  const [showVersions, setShowVersions] = useState(false);

  // Documents & Images
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docError, setDocError] = useState('');
  const [selectedImagePreview, setSelectedImagePreview] = useState<string>('');
  const [imageResult, setImageResult] = useState<RunResult | null>(null);
  const [classifyingImage, setClassifyingImage] = useState(false);

  // Evaluate
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState('');
  const [latestEval, setLatestEval] = useState<EvalResponse | null>(evaluations[0] || null);
  const [expandedEvalCases, setExpandedEvalCases] = useState(false);

  // Voice
  const [listening, setListening] = useState(false);
  const docInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const needsDocs = ['rag', 'data_analyst', 'agent'].includes(project.ai_type);
  const isImageClassifier = project.ai_type === 'image_classifier';
  const isTextClassifier = project.ai_type === 'text_classifier';
  const isVoice = project.ai_type === 'voice_assistant';

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = uiLang === 'am' ? 'am-ET' : 'en-US';
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setChatError('Voice recognition is not supported in this browser.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = uiLang === 'am' ? 'am-ET' : 'en-US';
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInputMsg((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.start();
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = inputMsg.trim();
    if (!clean || sending) return;

    setChatError('');
    setSending(true);
    const history: ChatTurn[] = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setInputMsg('');

    try {
      const res = await api.testAI(project.id, clean, history);
      const replyItem: MessageItem = {
        role: 'model',
        text: res.reply,
        sources: res.sources,
        steps: res.data?.steps,
        chart: res.data?.chart,
        classification:
          res.data?.label !== undefined
            ? {
                label: res.data.label,
                confidence: res.data.confidence,
                reason: res.data.reason,
                warning: res.data.warning,
              }
            : undefined,
      };
      setMessages((prev) => [...prev, replyItem]);
      if (isVoice) speakText(res.reply);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to run test.');
    } finally {
      setSending(false);
    }
  };

  const handleRefine = async (instructionOverride?: string) => {
    const inst = (instructionOverride ?? refineInput).trim();
    if (!inst || refining) return;
    setRefining(true);
    setRefineMsg('');
    try {
      const res = await api.refineProject(project.id, inst);
      onBundleChange({
        ...bundle,
        project: res.project,
        versions: res.versions,
      });
      if (!instructionOverride) setRefineInput('');
      setRefineMsg(`Updated to v${res.project.active_version}: ${res.version.change_summary}`);
    } catch (err) {
      setRefineMsg(err instanceof Error ? err.message : 'Refinement failed.');
    } finally {
      setRefining(false);
    }
  };

  const handleRollback = async (versionNum: number) => {
    setRefining(true);
    setRefineMsg('');
    try {
      const res = await api.rollbackProject(project.id, versionNum);
      onBundleChange({
        ...bundle,
        project: res.project,
        versions: res.versions,
      });
      setRefineMsg(`Restored v${versionNum} as v${res.project.active_version}`);
    } catch (err) {
      setRefineMsg(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setRefining(false);
    }
  };

  const handleDocUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingDoc(true);
    setDocError('');
    try {
      const res = await api.uploadDocument(project.id, file);
      onBundleChange({
        ...bundle,
        documents: [...documents, res.document],
        datasetSummary: res.datasetSummary,
      });
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Could not upload file.');
    } finally {
      setUploadingDoc(false);
      if (docInputRef.current) docInputRef.current.value = '';
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      const res = await api.deleteDocument(project.id, docId);
      onBundleChange({
        ...bundle,
        documents: documents.filter((d) => d.id !== docId),
        datasetSummary: res.datasetSummary,
      });
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Could not delete document.');
    }
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setClassifyingImage(true);
    setDocError('');
    setSelectedImagePreview(URL.createObjectURL(file));
    try {
      const res = await api.testImage(project.id, file);
      setImageResult(res);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Image classification failed.');
    } finally {
      setClassifyingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleEvaluate = async () => {
    if (evaluating) return;
    setEvaluating(true);
    setEvalError('');
    try {
      const res = await api.evaluateProject(project.id);
      setLatestEval(res);
      setExpandedEvalCases(true);
      onBundleChange({
        ...bundle,
        evaluations: [res, ...evaluations],
      });
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 min-w-0">
          <button
            type="button"
            onClick={onBackToBuilder}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.navBuilder}
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            {project.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{AI_TYPE_LABELS[project.ai_type]?.[uiLang] || project.ai_type}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-mono">v{project.active_version}</span>
            <span aria-hidden="true">·</span>
            <span>{project.spec.languages.join(', ')}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start md:self-auto">
          {(
            [
              { id: 'lab', label: t.tabTestLab },
              { id: 'export', label: t.tabExport },
              { id: 'spec', label: t.tabSpec },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Safety / Medical / Legal / Financial Note */}
      {project.spec.safety_notes?.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong className="font-semibold">{t.disclaimerPrefix}</strong> {project.spec.safety_notes.join(' ')}
          </p>
        </div>
      )}

      {activeTab === 'export' && (
        <ExportStudio
          project={project}
          snippets={snippets}
          uiLang={uiLang}
          onOpenShared={onOpenShared}
        />
      )}

      {activeTab === 'spec' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Compiled System Prompt (v{project.active_version})
            </h3>
            <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {project.system_prompt}
            </pre>
          </div>
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Structured AI Spec (JSON)
            </h3>
            <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
              <code>{JSON.stringify(project.spec, null, 2)}</code>
            </pre>
          </div>
        </div>
      )}

      {activeTab === 'lab' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Interactive Runner */}
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[540px]">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isImageClassifier ? 'Vision Image Classifier' : isTextClassifier ? 'Text Classifier Tester' : t.tabTestLab}
              </div>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  {t.clearChat}
                </button>
              )}
            </div>

            {isImageClassifier ? (
              <div className="p-6 space-y-6 flex-1">
                <div className="text-sm text-slate-600 dark:text-slate-400">
                  Allowed labels: <span className="font-mono text-slate-900 dark:text-slate-100">{(project.config.labels || []).join(', ')}</span>
                </div>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={classifyingImage}
                  className="w-full min-h-[160px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50/60 dark:bg-slate-950/60 p-6 flex flex-col items-center justify-center gap-3 transition-colors"
                >
                  {classifyingImage ? (
                    <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
                  ) : (
                    <ImageIcon className="w-7 h-7 text-slate-400" />
                  )}
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {classifyingImage ? 'Analyzing image...' : t.uploadImageButton}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    JPEG, PNG, WebP, or GIF up to 12 MB
                  </span>
                </button>

                {docError && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                    {docError}
                  </div>
                )}

                {(selectedImagePreview || imageResult) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start pt-2">
                    {selectedImagePreview && (
                      <img
                        src={selectedImagePreview}
                        alt="Uploaded test subject"
                        className="w-full max-h-64 object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950"
                      />
                    )}
                    {imageResult && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
                        <div className="text-xs text-slate-500 dark:text-slate-400">Predicted Class</div>
                        <div className="text-xl font-bold text-slate-900 dark:text-slate-100">
                          {imageResult.data?.label || 'Unknown'}
                        </div>
                        {typeof imageResult.data?.confidence === 'number' && (
                          <div className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400">
                            Confidence: {Math.round(imageResult.data.confidence * 100)}%
                          </div>
                        )}
                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-1">
                          {imageResult.data?.reason || imageResult.reply}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex items-start gap-3">
                  <Cpu className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    On-device TFLite ready: Export to Kotlin or C++ in the Export tab and bundle your quantized <code className="font-mono">.tflite</code> model under <code className="font-mono">app/src/main/assets/models/</code> for offline mobile inference.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[480px]">
                  {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {project.goal}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                        {needsDocs && documents.length === 0
                          ? 'Upload a document or CSV file on the right, then send a test message below.'
                          : isTextClassifier
                            ? `Paste sample text to classify into: ${(project.config.labels || []).join(', ')}`
                            : 'Send a message below to test how your AI behaves.'}
                      </p>
                    </div>
                  ) : (
                    messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                            m.role === 'user'
                              ? 'bg-blue-600 text-white'
                              : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          <div className="whitespace-pre-wrap">{m.text}</div>

                          {m.classification && (
                            <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              Label: <strong className="text-slate-900 dark:text-slate-100">{m.classification.label}</strong>
                              {typeof m.classification.confidence === 'number' &&
                                ` · ${Math.round(m.classification.confidence * 100)}%`}
                            </div>
                          )}

                          {m.steps && m.steps.length > 0 && (
                            <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                <Wrench className="w-3 h-3" />
                                Tool calls
                              </div>
                              {m.steps.map((s, sIdx) => (
                                <div key={sIdx} className="text-xs font-mono text-slate-600 dark:text-slate-400">
                                  {s.tool}({s.input}) → {s.result}
                                </div>
                              ))}
                            </div>
                          )}

                          {m.sources && m.sources.length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                              Sources: {m.sources.join(', ')}
                            </div>
                          )}

                          {m.chart && <SvgChart chart={m.chart} />}

                          {m.role === 'model' && (
                            <div className="mt-2 flex justify-end">
                              <button
                                type="button"
                                onClick={() => speakText(m.text)}
                                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                              >
                                <Volume2 className="w-3 h-3" />
                                {t.speakReply}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  {sending && (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Generating response...
                    </div>
                  )}
                </div>

                {chatError && (
                  <div className="mx-5 mb-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {chatError}
                  </div>
                )}

                <form
                  onSubmit={handleSend}
                  className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={toggleMic}
                    aria-label={t.voiceListen}
                    className={`min-h-[44px] min-w-[44px] rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                      listening
                        ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-600'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <input
                    type="text"
                    value={inputMsg}
                    onChange={(e) => setInputMsg(e.target.value)}
                    placeholder={t.chatPlaceholder}
                    className="flex-1 min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={sending || !inputMsg.trim()}
                    className="min-h-[44px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">{t.sendButton}</span>
                  </button>
                </form>
              </>
            )}
          </div>

          {/* Right Rail: Documents/CSV + Refine + Versioning + Evaluate */}
          <div className="lg:col-span-4 space-y-5">
            {needsDocs && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {project.ai_type === 'data_analyst' ? 'CSV Datasets' : 'Knowledge Documents'}
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">{documents.length} files</span>
                </div>

                <input
                  ref={docInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json,.log"
                  className="hidden"
                  onChange={(e) => handleDocUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  disabled={uploadingDoc}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors"
                >
                  {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploadingDoc ? 'Indexing...' : t.uploadDocButton}
                </button>

                {docError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{docError}</p>
                )}

                {documents.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {documents.map((doc) => (
                      <div key={doc.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                              {doc.filename}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {doc.chunk_count > 0 ? `${doc.chunk_count} chunks` : `${Math.round(doc.size_bytes / 1024)} KB`}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(doc.id)}
                          aria-label={`Delete ${doc.filename}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {datasetSummary.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    {datasetSummary.map((ds) => (
                      <div key={ds.filename} className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {ds.filename}: {ds.rowCount} rows · {ds.columns.length} columns
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Refine + Version History */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Refine & Versions
                </h3>
                <button
                  type="button"
                  onClick={() => setShowVersions((s) => !s)}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 inline-flex items-center gap-1"
                >
                  <History className="w-3.5 h-3.5" />
                  v{project.active_version} ({versions.length})
                  {showVersions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              <textarea
                rows={2}
                value={refineInput}
                onChange={(e) => setRefineInput(e.target.value)}
                placeholder={t.refinePlaceholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => handleRefine()}
                disabled={refining || !refineInput.trim()}
                className="w-full min-h-[44px] px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 text-xs font-semibold transition-colors flex items-center justify-center gap-2"
              >
                {refining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {refining ? t.refiningButton : t.refineButton}
              </button>

              {refineMsg && (
                <p className="text-xs text-slate-600 dark:text-slate-400">{refineMsg}</p>
              )}

              {showVersions && versions.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 max-h-48 overflow-y-auto">
                  {versions.map((v) => (
                    <div key={v.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          v{v.version}
                        </span>{' '}
                        <span className="text-slate-500 dark:text-slate-400 truncate">
                          · {v.change_summary}
                        </span>
                      </div>
                      {v.version !== project.active_version && (
                        <button
                          type="button"
                          onClick={() => handleRollback(v.version)}
                          className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {t.rollbackButton}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Evaluate 10 Auto-Generated Cases */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Quality Evaluation
                </h3>
                {latestEval && (
                  <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {latestEval.score}% ({latestEval.passed}/{latestEval.total})
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleEvaluate}
                disabled={evaluating}
                className="w-full min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors flex items-center justify-center gap-2"
              >
                {evaluating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />}
                {evaluating ? t.evaluatingButton : t.evaluateButton}
              </button>

              {evalError && <p className="text-xs text-red-600 dark:text-red-400">{evalError}</p>}

              {latestEval && (
                <div className="space-y-3 pt-1">
                  {latestEval.suggestions.length > 0 && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Improvement Suggestions
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                        {latestEval.suggestions.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => handleRefine(latestEval.suggestions.join(' '))}
                        disabled={refining}
                        className="w-full min-h-[38px] px-3 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
                      >
                        {t.evalApplySuggestions}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setExpandedEvalCases((x) => !x)}
                    className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-1"
                  >
                    {expandedEvalCases ? 'Hide' : 'Show'} {latestEval.cases.length} test cases
                    {expandedEvalCases ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {expandedEvalCases && (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {latestEval.cases.map((c, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {idx + 1}. {c.input}
                            </span>
                            {c.passed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">{c.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
