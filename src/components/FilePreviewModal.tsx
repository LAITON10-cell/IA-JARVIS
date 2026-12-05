import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText, MessageSquare, X } from 'lucide-react';
import type { IndexedFile } from '../types';
import { formatFileSize } from '../lib/presets';

interface FilePreviewModalProps {
  item: IndexedFile | null;
  onClose: () => void;
  onAnalyzeInChat?: (item: IndexedFile) => void;
}

export function FilePreviewModal({ item, onClose, onAnalyzeInChat }: FilePreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!item) {
      setObjectUrl(null);
      setTextContent(null);
      setTruncated(false);
      return;
    }

    const url = URL.createObjectURL(item.file);
    setObjectUrl(url);

    let cancelled = false;
    if (item.kind === 'text') {
      const slice = item.file.slice(0, 200_000);
      setTruncated(item.file.size > 200_000);
      slice
        .text()
        .then((txt) => {
          if (!cancelled) setTextContent(txt);
        })
        .catch(() => {
          if (!cancelled) setTextContent('No se pudo leer el contenido de texto de este archivo.');
        });
    } else {
      setTextContent(null);
      setTruncated(false);
    }

    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  const canAnalyzeInChat =
    item.kind === 'image' || item.kind === 'pdf' || item.kind === 'text';

  const handleCopyText = async () => {
    if (!textContent) return;
    try {
      await navigator.clipboard.writeText(textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Vista previa de ${item.name}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/80 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B101A] text-[#E2E8F0] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#1A2333] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-[#F8FAFC]">
              {item.name}
            </h2>
            <p className="mt-0.5 truncate font-mono text-[11px] text-[#94A3B8] tabular-nums">
              {item.path} · {formatFileSize(item.size)} ·{' '}
              {new Date(item.lastModified).toLocaleDateString('es-ES')}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {textContent !== null && (
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1E293B] px-2.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#161F2E] hover:text-white whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                    <span className="text-[#4ADE80]">Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Copiar</span>
                  </>
                )}
              </button>
            )}
            {canAnalyzeInChat && onAnalyzeInChat && (
              <button
                type="button"
                onClick={() => {
                  onAnalyzeInChat(item);
                  onClose();
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0284C7] px-3 text-xs font-medium text-white hover:bg-[#0369A1] whitespace-nowrap"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Analizar en chat</span>
              </button>
            )}
            {objectUrl && (
              <a
                href={objectUrl}
                download={item.name}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1E293B] px-2.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#161F2E] hover:text-white whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Descargar</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#161F2E] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-[260px] flex-1 overflow-auto bg-[#06090F] p-5">
          {item.kind === 'image' && objectUrl && (
            <div className="flex h-full items-center justify-center">
              <img
                src={objectUrl}
                alt={item.name}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] max-w-full rounded-lg object-contain"
              />
            </div>
          )}

          {item.kind === 'pdf' && objectUrl && (
            <iframe
              title={item.name}
              src={objectUrl}
              className="h-[68vh] w-full rounded-lg border border-[#1E293B] bg-white"
            />
          )}

          {item.kind === 'audio' && objectUrl && (
            <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-4">
              <p className="text-sm text-[#94A3B8]">Reproducción local de audio</p>
              <audio src={objectUrl} controls autoPlay className="w-full max-w-md" />
            </div>
          )}

          {item.kind === 'video' && objectUrl && (
            <div className="flex h-full items-center justify-center">
              <video
                src={objectUrl}
                controls
                className="max-h-[68vh] max-w-full rounded-lg"
              />
            </div>
          )}

          {item.kind === 'text' && (
            <div>
              {truncated && (
                <p className="mb-3 rounded-lg border border-[#334155] bg-[#0F1522] px-3 py-2 text-xs text-[#94A3B8]">
                  Mostrando los primeros 200 KB del archivo.
                </p>
              )}
              <pre className="overflow-x-auto rounded-xl border border-[#1A2333] bg-[#0B101A] p-4 font-mono text-[12.5px] leading-relaxed text-[#E2E8F0] whitespace-pre-wrap break-words">
                {textContent ?? 'Cargando archivo…'}
              </pre>
            </div>
          )}

          {item.kind === 'other' && (
            <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 text-center">
              <FileText className="h-10 w-10 text-[#475569]" />
              <div>
                <p className="text-sm font-medium text-[#F8FAFC]">
                  Este tipo de archivo no tiene vista previa directa en el navegador
                </p>
                <p className="mt-1 font-mono text-xs text-[#94A3B8]">
                  Tipo: {item.mimeType} · Tamaño: {formatFileSize(item.size)}
                </p>
              </div>
              {objectUrl && (
                <a
                  href={objectUrl}
                  download={item.name}
                  className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0284C7] px-4 text-xs font-medium text-white hover:bg-[#0369A1]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar copia</span>
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
