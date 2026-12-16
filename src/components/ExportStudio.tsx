import { Check, Code2, Copy, Download, ExternalLink, FileCode2, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { STRINGS } from '../i18n';
import type { ExportLanguageOption, ProjectRecord, UILanguage } from '../types';

interface ExportStudioProps {
  project: ProjectRecord;
  snippets: Record<string, string>;
  uiLang: UILanguage;
  onOpenShared: (token: string) => void;
}

const FALLBACK_LANGUAGES: ExportLanguageOption[] = [
  { id: 'python', label: 'Python (FastAPI)', runtime: 'Python 3.11+ / FastAPI' },
  { id: 'node', label: 'JavaScript (Node.js)', runtime: 'Node.js 20+ HTTP server' },
  { id: 'typescript', label: 'TypeScript', runtime: 'Node.js 20+ / tsx CLI' },
  { id: 'kotlin', label: 'Kotlin (Android / JVM)', runtime: 'JDK 17 / Gradle' },
  { id: 'java', label: 'Java', runtime: 'JDK 17 / Maven' },
  { id: 'dart', label: 'Dart (Flutter)', runtime: 'Dart 3.3+' },
  { id: 'cpp', label: 'C++ (Inference / CLI)', runtime: 'C++17 / CMake / libcurl' },
  { id: 'csharp', label: 'C# (.NET 8)', runtime: '.NET 8 Console' },
  { id: 'php', label: 'PHP 8', runtime: 'PHP 8+ / cURL' },
  { id: 'go', label: 'Go', runtime: 'Go 1.21+' },
  { id: 'sql', label: 'SQL (Data Schema)', runtime: 'PostgreSQL / SQLite' },
];

export function ExportStudio({ project, snippets, uiLang, onOpenShared }: ExportStudioProps) {
  const t = STRINGS[uiLang];
  const [languages, setLanguages] = useState<ExportLanguageOption[]>(FALLBACK_LANGUAGES);
  const [selectedLang, setSelectedLang] = useState<string>('python');
  const [previewFiles, setPreviewFiles] = useState<Record<string, string>>({});
  const [activeFile, setActiveFile] = useState<string>('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [snippetTab, setSnippetTab] = useState<'curl' | 'python' | 'javascript' | 'kotlin'>('curl');
  const [copiedKey, setCopiedKey] = useState<string>('');

  const shareUrl = `${window.location.origin}/#share=${project.share_token}`;

  useEffect(() => {
    api
      .getExportLanguages()
      .then((res) => {
        if (res.languages?.length) setLanguages(res.languages);
      })
      .catch(() => {
        // Keep fallback list
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingPreview(true);
    setPreviewError('');
    api
      .previewExport(project.id, selectedLang)
      .then((res) => {
        if (cancelled) return;
        setPreviewFiles(res.files);
        const keys = Object.keys(res.files);
        setActiveFile(keys[0] || '');
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(err instanceof Error ? err.message : 'Could not load code preview.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project.id, project.active_version, selectedLang]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const fileNames = Object.keys(previewFiles);
  const zipUrl = api.getExportZipUrl(project.id, selectedLang);

  return (
    <div className="space-y-8">
      {/* Shareable link + REST API Snippets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.exportShareTitle}
            </h3>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Share this live hosted endpoint with teammates or embed it directly via the REST API.
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5">
            <span className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate flex-1">
              {shareUrl}
            </span>
            <button
              type="button"
              onClick={() => copyText('shareUrl', shareUrl)}
              className="min-h-[36px] px-2.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {copiedKey === 'shareUrl' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'shareUrl' ? t.exportCopied : t.exportCopy}
            </button>
          </div>
          <button
            type="button"
            onClick={() => onOpenShared(project.share_token)}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <ExternalLink className="w-4 h-4" />
            Open Live Hosted View
          </button>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Code2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.exportSnippetsTitle}
              </h3>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(['curl', 'python', 'javascript', 'kotlin'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSnippetTab(tab)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    snippetTab === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab === 'curl' ? 'cURL' : tab === 'javascript' ? 'JavaScript' : tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-4">
            <button
              type="button"
              onClick={() => copyText('snippet', snippets[snippetTab] || '')}
              className="absolute top-3 right-3 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedKey === 'snippet' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'snippet' ? t.exportCopied : t.exportCopy}
            </button>
            <pre className="text-xs font-mono leading-relaxed overflow-x-auto pr-20">
              <code>{snippets[snippetTab] || ''}</code>
            </pre>
          </div>
        </div>
      </div>

      {/* Multi-language source code export */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <FileCode2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.exportCodeTitle}
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Includes <code className="text-xs">system_prompt.txt</code>, <code className="text-xs">.env.example</code>, build files, and a README with run steps.
            </p>
          </div>
          <a
            href={zipUrl}
            download
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {t.exportDownloadZip} ({languages.find((l) => l.id === selectedLang)?.label || selectedLang})
          </a>
        </div>

        {/* 11-Language Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {languages.map((lang) => {
            const active = selectedLang === lang.id;
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => setSelectedLang(lang.id)}
                className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="text-xs font-semibold truncate">{lang.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {lang.runtime}
                </div>
              </button>
            );
          })}
        </div>

        {/* File Tabs + Code Viewer */}
        {previewError ? (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
            {previewError}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
              {fileNames.map((fname) => (
                <button
                  key={fname}
                  type="button"
                  onClick={() => setActiveFile(fname)}
                  className={`px-3 py-1.5 rounded-md text-xs font-mono transition-colors whitespace-nowrap shrink-0 ${
                    activeFile === fname
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {fname}
                </button>
              ))}
            </div>
            <div className="relative bg-slate-950 text-slate-100 p-4 max-h-[380px] overflow-auto">
              {loadingPreview ? (
                <div className="text-xs font-mono text-slate-400 py-8 text-center">Loading generated project files...</div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => copyText('codefile', previewFiles[activeFile] || '')}
                    className="sticky top-0 float-right px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5"
                  >
                    {copiedKey === 'codefile' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'codefile' ? t.exportCopied : t.exportCopy}
                  </button>
                  <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
                    <code>{previewFiles[activeFile] || ''}</code>
                  </pre>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
