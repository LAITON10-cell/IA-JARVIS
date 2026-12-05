import { useEffect, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant: 'hud' | 'chat';
  onNotice?: (msg: string) => void;
}

export function PWAInstallButton({ variant, onNotice }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onNotice?.('Aplicación instalada en tu dispositivo.');
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      onNotice?.('Enlace copiado para abrir o compartir.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotice?.('No se pudo copiar el enlace.');
    }
  };

  const buttonClasses =
    variant === 'hud'
      ? 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#0B2233] px-3 text-xs font-medium text-[#E0F2FE] transition-colors hover:border-[#38BDF8]/70 hover:bg-[#0E2B40] whitespace-nowrap shrink-0'
      : 'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#1D4ED8] transition-colors hover:bg-[#EFF6FF] dark:text-[#7DD3FC] dark:hover:bg-[#0B2233] whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Instalar Lumen como aplicación en tu equipo o teléfono"
        className={buttonClasses}
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Instalar</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Instalar aplicación"
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#1E293B] bg-[#0B101A] p-5 text-[#E2E8F0] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
                  Instalar Lumen · J.A.R.V.I.S.
                </h2>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Descárgala como aplicación independiente en Windows, Mac, Android o iPhone.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar"
                className="rounded-lg p-1 text-[#64748B] hover:bg-[#162033] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 border-y border-[#1A2333] py-4 text-xs leading-relaxed text-[#CBD5E1]">
                <li className="flex gap-2">
                  <span className="font-mono text-[#38BDF8]">1.</span>
                  <span>
                    En <strong>Safari</strong>, pulsa el botón{' '}
                    <strong className="inline-flex items-center gap-1">
                      Compartir <Share2 className="h-3 w-3" />
                    </strong>{' '}
                    en la barra inferior.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-mono text-[#38BDF8]">2.</span>
                  <span>
                    Baja y selecciona <strong>Añadir a pantalla de inicio</strong>.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-mono text-[#38BDF8]">3.</span>
                  <span>
                    Pulsa <strong>Añadir</strong> para abrirla como una app propia.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 border-y border-[#1A2333] py-4 text-xs leading-relaxed text-[#CBD5E1]">
                <li className="flex gap-2">
                  <span className="font-mono text-[#38BDF8]">1.</span>
                  <span>
                    Abre el enlace publicado en una pestaña propia de <strong>Chrome</strong> o{' '}
                    <strong>Microsoft Edge</strong>.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-mono text-[#38BDF8]">2.</span>
                  <span>
                    Haz clic en el botón <strong>Instalar</strong> en la barra de direcciones (o en
                    el menú <strong>⋮ → Enviar y compartir → Instalar app</strong>).
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-mono text-[#38BDF8]">3.</span>
                  <span>
                    Quedará en tu escritorio y menú Inicio de Windows para abrirla en su propia
                    ventana, con acceso completo a pantalla y cámara.
                  </span>
                </li>
              </ol>
            )}

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#0F172A] px-3 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#38BDF8]" />
                    <span>Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copiar enlace</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="inline-flex h-9 items-center rounded-lg bg-[#0284C7] px-4 text-xs font-semibold text-white hover:bg-[#0369A1]"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
