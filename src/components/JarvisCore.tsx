import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';

export type CoreStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'muted' | 'error';

interface JarvisCoreProps {
  status: CoreStatus;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
  onClick: () => void;
}

export function JarvisCore({ status, inputLevelRef, outputLevelRef, onClick }: JarvisCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<CoreStatus>(status);
  statusRef.current = status;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let smoothedIn = 0;
    let smoothedOut = 0;
    let angle = 0;
    let lastTime = performance.now();
    let lastPaint = 0;

    const size = 320;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const draw = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }

      const currStatus = statusRef.current;
      // Save CPU/GPU on integrated graphics: ~20 fps in standby, ~45 fps during live audio
      const minInterval =
        currStatus === 'idle' || currStatus === 'muted' || currStatus === 'error' ? 50 : 22;
      if (lastPaint !== 0 && now - lastPaint < minInterval) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      lastPaint = now;

      const dt = Math.min(0.08, (now - lastTime) / 1000);
      lastTime = now;
      const targetIn = currStatus === 'listening' ? Math.min(1, inputLevelRef.current * 4.5) : 0;
      const targetOut = currStatus === 'speaking' ? Math.min(1, outputLevelRef.current * 4.2) : 0;

      smoothedIn += (targetIn - smoothedIn) * 0.22;
      smoothedOut += (targetOut - smoothedOut) * 0.24;

      const energy = Math.max(smoothedIn, smoothedOut);
      const speedMult =
        currStatus === 'speaking'
          ? 1.85
          : currStatus === 'connecting'
            ? 2.4
            : currStatus === 'listening'
              ? 1.05 + smoothedIn * 1.4
              : 0.35;

      if (!prefersReduced) {
        angle += dt * 0.45 * speedMult;
      }

      const cx = size / 2;
      const cy = size / 2;

      ctx.clearRect(0, 0, size, size);

      // Calibrated phosphor palette (amber when JARVIS speaks, sky-cyan when listening/idle, crimson on error)
      const isSpeaking = currStatus === 'speaking';
      const isError = currStatus === 'error';
      const isIdle = currStatus === 'idle';
      const isMuted = currStatus === 'muted';

      const primaryRgb = isError
        ? '239, 68, 68'
        : isSpeaking
          ? '245, 158, 11'
          : isMuted
            ? '148, 163, 184'
            : '56, 189, 248';

      const secondaryRgb = isError
        ? '248, 113, 113'
        : isSpeaking
          ? '251, 191, 36'
          : '14, 165, 233';

      // 1. Subtle radial core luminescence (restrained, crisp instrument look)
      const glowRadius = 96 + energy * 38;
      const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, glowRadius);
      glow.addColorStop(0, `rgba(${primaryRgb}, ${isIdle ? 0.14 : 0.26 + energy * 0.22})`);
      glow.addColorStop(0.55, `rgba(${secondaryRgb}, ${isIdle ? 0.04 : 0.09 + energy * 0.08})`);
      glow.addColorStop(1, 'rgba(6, 9, 15, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // 2. Orthogonal fine hairline reticle
      ctx.strokeStyle = `rgba(${primaryRgb}, ${isIdle ? 0.12 : 0.2})`;
      ctx.lineWidth = 1;
      const reticleInner = 128;
      const reticleOuter = 148;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * reticleInner, cy + Math.sin(a) * reticleInner);
        ctx.lineTo(cx + Math.cos(a) * reticleOuter, cy + Math.sin(a) * reticleOuter);
        ctx.stroke();
      }

      // 3. Outer degree tick dial (batched into 2 strokes to minimize GPU overhead)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle * 0.22);

      ctx.strokeStyle = `rgba(${primaryRgb}, ${isIdle ? 0.12 : 0.24})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 72; i += 1) {
        if (i % 6 === 0) continue;
        const a = (i / 72) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * 124, Math.sin(a) * 124);
        ctx.lineTo(Math.cos(a) * 131, Math.sin(a) * 131);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(${primaryRgb}, ${isIdle ? 0.35 : 0.65})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 72; i += 6) {
        const a = (i / 72) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * 120, Math.sin(a) * 120);
        ctx.lineTo(Math.cos(a) * 131, Math.sin(a) * 131);
      }
      ctx.stroke();
      ctx.restore();

      // 4. Counter-rotating calibrated arc segments
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-angle * 0.65);
      ctx.lineWidth = 2;
      const outerArcs = [
        [0.08, 0.92],
        [1.35, 2.22],
        [2.75, 3.85],
        [4.28, 5.45],
      ];
      for (const [start, end] of outerArcs) {
        ctx.strokeStyle = `rgba(${primaryRgb}, ${isIdle ? 0.28 : 0.68})`;
        ctx.beginPath();
        ctx.arc(0, 0, 108, start, end);
        ctx.stroke();
      }
      ctx.restore();

      // 5. Inner precision dashed ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle * 0.95);
      ctx.strokeStyle = `rgba(${secondaryRgb}, ${isIdle ? 0.24 : 0.52})`;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 6. Audio-reactive harmonic waveform ring (64 points around perimeter)
      const wavePoints = 64;
      const baseWaveR = 68 + energy * 10;
      ctx.beginPath();
      for (let i = 0; i <= wavePoints; i += 1) {
        const theta = (i / wavePoints) * Math.PI * 2;
        const harmonic1 = Math.sin(theta * 6 + now * 0.008) * energy * 12;
        const harmonic2 = Math.cos(theta * 11 - now * 0.012) * energy * 6;
        const idleBreath = prefersReduced ? 0 : Math.sin(theta * 4 + now * 0.0018) * (isIdle ? 1.1 : 2.2);
        const r = baseWaveR + harmonic1 + harmonic2 + idleBreath;
        const x = cx + Math.cos(theta) * r;
        const y = cy + Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(${primaryRgb}, ${isIdle ? 0.45 : 0.92})`;
      ctx.lineWidth = isIdle ? 1.5 : 2.25;
      ctx.stroke();
      ctx.fillStyle = `rgba(${primaryRgb}, ${isIdle ? 0.04 : 0.08 + energy * 0.1})`;
      ctx.fill();

      // 7. Three-part inner turbine iris arcs
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-angle * 1.45);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i += 1) {
        const base = (i * Math.PI * 2) / 3;
        ctx.strokeStyle = `rgba(${primaryRgb}, ${isIdle ? 0.35 : 0.85})`;
        ctx.beginPath();
        ctx.arc(0, 0, 48 + energy * 4, base + 0.18, base + 1.45);
        ctx.stroke();
      }
      ctx.restore();

      // 8. Center aperture disc & subtle core dot
      ctx.strokeStyle = `rgba(${primaryRgb}, ${isIdle ? 0.28 : 0.55})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 32, 0, Math.PI * 2);
      ctx.stroke();

      const centerR = 11 + energy * 7;
      ctx.fillStyle = `rgba(${primaryRgb}, ${isIdle ? 0.32 : 0.85})`;
      ctx.beginPath();
      ctx.arc(cx, cy, centerR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3.5, centerR * 0.36), 0, Math.PI * 2);
      ctx.fill();

      rafId = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (!document.hidden && rafId === 0) {
        lastTime = performance.now();
        lastPaint = 0;
        rafId = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (!document.hidden) {
      rafId = requestAnimationFrame(draw);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, [inputLevelRef, outputLevelRef]);

  const isActive = status === 'listening' || status === 'speaking' || status === 'muted';
  const ariaLabel = isActive
    ? 'Desconectar sesión de voz en vivo de J.A.R.V.I.S.'
    : 'Activar sesión de voz en vivo de J.A.R.V.I.S.';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="group relative flex h-[280px] w-[280px] items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#38BDF8] sm:h-[320px] sm:w-[320px]"
    >
      <canvas
        ref={canvasRef}
        className="h-full w-full transition-transform duration-200 ease-out group-hover:scale-[1.015] group-active:scale-[0.985]"
      />
    </button>
  );
}
