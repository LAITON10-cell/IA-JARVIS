import { ArrowUpRight, Plus } from 'lucide-react';
import type { AssistantProfile } from '../types';
import { BrandMark } from './BrandMark';

interface EmptyStateProps {
  assistants: AssistantProfile[];
  activeAssistant: AssistantProfile;
  onSelectAssistant: (assistantId: string) => void;
  onSelectPrompt: (prompt: string, enableWebSearch?: boolean) => void;
  onOpenCreateAssistant: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Buenos días.';
  if (hour >= 12 && hour < 19) return 'Buenas tardes.';
  return 'Buenas noches.';
}

export function EmptyState({
  assistants,
  activeAssistant,
  onSelectAssistant,
  onSelectPrompt,
  onOpenCreateAssistant,
}: EmptyStateProps) {
  const greeting = getGreeting();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 py-10 sm:px-8">
      <div className="mb-8">
        <div className="mb-5 inline-flex items-center gap-2.5">
          <BrandMark size={28} />
          <span className="font-display text-sm font-semibold tracking-tight text-[#475467] dark:text-[#98A2B3]">
            Lumen
          </span>
        </div>

        <h1 className="font-display text-balance text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.15] tracking-[-0.025em] text-[#101828] dark:text-[#F9FAFB]">
          {greeting} ¿En qué trabajamos hoy?
        </h1>
        <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-[#475467] dark:text-[#98A2B3]">
          {activeAssistant.summary}
        </p>
      </div>

      {/* Interactive assistant mode switcher */}
      <div className="mb-7">
        <div
          role="tablist"
          aria-label="Modo del asistente"
          className="flex flex-wrap items-center gap-1.5"
        >
          {assistants.map((assistant) => {
            const isActive = assistant.id === activeAssistant.id;
            return (
              <button
                key={assistant.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onSelectAssistant(assistant.id)}
                className={`h-9 rounded-lg px-3.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#101828] text-white dark:bg-[#F2F4F7] dark:text-[#0B0E14]'
                    : 'bg-[#EEF1F5] text-[#344054] hover:bg-[#E4E7EC] dark:bg-[#151A24] dark:text-[#CBD5E1] dark:hover:bg-[#1E2533]'
                }`}
              >
                {assistant.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenCreateAssistant}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-dashed border-[#CBD5E1] px-3 text-[13px] font-medium text-[#475467] transition-colors hover:border-[#98A2B3] hover:text-[#101828] dark:border-[#2C3546] dark:text-[#98A2B3] dark:hover:border-[#475467] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Crear asistente</span>
          </button>
        </div>
      </div>

      {/* Curated starter prompts */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {activeAssistant.starters.slice(0, 4).map((starter, index) => {
          const prefersWeb = starter.prompt.toLowerCase().includes('fuentes') || activeAssistant.defaultWebSearch;
          return (
            <button
              key={`${activeAssistant.id}-${index}`}
              type="button"
              onClick={() => onSelectPrompt(starter.prompt, prefersWeb)}
              className="group flex flex-col justify-between gap-2 rounded-xl border border-[#E4E7EC] bg-white p-4 text-left transition-colors duration-150 hover:border-[#CBD5E1] hover:bg-[#F9FAFB] dark:border-[#202736] dark:bg-[#10141D] dark:hover:border-[#323C50] dark:hover:bg-[#141925]"
            >
              <div className="flex w-full items-start justify-between gap-3">
                <span className="text-[14px] font-semibold text-[#101828] dark:text-[#F2F4F7]">
                  {starter.title}
                </span>
                <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-[#98A2B3] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA]" />
              </div>
              <p className="line-clamp-2 text-[13px] leading-relaxed text-[#667085] dark:text-[#98A2B3]">
                {starter.prompt}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
