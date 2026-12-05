import { useState, useEffect } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCode,
  FileText,
  Loader2,
  Pencil,
  RotateCcw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { ChatMessage, ThemeMode } from '../types';
import { DEPTH_OPTIONS, formatDuration, formatFileSize } from '../lib/presets';
import { BrandMark } from './BrandMark';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageItemProps {
  message: ChatMessage;
  theme: ThemeMode;
  isStreaming: boolean;
  isLastAssistant: boolean;
  showThoughtsByDefault: boolean;
  ttsStatus: 'idle' | 'loading' | 'playing';
  onToggleSpeak: (message: ChatMessage) => void;
  onRegenerate: () => void;
  onEditUserMessage: (messageId: string, newText: string) => void;
  onInspectImage: (url: string, alt: string) => void;
  assistantName: string;
}

function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MessageItem({
  message,
  theme,
  isStreaming,
  isLastAssistant,
  showThoughtsByDefault,
  ttsStatus,
  onToggleSpeak,
  onRegenerate,
  onEditUserMessage,
  onInspectImage,
  assistantName,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [thoughtOpen, setThoughtOpen] = useState(showThoughtsByDefault);
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text);

  useEffect(() => {
    setDraft(message.text);
  }, [message.text]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSaveEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setEditing(false);
    if (trimmed !== message.text.trim()) {
      onEditUserMessage(message.id, trimmed);
    }
  };

  if (message.role === 'user') {
    return (
      <article className="group flex flex-col items-end">
        <div className="w-full max-w-[85%] sm:max-w-[76%]">
          {message.attachments && message.attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap justify-end gap-2">
              {message.attachments.map((att) =>
                att.kind === 'image' && att.previewUrl ? (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => onInspectImage(att.previewUrl!, att.name)}
                    className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white transition-opacity hover:opacity-90 dark:border-[#232A38] dark:bg-[#141923]"
                  >
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-28 w-28 object-cover sm:h-32 sm:w-32"
                    />
                  </button>
                ) : (
                  <div
                    key={att.id}
                    className="flex items-center gap-2 rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-xs text-[#344054] dark:border-[#232A38] dark:bg-[#141923] dark:text-[#D0D5DD]"
                  >
                    {att.kind === 'pdf' ? (
                      <FileText className="h-4 w-4 shrink-0 text-[#475467] dark:text-[#98A2B3]" />
                    ) : (
                      <FileCode className="h-4 w-4 shrink-0 text-[#475467] dark:text-[#98A2B3]" />
                    )}
                    <div className="min-w-0">
                      <p className="max-w-[180px] truncate font-medium">{att.name}</p>
                      <p className="text-[11px] text-[#667085] tabular-nums dark:text-[#98A2B3]">
                        {formatFileSize(att.size)}
                        {att.strippedFromStorage ? ' · vista local no guardada' : ''}
                      </p>
                    </div>
                  </div>
                ),
              )}
            </div>
          )}

          {editing ? (
            <div className="rounded-2xl border border-[#1D4ED8] bg-white p-3 dark:border-[#3B82F6] dark:bg-[#12161F]">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setEditing(false);
                    setDraft(message.text);
                  } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleSaveEdit();
                  }
                }}
                rows={Math.min(8, Math.max(2, draft.split('\n').length))}
                className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#101828] outline-none dark:text-[#F2F4F7]"
                autoFocus
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setDraft(message.text);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[#475467] hover:bg-[#F2F4F7] dark:text-[#98A2B3] dark:hover:bg-[#1E2533] whitespace-nowrap shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancelar</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={!draft.trim()}
                  className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] whitespace-nowrap shrink-0"
                >
                  Guardar y enviar
                </button>
              </div>
            </div>
          ) : (
            <div className="ml-auto w-fit max-w-full rounded-2xl bg-[#EAECEF] px-4 py-3 text-[15px] leading-[1.6] text-[#101828] whitespace-pre-wrap break-words dark:bg-[#19202D] dark:text-[#F2F4F7]">
              {message.text}
            </div>
          )}

          {!editing && (
            <div className="mt-1.5 flex items-center justify-end gap-2 text-xs text-[#667085] opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 dark:text-[#98A2B3]">
              <span className="tabular-nums">{formatClockTime(message.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:text-[#101828] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3 w-3 text-[#16A34A]" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:text-[#101828] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3 w-3" />
                <span>Editar</span>
              </button>
            </div>
          )}
        </div>
      </article>
    );
  }

  const depthLabel = message.depth
    ? DEPTH_OPTIONS.find((d) => d.id === message.depth)?.label
    : undefined;
  const isWaitingForFirstToken = isStreaming && !message.text && !message.thought;
  const isThinkingNow = isStreaming && Boolean(message.thought) && !message.text;

  return (
    <article className="group flex items-start gap-3.5 sm:gap-4">
      <div className="mt-0.5 shrink-0">
        <BrandMark size={24} />
      </div>

      <div className="min-w-0 flex-1">
        {/* Clean unboxed inline metadata line (zero pills) */}
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#667085] dark:text-[#98A2B3]">
          <span className="font-semibold text-[#101828] dark:text-[#F2F4F7]">
            {assistantName === 'J.A.R.V.I.S.' ? 'J.A.R.V.I.S.' : 'Lumen'}
          </span>
          {assistantName && assistantName !== 'General' && assistantName !== 'J.A.R.V.I.S.' && (
            <>
              <span aria-hidden="true">·</span>
              <span>{assistantName}</span>
            </>
          )}
          {depthLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{depthLabel}</span>
            </>
          )}
          {message.webSearchUsed && (
            <>
              <span aria-hidden="true">·</span>
              <span>Búsqueda web</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatClockTime(message.createdAt)}</span>
          {!isStreaming && typeof message.durationMs === 'number' && message.durationMs > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatDuration(message.durationMs)}</span>
            </>
          )}
        </div>

        {/* Collapsible thought trace */}
        {message.thought && (
          <div className="mb-3">
            <button
              type="button"
              onClick={() => setThoughtOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 py-1 text-xs font-medium text-[#475467] transition-colors hover:text-[#101828] dark:text-[#98A2B3] dark:hover:text-[#F2F4F7]"
            >
              {thoughtOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>{isThinkingNow ? 'Razonando…' : 'Ver razonamiento'}</span>
            </button>
            {thoughtOpen && (
              <div className="mt-1.5 rounded-xl border border-[#E4E7EC] bg-[#F4F6F8] px-3.5 py-3 text-[13px] leading-relaxed text-[#475467] whitespace-pre-wrap dark:border-[#232A38] dark:bg-[#10141D] dark:text-[#98A2B3]">
                {message.thought}
              </div>
            )}
          </div>
        )}

        {/* Loading skeleton while waiting for first token */}
        {isWaitingForFirstToken && (
          <div className="flex items-center gap-2 py-1 text-sm text-[#667085] dark:text-[#98A2B3]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8] dark:text-[#60A5FA]" />
            <span>
              {message.webSearchUsed ? 'Buscando en la web y redactando…' : 'Generando respuesta…'}
            </span>
          </div>
        )}

        {/* Error state with icon + explicit text (not hue-only) */}
        {message.isError ? (
          <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#2A1215] dark:text-[#FECACA]">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">No se pudo completar la respuesta</p>
                <p className="mt-0.5 text-[13px] opacity-90">{message.text}</p>
                {isLastAssistant && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#F87171]/60 bg-white px-3 py-1.5 text-xs font-medium text-[#991B1B] transition-colors hover:bg-[#FEE2E2] dark:border-[#991B1B] dark:bg-[#1E0D0F] dark:text-[#FECACA] dark:hover:bg-[#3B171B]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reintentar</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          message.text && (
            <MarkdownRenderer content={message.text} theme={theme} isStreaming={isStreaming} />
          )
        )}

        {/* Grounded Web Sources (clean numbered list, zero pill soup) */}
        {!isStreaming && message.sources && message.sources.length > 0 && (
          <div className="mt-4 border-t border-[#EAECF0] pt-3 dark:border-[#1F2633]">
            <button
              type="button"
              onClick={() => setSourcesOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475467] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:text-[#F2F4F7]"
            >
              {sourcesOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span className="tabular-nums">Fuentes consultadas ({message.sources.length})</span>
            </button>
            {sourcesOpen && (
              <ol className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {message.sources.map((source, idx) => (
                  <li key={source.uri} className="min-w-0">
                    <a
                      href={source.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-[#EEF1F5] dark:hover:bg-[#151B26]"
                    >
                      <span className="mt-0.5 font-mono text-[11px] text-[#667085] tabular-nums dark:text-[#98A2B3]">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-[#1D2939] dark:text-[#EAECF0]">
                          {source.title}
                        </span>
                        <span className="block truncate text-[11px] text-[#667085] dark:text-[#98A2B3]">
                          {source.domain}
                        </span>
                      </span>
                      <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-[#98A2B3]" />
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {/* Quiet action bar below completed response */}
        {!isStreaming && !message.isError && message.text && (
          <div className="mt-3 flex flex-wrap items-center gap-1 text-xs text-[#667085] dark:text-[#98A2B3]">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 font-medium transition-colors hover:bg-[#EEF1F5] hover:text-[#101828] dark:hover:bg-[#171C26] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                  <span className="text-[#16A34A] dark:text-[#4ADE80]">Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copiar</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onToggleSpeak(message)}
              disabled={ttsStatus === 'loading'}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 font-medium transition-colors hover:bg-[#EEF1F5] hover:text-[#101828] disabled:opacity-60 dark:hover:bg-[#171C26] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0 ${
                ttsStatus === 'playing' ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : ''
              }`}
            >
              {ttsStatus === 'loading' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Generando voz…</span>
                </>
              ) : ttsStatus === 'playing' ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  <span>Detener</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Escuchar</span>
                </>
              )}
            </button>

            {isLastAssistant && (
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 font-medium transition-colors hover:bg-[#EEF1F5] hover:text-[#101828] dark:hover:bg-[#171C26] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Regenerar</span>
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
