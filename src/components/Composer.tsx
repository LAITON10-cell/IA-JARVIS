import { useState, useRef, useEffect, useCallback } from 'react';
import {
  ArrowUp,
  ChevronDown,
  FileCode,
  FileText,
  Globe,
  Loader2,
  Mic,
  Paperclip,
  Square,
  X,
  Check,
} from 'lucide-react';
import type { Attachment, ReasoningDepth } from '../types';
import { DEPTH_OPTIONS, formatFileSize } from '../lib/presets';
import {
  blobToBase64,
  MAX_ATTACHMENTS_PER_MESSAGE,
  processFileToAttachment,
} from '../lib/files';

interface ComposerProps {
  value: string;
  onChange: (next: string) => void;
  attachments: Attachment[];
  onAttachmentsChange: (next: Attachment[]) => void;
  depth: ReasoningDepth;
  onDepthChange: (next: ReasoningDepth) => void;
  webSearch: boolean;
  onWebSearchChange: (next: boolean) => void;
  isStreaming: boolean;
  onSend: () => void;
  onStop: () => void;
  onNotice: (message: string) => void;
  placeholder?: string;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function Composer({
  value,
  onChange,
  attachments,
  onAttachmentsChange,
  depth,
  onDepthChange,
  webSearch,
  onWebSearchChange,
  isStreaming,
  onSend,
  onStop,
  onNotice,
  placeholder = 'Escribe tu mensaje para Lumen…',
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const depthMenuRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [depthOpen, setDepthOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSecs, setRecordingSecs] = useState(0);
  const [transcribing, setTranscribing] = useState(false);

  // Auto-resize textarea cleanly up to 200px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  // Close depth popover on outside click / Escape
  useEffect(() => {
    if (!depthOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (depthMenuRef.current && !depthMenuRef.current.contains(e.target as Node)) {
        setDepthOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDepthOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [depthOpen]);

  // Cleanup active mic stream on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      const available = MAX_ATTACHMENTS_PER_MESSAGE - attachments.length;
      if (available <= 0) {
        onNotice(`Máximo ${MAX_ATTACHMENTS_PER_MESSAGE} archivos por mensaje.`);
        return;
      }

      const toProcess = list.slice(0, available);
      if (list.length > available) {
        onNotice(`Solo se agregaron ${available} archivo(s) (máximo ${MAX_ATTACHMENTS_PER_MESSAGE}).`);
      }

      const next: Attachment[] = [...attachments];
      for (const file of toProcess) {
        try {
          const parsed = await processFileToAttachment(file);
          next.push(parsed);
        } catch (err) {
          onNotice(err instanceof Error ? err.message : 'No se pudo adjuntar el archivo.');
        }
      }
      onAttachmentsChange(next);
    },
    [attachments, onAttachmentsChange, onNotice],
  );

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void addFiles(pastedFiles);
    }
  };

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    setRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotice('Tu navegador no admite grabación de audio desde el micrófono.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const chosenType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;

        const mime = recorder.mimeType || chosenType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];

        if (blob.size < 200) {
          return;
        }

        setTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const response = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType: mime }),
          });
          const data = (await response.json()) as { text?: string; error?: string };
          if (!response.ok) {
            throw new Error(data.error || 'Error al transcribir el audio.');
          }
          const transcribed = (data.text || '').trim();
          if (transcribed) {
            const sep = value.trim() ? ' ' : '';
            onChange(`${value.trimEnd()}${sep}${transcribed}`);
            textareaRef.current?.focus();
          } else {
            onNotice('No se detectó voz en la grabación.');
          }
        } catch (err) {
          onNotice(err instanceof Error ? err.message : 'No se pudo transcribir el audio.');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSecs(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordingSecs((prev) => {
          if (prev >= 179) {
            stopRecording();
            return 180;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      onNotice('No se pudo acceder al micrófono. Revisa los permisos del navegador.');
    }
  }, [onChange, onNotice, stopRecording, value]);

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !recording && !transcribing;
  const activeDepth = DEPTH_OPTIONS.find((d) => d.id === depth) ?? DEPTH_OPTIONS[2];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer?.files?.length) {
            void addFiles(e.dataTransfer.files);
          }
        }}
        className={`relative rounded-2xl border bg-white transition-colors dark:bg-[#12161F] ${
          dragging
            ? 'border-[#1D4ED8] bg-[#EFF6FF]/60 dark:border-[#60A5FA] dark:bg-[#17223B]/40'
            : 'border-[#D0D5DD] focus-within:border-[#98A2B3] dark:border-[#262E3E] dark:focus-within:border-[#475467]'
        }`}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-white/90 text-sm font-medium text-[#1D4ED8] dark:bg-[#12161F]/90 dark:text-[#60A5FA]">
            Suelta tus archivos aquí para adjuntarlos
          </div>
        )}

        {/* Attached files strip */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-[#EAECF0] px-3.5 pt-3 pb-2.5 dark:border-[#1F2633]">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] py-1.5 pl-2 pr-1.5 text-xs dark:border-[#262E3E] dark:bg-[#171C26]"
              >
                {att.kind === 'image' && att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded object-cover"
                  />
                ) : att.kind === 'pdf' ? (
                  <FileText className="h-4 w-4 shrink-0 text-[#475467] dark:text-[#98A2B3]" />
                ) : (
                  <FileCode className="h-4 w-4 shrink-0 text-[#475467] dark:text-[#98A2B3]" />
                )}
                <div className="min-w-0">
                  <p className="max-w-[140px] truncate font-medium text-[#101828] dark:text-[#F2F4F7]">
                    {att.name}
                  </p>
                  <p className="text-[11px] text-[#667085] tabular-nums dark:text-[#98A2B3]">
                    {formatFileSize(att.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAttachmentsChange(attachments.filter((a) => a.id !== att.id))}
                  aria-label={`Quitar ${att.name}`}
                  className="ml-0.5 rounded p-1 text-[#667085] hover:bg-[#E4E7EC] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#262E3E] dark:hover:text-[#F2F4F7]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Textarea */}
        <div className="px-4 pt-3.5 pb-1.5">
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (isStreaming) return;
                if (canSend) onSend();
              }
            }}
            rows={1}
            placeholder={
              recording
                ? 'Escuchando tu voz… pulsa detener cuando termines.'
                : transcribing
                  ? 'Transcribiendo audio…'
                  : placeholder
            }
            disabled={recording || transcribing}
            aria-label="Mensaje para Lumen"
            className="max-h-[200px] min-h-[28px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#101828] placeholder:text-[#667085] focus:outline-none disabled:opacity-60 dark:text-[#F2F4F7] dark:placeholder:text-[#7D8799]"
          />
        </div>

        {/* Bottom controls row */}
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
          <div className="flex min-w-0 items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,application/pdf,.txt,.md,.json,.csv,.js,.ts,.tsx,.jsx,.py,.html,.css,.sql,.xml,.yaml,.yml,.svg,.sh,.go,.rs,.java,.c,.cpp"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void addFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Adjuntar imagen, PDF o archivo de código"
              aria-label="Adjuntar archivo"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#475467] transition-colors hover:bg-[#F2F4F7] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#1C2331] dark:hover:text-[#F2F4F7] shrink-0"
            >
              <Paperclip className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => onWebSearchChange(!webSearch)}
              aria-pressed={webSearch}
              title="Activar búsqueda web y lectura de enlaces"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                webSearch
                  ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/60 dark:text-[#93C5FD]'
                  : 'text-[#475467] hover:bg-[#F2F4F7] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#1C2331] dark:hover:text-[#F2F4F7]'
              }`}
            >
              <Globe className="h-4 w-4" />
              <span className="hidden sm:inline">Web</span>
            </button>

            {/* Reasoning depth selector popover */}
            <div ref={depthMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setDepthOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={depthOpen}
                className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-[13px] font-medium text-[#475467] transition-colors hover:bg-[#F2F4F7] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#1C2331] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0"
              >
                <span>{activeDepth.label}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </button>

              {depthOpen && (
                <div
                  role="listbox"
                  aria-label="Nivel de razonamiento"
                  className="absolute bottom-11 left-0 z-30 w-64 rounded-xl border border-[#E4E7EC] bg-white p-1.5 shadow-lg dark:border-[#262E3E] dark:bg-[#151A24]"
                >
                  <p className="px-2.5 py-1.5 text-[11px] font-medium text-[#667085] dark:text-[#98A2B3]">
                    Profundidad de respuesta
                  </p>
                  {DEPTH_OPTIONS.map((opt) => {
                    const selected = opt.id === depth;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          onDepthChange(opt.id);
                          setDepthOpen(false);
                        }}
                        className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          selected
                            ? 'bg-[#F2F4F7] text-[#101828] dark:bg-[#1F2736] dark:text-[#F9FAFB]'
                            : 'text-[#344054] hover:bg-[#F8F9FA] dark:text-[#D0D5DD] dark:hover:bg-[#1A202D]'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-[13px] font-medium">{opt.label}</span>
                          <span className="block text-[11.5px] leading-snug text-[#667085] dark:text-[#98A2B3]">
                            {opt.description}
                          </span>
                        </span>
                        {selected && (
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Voice recording / dictation button */}
            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                aria-label="Detener grabación"
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#FEF2F2] px-3 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] dark:bg-[#3B1217] dark:text-[#FCA5A5] dark:hover:bg-[#4C171E] whitespace-nowrap shrink-0"
              >
                <Square className="h-3 w-3 fill-current" />
                <span className="font-mono tabular-nums">{formatTimer(recordingSecs)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={transcribing || isStreaming}
                title="Dictar por voz"
                aria-label="Dictar por voz"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#475467] transition-colors hover:bg-[#F2F4F7] hover:text-[#101828] disabled:opacity-40 dark:text-[#98A2B3] dark:hover:bg-[#1C2331] dark:hover:text-[#F2F4F7] shrink-0"
              >
                {transcribing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8] dark:text-[#60A5FA]" />
                ) : (
                  <Mic className="h-[18px] w-[18px]" />
                )}
              </button>
            )}

            {/* Primary send or stop streaming button */}
            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Detener generación"
                title="Detener generación"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#101828] text-white transition-colors hover:bg-[#1D2939] dark:bg-[#F2F4F7] dark:text-[#0B0E14] dark:hover:bg-white shrink-0"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Enviar mensaje"
                title="Enviar mensaje"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#1D4ED8] text-white transition-colors hover:bg-[#1E40AF] disabled:bg-[#E4E7EC] disabled:text-[#98A2B3] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] dark:disabled:bg-[#1F2633] dark:disabled:text-[#475467] shrink-0"
              >
                <ArrowUp className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="mt-2 text-center text-[11.5px] text-[#667085] dark:text-[#7D8799]">
        Lumen puede cometer errores. Verifica los datos importantes.
      </p>
    </div>
  );
}
