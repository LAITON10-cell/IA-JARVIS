import { useState, useMemo } from 'react';
import {
  Check,
  Download,
  Moon,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation, ThemeMode } from '../types';
import { formatRelativeTime } from '../lib/presets';
import { exportConversationMarkdown } from '../lib/storage';
import { BrandMark } from './BrandMark';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePin: (id: string) => void;
  onOpenSettings: (tab?: 'preferences' | 'assistants') => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

interface ConversationGroup {
  label: string;
  items: Conversation[];
}

function groupConversations(items: Conversation[]): ConversationGroup[] {
  const pinned: Conversation[] = [];
  const today: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 6 * 24 * 60 * 60 * 1000;

  const sorted = [...items].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const conv of sorted) {
    if (conv.pinned) {
      pinned.push(conv);
    } else if (conv.updatedAt >= startOfToday) {
      today.push(conv);
    } else if (conv.updatedAt >= sevenDaysAgo) {
      week.push(conv);
    } else {
      older.push(conv);
    }
  }

  const groups: ConversationGroup[] = [];
  if (pinned.length) groups.push({ label: 'Fijadas', items: pinned });
  if (today.length) groups.push({ label: 'Hoy', items: today });
  if (week.length) groups.push({ label: 'Últimos 7 días', items: week });
  if (older.length) groups.push({ label: 'Anteriores', items: older });
  return groups;
}

export function Sidebar({
  open,
  onClose,
  conversations,
  activeId,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onRenameConversation,
  onTogglePin,
  onOpenSettings,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.text.toLowerCase().includes(q)),
    );
  }, [conversations, query]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setRenamingId(null);
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          onClick={onClose}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-[#101828]/35 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <aside
        aria-label="Historial de conversaciones"
        className={`fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col border-r border-[#E4E7EC] bg-[#F2F4F7] transition-transform duration-200 ease-out dark:border-[#1E2431] dark:bg-[#0F131B] lg:static lg:z-auto ${
          open ? 'translate-x-0' : '-translate-x-full lg:hidden'
        }`}
      >
        {/* Top brand bar */}
        <div className="flex h-14 items-center justify-between px-4">
          <button
            type="button"
            onClick={onNewConversation}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <BrandMark size={22} />
            <span className="font-display text-[16px] font-semibold tracking-tight text-[#101828] dark:text-[#F9FAFB]">
              Lumen
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Ocultar barra lateral"
            title="Ocultar barra lateral"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] transition-colors hover:bg-[#E4E7EC] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#1C2331] dark:hover:text-[#F2F4F7]"
          >
            <PanelLeftClose className="h-[18px] w-[18px]" />
          </button>
        </div>

        {/* New chat CTA + search */}
        <div className="space-y-2 px-3 pb-3">
          <button
            type="button"
            onClick={() => {
              onNewConversation();
              if (window.innerWidth < 1024) onClose();
            }}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#D0D5DD] bg-white px-3 text-[13.5px] font-medium text-[#101828] transition-colors hover:bg-[#F9FAFB] dark:border-[#262E3E] dark:bg-[#151A24] dark:text-[#F2F4F7] dark:hover:bg-[#1B2230] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva conversación</span>
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#667085] dark:text-[#7D8799]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar en el historial"
              aria-label="Buscar en el historial"
              className="h-9 w-full rounded-lg border border-transparent bg-[#E6E9EE]/75 pl-8 pr-7 text-[13px] text-[#101828] placeholder:text-[#667085] transition-colors focus:border-[#D0D5DD] focus:bg-white focus:outline-none dark:bg-[#161B25] dark:text-[#F2F4F7] dark:placeholder:text-[#7D8799] dark:focus:border-[#2C3546] dark:focus:bg-[#12161F]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#667085] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:text-[#F2F4F7]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Grouped conversation list */}
        <nav className="flex-1 overflow-y-auto px-2 pb-4" aria-label="Conversaciones guardadas">
          {groups.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs leading-relaxed text-[#667085] dark:text-[#7D8799]">
              {query.trim()
                ? 'No hay conversaciones que coincidan con tu búsqueda.'
                : 'Tus conversaciones aparecerán aquí y se guardarán en este navegador.'}
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((group) => (
                <div key={group.label}>
                  <p className="px-2.5 pb-1 text-[11.5px] font-medium text-[#667085] dark:text-[#7D8799]">
                    {group.label}
                  </p>
                  <ul className="space-y-0.5">
                    {group.items.map((conv) => {
                      const isActive = conv.id === activeId;
                      const isRenaming = renamingId === conv.id;
                      const isConfirming = confirmDeleteId === conv.id;

                      return (
                        <li key={conv.id} className="group relative">
                          {isRenaming ? (
                            <div className="flex items-center gap-1 rounded-lg bg-white px-2 py-1.5 ring-1 ring-[#1D4ED8] dark:bg-[#161B25] dark:ring-[#3B82F6]">
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRename(conv.id);
                                  if (e.key === 'Escape') setRenamingId(null);
                                }}
                                onBlur={() => commitRename(conv.id)}
                                autoFocus
                                className="min-w-0 flex-1 bg-transparent text-[13px] text-[#101828] focus:outline-none dark:text-[#F2F4F7]"
                              />
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => commitRename(conv.id)}
                                aria-label="Guardar nombre"
                                className="rounded p-0.5 text-[#1D4ED8] dark:text-[#60A5FA]"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : isConfirming ? (
                            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-2.5 py-2 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#2A1215] dark:text-[#FECACA]">
                              <span className="truncate font-medium">¿Eliminar?</span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteConversation(conv.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded px-2 py-0.5 font-semibold hover:bg-[#FEE2E2] dark:hover:bg-[#451A1F]"
                                >
                                  Sí
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded px-2 py-0.5 hover:bg-[#FEE2E2] dark:hover:bg-[#451A1F]"
                                >
                                  No
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`flex items-center rounded-lg transition-colors ${
                                isActive
                                  ? 'bg-[#E4E7EC] text-[#101828] dark:bg-[#1B2230] dark:text-[#F9FAFB]'
                                  : 'text-[#344054] hover:bg-[#E9ECEF] dark:text-[#CBD5E1] dark:hover:bg-[#151B26]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectConversation(conv.id);
                                  if (window.innerWidth < 1024) onClose();
                                }}
                                className="min-w-0 flex-1 px-2.5 py-2 text-left"
                              >
                                <span className="block truncate text-[13px] font-medium leading-snug">
                                  {conv.title}
                                </span>
                                <span className="mt-0.5 block truncate text-[11px] text-[#667085] tabular-nums dark:text-[#7D8799]">
                                  {formatRelativeTime(conv.updatedAt)} · {conv.messages.length} msg
                                </span>
                              </button>

                              {/* Quiet hover actions */}
                              <div className="mr-1 hidden items-center gap-0.5 group-hover:flex group-focus-within:flex shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onTogglePin(conv.id)}
                                  title={conv.pinned ? 'Desfijar' : 'Fijar'}
                                  aria-label={conv.pinned ? 'Desfijar conversación' : 'Fijar conversación'}
                                  className={`rounded p-1 hover:bg-[#D0D5DD]/60 dark:hover:bg-[#2A3346] ${
                                    conv.pinned ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : 'text-[#667085] dark:text-[#98A2B3]'
                                  }`}
                                >
                                  <Pin className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingId(conv.id);
                                    setRenameDraft(conv.title);
                                  }}
                                  title="Renombrar"
                                  aria-label="Renombrar conversación"
                                  className="rounded p-1 text-[#667085] hover:bg-[#D0D5DD]/60 hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#2A3346] dark:hover:text-[#F2F4F7]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {conv.messages.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => exportConversationMarkdown(conv)}
                                    title="Exportar como Markdown"
                                    aria-label="Exportar conversación como Markdown"
                                    className="rounded p-1 text-[#667085] hover:bg-[#D0D5DD]/60 hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#2A3346] dark:hover:text-[#F2F4F7]"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(conv.id)}
                                  title="Eliminar"
                                  aria-label="Eliminar conversación"
                                  className="rounded p-1 text-[#667085] hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:text-[#98A2B3] dark:hover:bg-[#3B1217] dark:hover:text-[#FCA5A5]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </nav>

        {/* Bottom footer actions */}
        <div className="border-t border-[#E4E7EC] p-2.5 dark:border-[#1E2431]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpenSettings('preferences')}
              className="flex h-9 flex-1 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-[#344054] transition-colors hover:bg-[#E4E7EC] hover:text-[#101828] dark:text-[#CBD5E1] dark:hover:bg-[#1B2230] dark:hover:text-[#F9FAFB] whitespace-nowrap"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              <span className="truncate">Personalizar IA</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#475467] transition-colors hover:bg-[#E4E7EC] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#1B2230] dark:hover:text-[#F9FAFB]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
