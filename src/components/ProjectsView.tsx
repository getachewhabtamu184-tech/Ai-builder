import { ArrowRight, Search, Trash2, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { AI_TYPE_LABELS, STRINGS } from '../i18n';
import type { ProjectRecord, UILanguage } from '../types';

interface ProjectsViewProps {
  projects: ProjectRecord[];
  uiLang: UILanguage;
  offline: boolean;
  loading: boolean;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onGoToBuilder: () => void;
}

export function ProjectsView({
  projects,
  uiLang,
  offline,
  loading,
  onOpenProject,
  onDeleteProject,
  onGoToBuilder,
}: ProjectsViewProps) {
  const t = STRINGS[uiLang];
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.goal.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.projectsTitle}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
            {t.projectsSubtitle}
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.projectsSearch}
            className="w-full min-h-[44px] pl-10 pr-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {offline && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 flex items-center gap-3 text-xs text-amber-900 dark:text-amber-200">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{t.offlineNotice}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {t.projectsEmpty}
          </p>
          <button
            type="button"
            onClick={onGoToBuilder}
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
          >
            {t.newAiCta}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((proj) => (
            <div
              key={proj.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{AI_TYPE_LABELS[proj.ai_type]?.[uiLang] || proj.ai_type}</span>
                  <span className="font-mono tabular-nums">v{proj.active_version}</span>
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {proj.name}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                  {proj.goal}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onOpenProject(proj.id)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {t.openInLab}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>

                {confirmDeleteId === proj.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        onDeleteProject(proj.id);
                      }}
                      className="min-h-[36px] px-2.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[36px] px-2.5 rounded-md text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(proj.id)}
                    aria-label={`${t.deleteProject} ${proj.name}`}
                    className="min-h-[40px] min-w-[40px] rounded-lg text-slate-400 hover:text-red-600 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
