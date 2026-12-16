import { ArrowRight, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { AI_TYPE_LABELS, STRINGS } from '../i18n';
import type { TemplateItem, UILanguage } from '../types';

interface TemplatesViewProps {
  templates: TemplateItem[];
  uiLang: UILanguage;
  buildingTemplateId: string | null;
  onUseTemplate: (tpl: TemplateItem) => void;
}

export function TemplatesView({
  templates,
  uiLang,
  buildingTemplateId,
  onUseTemplate,
}: TemplatesViewProps) {
  const t = STRINGS[uiLang];
  const [filter, setFilter] = useState<'all' | 'assistants' | 'data_docs' | 'vision_classifiers'>('all');

  const filtered = templates.filter((item) => filter === 'all' || item.category === filter);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.templatesTitle}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
            {t.templatesSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 overflow-x-auto self-start">
          {(
            [
              { id: 'all', label: t.filterAll },
              { id: 'assistants', label: t.filterAssistants },
              { id: 'data_docs', label: t.filterDataDocs },
              { id: 'vision_classifiers', label: t.filterVision },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((tpl) => {
          const isBuilding = buildingTemplateId === tpl.id;
          return (
            <div
              key={tpl.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {AI_TYPE_LABELS[tpl.ai_type]?.[uiLang] || tpl.ai_type}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {uiLang === 'am' ? tpl.title_am : tpl.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {uiLang === 'am' ? tpl.description_am : tpl.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onUseTemplate(tpl)}
                disabled={Boolean(buildingTemplateId)}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-blue-600 hover:text-blue-600 dark:hover:border-blue-500 dark:hover:text-blue-400 disabled:opacity-50 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isBuilding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t.buildingButton}
                  </>
                ) : (
                  <>
                    {t.useTemplate}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
