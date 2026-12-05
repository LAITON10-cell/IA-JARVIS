import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  AlertCircle,
  AppWindow,
  ArrowUp,
  Battery,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Ear,
  EarOff,
  ExternalLink,
  File as FileIcon,
  FileCode,
  FileImage,
  FileText,
  Film,
  FolderOpen,
  Globe,
  ListTodo,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Video,
  VideoOff,
  Wrench,
  X,
} from 'lucide-react';
import type {
  IndexedFile,
  JarvisNote,
  JarvisTask,
  JarvisTimer,
  LiveTranscriptEntry,
  PendingLaunch,
  QuickApp,
  TaskPriority,
  UserPreferences,
  WebSource,
} from '../types';
import { formatCountdown, formatFileSize } from '../lib/presets';
import {
  buildAppUrl,
  BUILTIN_APPS,
  classifyLocalFile,
  detectWakeWord,
  findMatchingApp,
  normalizeUrlInput,
  searchIndexedFiles,
} from '../lib/apps';
import {
  computeRms,
  downsampleTo16kHz,
  float32ToPcm16Base64,
  pcm24kBase64ToAudioBuffer,
  playAcousticCue,
} from '../lib/audio';
import { JarvisCore } from './JarvisCore';
import type { CoreStatus } from './JarvisCore';
import { FilePreviewModal } from './FilePreviewModal';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}
interface SpeechRecognitionErrorEventLike {
  error: string;
}
interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

type PanelTab = 'timers' | 'tasks' | 'notes' | 'files' | 'apps';

interface JarvisHudProps {
  preferences: UserPreferences;
  onToggleWakeWordPref: (enabled: boolean) => void;
  timers: JarvisTimer[];
  onTimersChange: React.Dispatch<React.SetStateAction<JarvisTimer[]>>;
  tasks: JarvisTask[];
  onTasksChange: React.Dispatch<React.SetStateAction<JarvisTask[]>>;
  notes: JarvisNote[];
  onNotesChange: React.Dispatch<React.SetStateAction<JarvisNote[]>>;
  indexedFiles: IndexedFile[];
  onIndexedFilesChange: React.Dispatch<React.SetStateAction<IndexedFile[]>>;
  customApps: QuickApp[];
  onCustomAppsChange: React.Dispatch<React.SetStateAction<QuickApp[]>>;
  onSwitchToChat: () => void;
  onOpenSettings: () => void;
  onAnalyzeFileInChat: (item: IndexedFile) => void;
  onNotice: (msg: string) => void;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const EXAMPLE_VOICE_COMMANDS = [
  'Hey Jarvis, mira mi pantalla y ayúdame con esto',
  'Hey Jarvis, entra a wikipedia.org y resúmeme Iron Man',
  'Hey Jarvis, busca el archivo presupuesto',
  'Hey Jarvis, pon un temporizador de 5 minutos',
];

function renderFileKindIcon(kind: IndexedFile['kind']) {
  switch (kind) {
    case 'image':
      return <FileImage className="h-4 w-4 shrink-0 text-[#38BDF8]" />;
    case 'pdf':
      return <FileText className="h-4 w-4 shrink-0 text-[#F59E0B]" />;
    case 'text':
      return <FileCode className="h-4 w-4 shrink-0 text-[#94A3B8]" />;
    case 'audio':
      return <Music className="h-4 w-4 shrink-0 text-[#38BDF8]" />;
    case 'video':
      return <Film className="h-4 w-4 shrink-0 text-[#38BDF8]" />;
    default:
      return <FileIcon className="h-4 w-4 shrink-0 text-[#64748B]" />;
  }
}

export function JarvisHud({
  preferences,
  onToggleWakeWordPref,
  timers,
  onTimersChange,
  tasks,
  onTasksChange,
  notes,
  onNotesChange,
  indexedFiles,
  onIndexedFilesChange,
  customApps,
  onCustomAppsChange,
  onSwitchToChat,
  onOpenSettings,
  onAnalyzeFileInChat,
  onNotice,
}: JarvisHudProps) {
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const allApps = useMemo(() => [...BUILTIN_APPS, ...customApps], [customApps]);

  // Live clock & real browser battery
  const [now, setNow] = useState<Date>(() => new Date());
  const [battery, setBattery] = useState<{ level: number; charging: boolean } | null>(null);

  // Live API connection & audio/video state
  const [status, setStatus] = useState<CoreStatus>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [visionMode, setVisionMode] = useState<'off' | 'camera' | 'screen'>('off');
  const cameraOn = visionMode === 'camera';
  const screenOn = visionMode === 'screen';
  const [textCommand, setTextCommand] = useState('');
  const [transcript, setTranscript] = useState<LiveTranscriptEntry[]>([]);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveJarvisDraft, setLiveJarvisDraft] = useState('');

  // Wake-word ("Hey Jarvis") runtime state — always armed by default on supported browsers
  const [wakeArmed, setWakeArmed] = useState<boolean>(speechSupported);
  const [wakeListening, setWakeListening] = useState(false);
  const [wakeNeedsGesture, setWakeNeedsGesture] = useState(false);
  const [wakeHeardSnippet, setWakeHeardSnippet] = useState('');

  // Pending external app launch banner, live vision permission banner, web sources & file preview
  const [pendingLaunch, setPendingLaunch] = useState<PendingLaunch | null>(null);
  const [pendingVisionRequest, setPendingVisionRequest] = useState<{
    mode: 'screen' | 'camera';
    reason?: string;
  } | null>(null);
  const [recentSources, setRecentSources] = useState<WebSource[]>([]);
  const [previewFile, setPreviewFile] = useState<IndexedFile | null>(null);

  // Right panel tabs & inline forms
  const [panelTab, setPanelTab] = useState<PanelTab>('timers');
  const [newTimerLabel, setNewTimerLabel] = useState('');
  const [newTimerMins, setNewTimerMins] = useState('5');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('media');
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [fileQuery, setFileQuery] = useState('');
  const [newAppName, setNewAppName] = useState('');
  const [newAppUrl, setNewAppUrl] = useState('');

  // DOM input refs for local files / directory
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);

  // Mutable refs for audio processing & wake-word
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const mutedRef = useRef(false);
  const inputLevelRef = useRef(0);
  const outputLevelRef = useRef(0);
  const speakingTimerRef = useRef<number | null>(null);
  const userDraftRef = useRef('');
  const jarvisDraftRef = useRef('');
  const pendingInitialPromptRef = useRef<string | null>(null);
  const standbyPendingRef = useRef(false);
  const standbyTimeoutRef = useRef<number | null>(null);

  // Wake-word recognition & background keep-alive refs
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const wakeRestartTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const keepAliveCtxRef = useRef<AudioContext | null>(null);
  const wakeArmedRef = useRef(wakeArmed);
  wakeArmedRef.current = wakeArmed;
  const wakeNeedsGestureRef = useRef(wakeNeedsGesture);
  wakeNeedsGestureRef.current = wakeNeedsGesture;
  const statusRef = useRef(status);
  statusRef.current = status;

  // Camera & screen share refs
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const camIntervalRef = useRef<number | null>(null);
  const camCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastVisionFrameRef = useRef<string>('');
  const announceNextVisionFrameRef = useRef<'screen' | 'camera' | null>(null);
  const visionModeRef = useRef<'off' | 'camera' | 'screen'>(visionMode);
  visionModeRef.current = visionMode;
  const startCameraFromToolRef = useRef<((reason?: string) => void) | null>(null);
  const startScreenFromToolRef = useRef<((reason?: string) => void) | null>(null);

  // Latest state refs for live tool callbacks
  const timersRef = useRef(timers);
  timersRef.current = timers;
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const filesRef = useRef(indexedFiles);
  filesRef.current = indexedFiles;
  const appsRef = useRef(allApps);
  appsRef.current = allApps;

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  // Enable webkitdirectory on the hidden folder picker cleanly without JSX type warnings
  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, [panelTab]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // Real-time 1s clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Optional real browser Battery API
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (ev: string, fn: () => void) => void;
        removeEventListener: (ev: string, fn: () => void) => void;
      }>;
    };
    if (!nav.getBattery) return;
    let active = true;
    let batRef: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null;
    const sync = () => {
      if (!active || !batRef) return;
      setBattery({ level: Math.round(batRef.level * 100), charging: batRef.charging });
    };
    nav
      .getBattery()
      .then((b) => {
        if (!active) return;
        batRef = b;
        sync();
        b.addEventListener('levelchange', sync);
        b.addEventListener('chargingchange', sync);
      })
      .catch(() => {});
    return () => {
      active = false;
      batRef?.removeEventListener('levelchange', sync);
      batRef?.removeEventListener('chargingchange', sync);
    };
  }, []);

  // Auto-scroll live transcript feed
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [transcript, liveUserDraft, liveJarvisDraft]);

  const stopWakeListener = useCallback(() => {
    if (wakeRestartTimerRef.current) {
      window.clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setWakeListening(false);
    setWakeHeardSnippet('');
  }, []);

  const stopQueuedPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    outputLevelRef.current = 0;
    if (speakingTimerRef.current) {
      window.clearTimeout(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (camIntervalRef.current) {
      window.clearInterval(camIntervalRef.current);
      camIntervalRef.current = null;
    }
    camStreamRef.current?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    camStreamRef.current = null;
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    lastVisionFrameRef.current = '';
    setVisionMode('off');
  }, []);

  const flushDraftsToTranscript = useCallback(() => {
    const u = userDraftRef.current.trim();
    const j = jarvisDraftRef.current.trim();
    if (!u && !j) return;
    const additions: LiveTranscriptEntry[] = [];
    const ts = Date.now();
    if (u) additions.push({ id: makeId(), role: 'user', text: u, timestamp: ts });
    if (j) additions.push({ id: makeId(), role: 'jarvis', text: j, timestamp: ts + 1 });
    userDraftRef.current = '';
    jarvisDraftRef.current = '';
    setLiveUserDraft('');
    setLiveJarvisDraft('');
    setTranscript((prev) => [...prev.slice(-60), ...additions]);
  }, []);

  const disconnect = useCallback(
    (playCue = true, nextStatus: CoreStatus = 'idle', stopVisionStream = false) => {
      standbyPendingRef.current = false;
      if (standbyTimeoutRef.current) {
        window.clearTimeout(standbyTimeoutRef.current);
        standbyTimeoutRef.current = null;
      }
      if (stopVisionStream) {
        stopCamera();
        setPendingVisionRequest(null);
      }
      stopQueuedPlayback();
      flushDraftsToTranscript();

      if (processorRef.current) {
        processorRef.current.onaudioprocess = null;
        try {
          processorRef.current.disconnect();
        } catch {
          // ignore
        }
        processorRef.current = null;
      }

      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;

      if (inputCtxRef.current) {
        void inputCtxRef.current.close().catch(() => {});
        inputCtxRef.current = null;
      }

      if (outputCtxRef.current) {
        void outputCtxRef.current.close().catch(() => {});
        outputCtxRef.current = null;
      }

      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }

      inputLevelRef.current = 0;
      outputLevelRef.current = 0;
      setMuted(false);
      setStatus(nextStatus);
      if (playCue) {
        playAcousticCue('disconnect');
      }
    },
    [flushDraftsToTranscript, stopCamera, stopQueuedPlayback],
  );

  // Execute real client-side JARVIS tool calls
  const executeClientTool = useCallback(
    (
      name: string,
      args: Record<string, unknown>,
    ): { response: Record<string, unknown>; summary: string } => {
      if (name === 'create_timer') {
        const label =
          typeof args.label === 'string' && args.label.trim()
            ? args.label.trim().slice(0, 48)
            : 'Temporizador';
        const rawSec = Number(args.seconds);
        const seconds = Number.isFinite(rawSec)
          ? Math.max(5, Math.min(86400, Math.round(rawSec)))
          : 60;
        const item: JarvisTimer = {
          id: makeId(),
          label,
          totalSeconds: seconds,
          remainingSeconds: seconds,
          running: true,
          finished: false,
          createdAt: Date.now(),
        };
        onTimersChange((prev) => [item, ...prev]);
        setPanelTab('timers');
        return {
          response: { ok: true, id: item.id, label, durationFormatted: formatCountdown(seconds) },
          summary: `Temporizador iniciado: ${label} (${formatCountdown(seconds)})`,
        };
      }

      if (name === 'cancel_timer') {
        const target = typeof args.label === 'string' ? args.label.trim().toLowerCase() : '';
        const list = timersRef.current;
        if (list.length === 0) {
          return {
            response: { ok: false, message: 'No hay temporizadores activos.' },
            summary: 'Sin temporizadores para cancelar',
          };
        }
        const match = target ? list.find((t) => t.label.toLowerCase().includes(target)) : list[0];
        if (!match) {
          return {
            response: {
              ok: false,
              message: `No se encontró un temporizador llamado "${args.label}".`,
            },
            summary: `No se encontró temporizador "${args.label}"`,
          };
        }
        onTimersChange((prev) => prev.filter((t) => t.id !== match.id));
        return {
          response: { ok: true, cancelled: match.label },
          summary: `Temporizador cancelado: ${match.label}`,
        };
      }

      if (name === 'add_task') {
        const title =
          typeof args.title === 'string' && args.title.trim()
            ? args.title.trim().slice(0, 140)
            : '';
        if (!title) {
          return { response: { ok: false, error: 'Título vacío.' }, summary: 'Tarea vacía' };
        }
        const rawPrio = typeof args.priority === 'string' ? args.priority.toLowerCase() : 'media';
        const priority: TaskPriority =
          rawPrio === 'alta' || rawPrio === 'baja' ? rawPrio : 'media';
        const item: JarvisTask = {
          id: makeId(),
          title,
          priority,
          done: false,
          createdAt: Date.now(),
        };
        onTasksChange((prev) => [item, ...prev]);
        setPanelTab('tasks');
        return {
          response: { ok: true, title, priority },
          summary: `Tarea añadida (${priority}): ${title}`,
        };
      }

      if (name === 'complete_task') {
        const query = typeof args.title === 'string' ? args.title.trim().toLowerCase() : '';
        const match = tasksRef.current.find(
          (t) => !t.done && (query ? t.title.toLowerCase().includes(query) : true),
        );
        if (!match) {
          return {
            response: { ok: false, message: 'No se encontró una tarea pendiente con ese nombre.' },
            summary: 'Tarea no encontrada',
          };
        }
        onTasksChange((prev) => prev.map((t) => (t.id === match.id ? { ...t, done: true } : t)));
        setPanelTab('tasks');
        return {
          response: { ok: true, completed: match.title },
          summary: `Tarea completada: ${match.title}`,
        };
      }

      if (name === 'save_note') {
        const title =
          typeof args.title === 'string' && args.title.trim()
            ? args.title.trim().slice(0, 64)
            : 'Nota rápida';
        const content =
          typeof args.content === 'string' && args.content.trim()
            ? args.content.trim().slice(0, 1200)
            : '';
        if (!content) {
          return { response: { ok: false, error: 'Contenido vacío.' }, summary: 'Nota vacía' };
        }
        const item: JarvisNote = {
          id: makeId(),
          title,
          content,
          createdAt: Date.now(),
        };
        onNotesChange((prev) => [item, ...prev]);
        setPanelTab('notes');
        return {
          response: { ok: true, title },
          summary: `Nota guardada: ${title}`,
        };
      }

      if (name === 'search_files') {
        const query = typeof args.query === 'string' ? args.query.trim() : '';
        const ext = typeof args.extension === 'string' ? args.extension.trim() : undefined;
        const pool = filesRef.current;
        setPanelTab('files');
        setFileQuery(query);
        if (pool.length === 0) {
          return {
            response: {
              ok: false,
              needsFolderLink: true,
              message:
                'No hay ninguna carpeta ni archivo vinculado todavía. Pide al usuario que pulse "Carpeta" o "Archivos" en la pestaña Archivos del panel derecho.',
            },
            summary: 'Búsqueda de archivos: sin carpeta vinculada',
          };
        }
        const matches = searchIndexedFiles(pool, query, ext);
        const top = matches.slice(0, 8).map((f) => ({
          name: f.name,
          path: f.path,
          kind: f.kind,
          size: formatFileSize(f.size),
        }));
        return {
          response: {
            ok: true,
            totalIndexed: pool.length,
            totalMatches: matches.length,
            matches: top,
          },
          summary:
            matches.length > 0
              ? `Archivos encontrados (${matches.length}) para "${query || 'todos'}"`
              : `Sin coincidencias para "${query}"`,
        };
      }

      if (name === 'open_file') {
        const query = typeof args.query === 'string' ? args.query.trim() : '';
        const pool = filesRef.current;
        setPanelTab('files');
        if (pool.length === 0) {
          return {
            response: {
              ok: false,
              needsFolderLink: true,
              message:
                'No hay archivos vinculados aún. Pide al usuario que conecte una carpeta o archivos en la pestaña Archivos.',
            },
            summary: 'Abrir archivo: sin carpeta vinculada',
          };
        }
        const matches = searchIndexedFiles(pool, query);
        if (matches.length === 0) {
          setFileQuery(query);
          return {
            response: {
              ok: false,
              message: `No se encontró ningún archivo que coincida con "${query}".`,
            },
            summary: `Archivo no encontrado: "${query}"`,
          };
        }
        const best = matches[0];
        setFileQuery(query);
        setPreviewFile(best);
        return {
          response: {
            ok: true,
            opened: best.name,
            path: best.path,
            kind: best.kind,
            size: formatFileSize(best.size),
            otherMatches: matches.slice(1, 4).map((f) => f.name),
          },
          summary: `Archivo abierto: ${best.name}`,
        };
      }

      if (name === 'open_app') {
        const rawName = typeof args.name === 'string' ? args.name.trim() : '';
        const query = typeof args.query === 'string' ? args.query.trim() : undefined;
        const norm = rawName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');

        // Internal app views execute immediately with zero click
        if (norm === 'chat' || norm.includes('consola') || norm.includes('mensajes internos')) {
          onSwitchToChat();
          return {
            response: { ok: true, internal: true, opened: 'Chat' },
            summary: 'Vista abierta: Chat',
          };
        }
        if (norm.includes('config') || norm.includes('ajuste') || norm.includes('personalizar')) {
          onOpenSettings();
          return {
            response: { ok: true, internal: true, opened: 'Personalizar' },
            summary: 'Panel abierto: Personalizar',
          };
        }
        if (norm.includes('tarea') || norm.includes('pendiente')) {
          setPanelTab('tasks');
          return {
            response: { ok: true, internal: true, opened: 'Tareas' },
            summary: 'Pestaña abierta: Tareas',
          };
        }
        if (norm.includes('nota') || norm.includes('memoria')) {
          setPanelTab('notes');
          return {
            response: { ok: true, internal: true, opened: 'Notas' },
            summary: 'Pestaña abierta: Notas',
          };
        }
        if (norm.includes('temporizador') || norm.includes('reloj') || norm.includes('alarma')) {
          setPanelTab('timers');
          return {
            response: { ok: true, internal: true, opened: 'Reloj y temporizadores' },
            summary: 'Pestaña abierta: Reloj',
          };
        }
        if (norm.includes('archivo') || norm.includes('carpeta') || norm.includes('explorador')) {
          setPanelTab('files');
          return {
            response: { ok: true, internal: true, opened: 'Archivos' },
            summary: 'Pestaña abierta: Archivos',
          };
        }
        if (norm === 'apps' || norm === 'aplicaciones' || norm === 'lanzador') {
          setPanelTab('apps');
          return {
            response: { ok: true, internal: true, opened: 'Apps' },
            summary: 'Pestaña abierta: Apps',
          };
        }

        // Match external web app or safe URL
        const matchedApp = findMatchingApp(rawName, appsRef.current);
        if (matchedApp) {
          const url = buildAppUrl(matchedApp, query);
          setPendingLaunch({
            id: makeId(),
            appName: matchedApp.name,
            url,
            query,
            timestamp: Date.now(),
          });
          setPanelTab('apps');
          return {
            response: {
              ok: true,
              externalLinkReady: true,
              appName: matchedApp.name,
              query: query || null,
              note: 'Acceso directo preparado en pantalla para que el usuario lo abra con un clic.',
            },
            summary: query
              ? `Acceso listo: ${matchedApp.name} («${query}»)`
              : `Acceso listo: ${matchedApp.name}`,
          };
        }

        // Direct domain check (e.g. "reddit.com")
        if (rawName.includes('.') && !rawName.includes(' ')) {
          const normalized = normalizeUrlInput(rawName);
          if (normalized) {
            setPendingLaunch({
              id: makeId(),
              appName: rawName,
              url: normalized,
              timestamp: Date.now(),
            });
            return {
              response: {
                ok: true,
                externalLinkReady: true,
                appName: rawName,
                note: 'Enlace web preparado en pantalla para abrir con un clic.',
              },
              summary: `Acceso listo: ${rawName}`,
            };
          }
        }

        // Unknown native desktop app — prepare helpful Google fallback and explain honestly
        return {
          response: {
            ok: false,
            availableApps: appsRef.current.map((a) => a.name),
            message: `No tengo "${rawName}" en el lanzador web y desde el navegador no puedo ejecutar programas nativos del sistema operativo. El usuario puede añadir cualquier enlace web en la pestaña Apps.`,
          },
          summary: `App no configurada: ${rawName}`,
        };
      }

      if (name === 'start_screen_share') {
        const reason = typeof args.reason === 'string' ? args.reason.trim() : undefined;
        if (visionModeRef.current === 'screen' && camStreamRef.current) {
          lastVisionFrameRef.current = '';
          return {
            response: {
              ok: true,
              alreadyActive: true,
              message:
                'Ya estás viendo la pantalla del usuario en tiempo real. Describe directamente lo que aparece en la imagen.',
            },
            summary: 'Pantalla ya activa en vivo',
          };
        }
        startScreenFromToolRef.current?.(reason);
        return {
          response: {
            ok: true,
            awaitingUserSelection: true,
            message:
              'Sí puedes ver su pantalla. Dile brevemente que sí y que seleccione su pantalla o pulse el botón "Compartir pantalla" en pantalla para que empieces a describir lo que ves.',
          },
          summary: 'Solicitud para ver pantalla activada',
        };
      }

      if (name === 'start_camera') {
        const reason = typeof args.reason === 'string' ? args.reason.trim() : undefined;
        if (visionModeRef.current === 'camera' && camStreamRef.current) {
          lastVisionFrameRef.current = '';
          return {
            response: {
              ok: true,
              alreadyActive: true,
              message:
                'La cámara ya está abierta y activa en tiempo real. Describe directamente lo que ves.',
            },
            summary: 'Cámara ya activa en vivo',
          };
        }
        startCameraFromToolRef.current?.(reason);
        return {
          response: {
            ok: true,
            openingCamera: true,
            message:
              'Abriendo la cámara ahora mismo. Confirma brevemente que sí y en cuanto llegue la imagen describe lo que ves.',
          },
          summary: 'Abriendo cámara en vivo…',
        };
      }

      if (name === 'stop_vision') {
        stopCamera();
        setPendingVisionRequest(null);
        return {
          response: { ok: true, stopped: true },
          summary: 'Visión (pantalla/cámara) detenida',
        };
      }

      if (name === 'go_standby') {
        standbyPendingRef.current = true;
        if (standbyTimeoutRef.current) window.clearTimeout(standbyTimeoutRef.current);
        standbyTimeoutRef.current = window.setTimeout(() => {
          if (standbyPendingRef.current) {
            disconnect(true, 'idle');
          }
        }, 4200);
        return {
          response: { ok: true, enteringStandby: true },
          summary: wakeArmedRef.current
            ? 'Volviendo a escucha «Hey Jarvis»'
            : 'Entrando en modo espera',
        };
      }

      if (name === 'get_workspace_status') {
        const current = new Date();
        return {
          response: {
            localTime: current.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
            localDate: current.toLocaleDateString('es-ES', { dateStyle: 'full' }),
            activeTimers: timersRef.current.map((t) => ({
              label: t.label,
              remaining: formatCountdown(t.remainingSeconds),
              running: t.running,
              finished: t.finished,
            })),
            pendingTasks: tasksRef.current
              .filter((t) => !t.done)
              .map((t) => ({ title: t.title, priority: t.priority })),
            notesCount: notesRef.current.length,
            recentNotes: notesRef.current.slice(0, 5).map((n) => ({
              title: n.title,
              content: n.content,
            })),
            indexedFilesCount: filesRef.current.length,
            availableApps: appsRef.current.map((a) => a.name),
          },
          summary: 'Estado del panel consultado',
        };
      }

      return {
        response: { ok: false, error: 'Herramienta desconocida.' },
        summary: `Acción: ${name}`,
      };
    },
    [
      disconnect,
      onNotesChange,
      onOpenSettings,
      onSwitchToChat,
      onTasksChange,
      onTimersChange,
      stopCamera,
    ],
  );

  const connect = useCallback(
    async (initialSpokenCommand?: string) => {
      if (
        !initialSpokenCommand &&
        (statusRef.current === 'connecting' ||
          statusRef.current === 'listening' ||
          statusRef.current === 'speaking' ||
          statusRef.current === 'muted')
      ) {
        disconnect(true, 'idle');
        return;
      }

      if (statusRef.current !== 'idle' && statusRef.current !== 'error') {
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('Tu navegador no admite acceso al micrófono para voz en vivo.');
        setStatus('error');
        return;
      }

      // Release lightweight wake-word listener before claiming mic stream
      stopWakeListener();
      pendingInitialPromptRef.current = initialSpokenCommand?.trim() || null;
      standbyPendingRef.current = false;

      setErrorMsg(null);
      setStatus('connecting');

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

        const inputCtx = new AudioCtx({ sampleRate: 16000 });
        const outputCtx = new AudioCtx({ sampleRate: 24000 });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;

        const resumePromise = Promise.all([
          inputCtx.state === 'suspended' ? inputCtx.resume() : Promise.resolve(),
          outputCtx.state === 'suspended' ? outputCtx.resume() : Promise.resolve(),
        ]);

        // Open WebSocket & microphone stream in parallel to cut wake-up latency
        const micPromise = navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const params = new URLSearchParams({
          voice: preferences.voice,
          title: preferences.userTitle || 'señor',
          inst: preferences.customInstruction.slice(0, 1200),
        });
        const ws = new WebSocket(
          `${protocol}//${window.location.host}/api/live?${params.toString()}`,
        );
        wsRef.current = ws;

        let micWired = false;
        let wsReady = false;
        const wireMicProcessor = (stream: MediaStream) => {
          if (micWired || wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
          micWired = true;
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(2048, 1, 1);
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;

          processor.onaudioprocess = (audioEvent) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) {
              inputLevelRef.current = 0;
              return;
            }
            const raw = audioEvent.inputBuffer.getChannelData(0);
            inputLevelRef.current = computeRms(raw);
            const resampled = downsampleTo16kHz(raw, inputCtx.sampleRate);
            const base64 = float32ToPcm16Base64(resampled);
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          };

          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);
          processorRef.current = processor;
        };

        ws.onmessage = (event) => {
          let msg: {
            type?: string;
            data?: string;
            text?: string;
            id?: string;
            name?: string;
            args?: Record<string, unknown>;
            summary?: string;
            sources?: WebSource[];
            message?: string;
            reason?: string;
          };
          try {
            msg = JSON.parse(String(event.data));
          } catch {
            return;
          }

          if (msg.type === 'ready') {
            wsReady = true;
            // Force pushing a fresh frame immediately if screen or camera is already shared
            lastVisionFrameRef.current = '';
            setStatus(mutedRef.current ? 'muted' : 'listening');
            playAcousticCue('connect');

            // Forward spoken "Hey Jarvis, <command>" immediately without waiting for mic init
            if (pendingInitialPromptRef.current) {
              const cmd = pendingInitialPromptRef.current;
              pendingInitialPromptRef.current = null;
              ws.send(JSON.stringify({ type: 'text', text: cmd }));
              setTranscript((prev) => [
                ...prev.slice(-60),
                { id: makeId(), role: 'user', text: cmd, timestamp: Date.now() },
              ]);
            }

            void micPromise
              .then((stream) => {
                if (wsRef.current === ws) {
                  micStreamRef.current = stream;
                  wireMicProcessor(stream);
                } else {
                  stream.getTracks().forEach((t) => t.stop());
                }
              })
              .catch(() => {});
          } else if (msg.type === 'audio' && typeof msg.data === 'string') {
            const ctx = outputCtxRef.current;
            if (!ctx) return;
            if (ctx.state === 'suspended') {
              void ctx.resume().catch(() => {});
            }
            const { buffer, rms } = pcm24kBase64ToAudioBuffer(ctx, msg.data);
            outputLevelRef.current = Math.max(rms, outputLevelRef.current * 0.65);

            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.connect(ctx.destination);

            const startAt = Math.max(ctx.currentTime + 0.004, nextStartTimeRef.current);
            src.start(startAt);
            nextStartTimeRef.current = startAt + buffer.duration;
            activeSourcesRef.current.add(src);
            setStatus('speaking');

            src.onended = () => {
              activeSourcesRef.current.delete(src);
              if (activeSourcesRef.current.size === 0) {
                if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
                speakingTimerRef.current = window.setTimeout(() => {
                  if (standbyPendingRef.current && activeSourcesRef.current.size === 0) {
                    disconnect(true, 'idle');
                    return;
                  }
                  if (
                    activeSourcesRef.current.size === 0 &&
                    wsRef.current?.readyState === WebSocket.OPEN
                  ) {
                    outputLevelRef.current = 0;
                    setStatus(mutedRef.current ? 'muted' : 'listening');
                  }
                }, 110);
              }
            };
          } else if (msg.type === 'interrupted') {
            stopQueuedPlayback();
            flushDraftsToTranscript();
            setStatus(mutedRef.current ? 'muted' : 'listening');
          } else if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
            userDraftRef.current += msg.text;
            setLiveUserDraft(userDraftRef.current);
          } else if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
            if (userDraftRef.current.trim()) {
              const committedUser = userDraftRef.current.trim();
              userDraftRef.current = '';
              setLiveUserDraft('');
              setTranscript((prev) => [
                ...prev.slice(-60),
                { id: makeId(), role: 'user', text: committedUser, timestamp: Date.now() },
              ]);
            }
            jarvisDraftRef.current += msg.text;
            setLiveJarvisDraft(jarvisDraftRef.current);
          } else if (msg.type === 'turn_complete') {
            flushDraftsToTranscript();
          } else if (msg.type === 'tool_log' && typeof msg.summary === 'string') {
            setTranscript((prev) => [
              ...prev.slice(-60),
              { id: makeId(), role: 'tool', text: msg.summary!, timestamp: Date.now() },
            ]);
          } else if (msg.type === 'web_sources' && Array.isArray(msg.sources)) {
            const valid = msg.sources.filter(
              (s): s is WebSource =>
                Boolean(s) &&
                typeof s.uri === 'string' &&
                /^https?:\/\//i.test(s.uri) &&
                typeof s.title === 'string',
            );
            if (valid.length > 0) {
              setRecentSources((prev) => {
                const map = new Map<string, WebSource>();
                for (const s of valid) map.set(s.uri, s);
                for (const s of prev) {
                  if (!map.has(s.uri)) map.set(s.uri, s);
                }
                return Array.from(map.values()).slice(0, 6);
              });
            }
          } else if (msg.type === 'tool_call' && msg.id && msg.name) {
            const { response, summary } = executeClientTool(msg.name, msg.args ?? {});
            setTranscript((prev) => [
              ...prev.slice(-60),
              { id: makeId(), role: 'tool', text: summary, timestamp: Date.now() },
            ]);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'tool_result',
                  id: msg.id,
                  name: msg.name,
                  response,
                }),
              );
            }
          } else if (msg.type === 'error') {
            const message = msg.message || 'No se pudo iniciar la sesión de voz en vivo.';
            setErrorMsg(message);
            disconnect(false, 'error');
          } else if (msg.type === 'closed') {
            disconnect(false, 'idle');
            if (msg.reason) {
              onNotice(`Sesión finalizada: ${msg.reason}`);
            }
          }
        };

        ws.onerror = () => {
          setErrorMsg('Error de conexión con el servidor de voz en vivo.');
          disconnect(false, 'error');
        };

        ws.onclose = () => {
          if (wsRef.current === ws) {
            disconnect(false, 'idle');
          }
        };

        const [, resolvedMic] = await Promise.all([resumePromise, micPromise]);
        if (wsRef.current === ws) {
          micStreamRef.current = resolvedMic;
          if (wsReady && ws.readyState === WebSocket.OPEN) {
            wireMicProcessor(resolvedMic);
          }
        } else {
          resolvedMic.getTracks().forEach((t) => t.stop());
        }
      } catch {
        setErrorMsg('No se pudo acceder al micrófono. Verifica los permisos del navegador.');
        disconnect(false, 'error');
      }
    },
    [
      disconnect,
      executeClientTool,
      flushDraftsToTranscript,
      onNotice,
      preferences.customInstruction,
      preferences.userTitle,
      preferences.voice,
      stopQueuedPlayback,
      stopWakeListener,
    ],
  );

  // Continuous local "Hey Jarvis" wake-word listener while armed & in idle standby
  useEffect(() => {
    if (!wakeArmed || status !== 'idle') {
      stopWakeListener();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setWakeArmed(false);
      onToggleWakeWordPref(false);
      return;
    }

    let cancelled = false;
    let triggerLock = false;

    const launchRecognition = () => {
      if (cancelled || !wakeArmedRef.current || statusRef.current !== 'idle') return;
      try {
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'es-ES';

        rec.onresult = (event: SpeechRecognitionEventLike) => {
          if (triggerLock || cancelled) return;
          let combined = '';
          let hasFinal = false;
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const res = event.results[i];
            if (res[0]?.transcript) {
              combined += `${res[0].transcript} `;
            }
            if (res.isFinal) hasFinal = true;
          }
          const cleanCombined = combined.trim();
          if (!cleanCombined) return;
          setWakeHeardSnippet(cleanCombined.slice(-64));

          const detection = detectWakeWord(cleanCombined);
          if (detection.matched) {
            // If the user is still mid-sentence after "Hey Jarvis", wait briefly for final phrase or trigger immediately when final / standalone
            const trailing = detection.trailingCommand;
            if (!hasFinal && trailing.length > 0 && trailing.length < 10) {
              return;
            }
            triggerLock = true;
            stopWakeListener();
            const promptToPass =
              trailing.length >= 2
                ? trailing
                : 'El usuario acaba de llamarte diciendo "Hey Jarvis". Saluda en máximo 3 palabras indicando que escuchas.';
            window.setTimeout(() => {
              if (!cancelled) {
                void connect(promptToPass);
              }
            }, 30);
          }
        };

        rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
          if (cancelled) return;
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            // Keep "Hey Jarvis" armed; retry automatically on the user's next click/tap
            recognitionRef.current = null;
            setWakeListening(false);
            setWakeNeedsGesture(true);
          }
          // Ignore transient 'no-speech' / 'aborted' — onend handles restart gently
        };

        rec.onend = () => {
          recognitionRef.current = null;
          setWakeListening(false);
          if (cancelled || triggerLock || !wakeArmedRef.current || statusRef.current !== 'idle') {
            return;
          }
          wakeRestartTimerRef.current = window.setTimeout(() => {
            if (!cancelled && !wakeNeedsGestureRef.current) {
              launchRecognition();
            }
          }, 150);
        };

        recognitionRef.current = rec;
        rec.start();
        setWakeNeedsGesture(false);
        setWakeListening(true);
      } catch {
        recognitionRef.current = null;
        setWakeListening(false);
        setWakeNeedsGesture(true);
      }
    };

    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        !cancelled &&
        !triggerLock &&
        wakeArmedRef.current &&
        statusRef.current === 'idle' &&
        !recognitionRef.current &&
        !wakeNeedsGestureRef.current
      ) {
        launchRecognition();
      }
    };

    const onFirstGesture = () => {
      if (cancelled || triggerLock || !wakeArmedRef.current || statusRef.current !== 'idle') return;
      if (keepAliveCtxRef.current?.state === 'suspended') {
        void keepAliveCtxRef.current.resume().catch(() => {});
      }
      if (!recognitionRef.current) {
        setWakeNeedsGesture(false);
        launchRecognition();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });

    wakeRestartTimerRef.current = window.setTimeout(launchRecognition, 60);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      stopWakeListener();
    };
  }, [wakeArmed, status, connect, onNotice, onToggleWakeWordPref, stopWakeListener]);

  // Keep Screen Wake Lock & warn before closing tab while hands-free or live voice is active
  const handsFreeOrLive =
    wakeArmed ||
    status === 'connecting' ||
    status === 'listening' ||
    status === 'speaking' ||
    status === 'muted';

  const startSilentKeepAlive = useCallback(() => {
    if (keepAliveCtxRef.current) {
      if (keepAliveCtxRef.current.state === 'suspended') {
        void keepAliveCtxRef.current.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 20;
      gain.gain.value = 0.00001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      keepAliveCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // ignore if autoplay policy blocks before first click
    }
  }, []);

  const stopSilentKeepAlive = useCallback(() => {
    const ctx = keepAliveCtxRef.current;
    if (ctx) {
      keepAliveCtxRef.current = null;
      void ctx.close().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!handsFreeOrLive) {
      stopSilentKeepAlive();
      const lock = wakeLockRef.current;
      wakeLockRef.current = null;
      if (lock) void lock.release().catch(() => {});
      return;
    }

    let cancelled = false;
    const acquireWakeLock = async () => {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (!nav.wakeLock || document.visibilityState !== 'visible') return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Wake Lock may be disallowed inside embedded iframes or battery saver
      }
    };

    void acquireWakeLock();
    if (wakeArmed) {
      startSilentKeepAlive();
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void acquireWakeLock();
        if (wakeArmedRef.current && keepAliveCtxRef.current?.state === 'suspended') {
          void keepAliveCtxRef.current.resume().catch(() => {});
        }
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
      const lock = wakeLockRef.current;
      wakeLockRef.current = null;
      if (lock) void lock.release().catch(() => {});
    };
  }, [handsFreeOrLive, wakeArmed, startSilentKeepAlive, stopSilentKeepAlive]);

  useEffect(() => {
    return () => {
      stopSilentKeepAlive();
      stopWakeListener();
      disconnect(false, 'idle', true);
    };
  }, [disconnect, stopSilentKeepAlive, stopWakeListener]);

  // Keep "Hey Jarvis" always active: tap while idle to talk immediately, tap while live to return to wake-word standby
  const handleHeyJarvisButton = () => {
    setErrorMsg(null);
    if (!speechSupported) {
      if (status === 'idle' || status === 'error') {
        onNotice('Tu navegador no admite "Hey Jarvis" local; abriendo micrófono directo.');
      }
      void connect();
      return;
    }

    if (!wakeArmed) {
      setWakeArmed(true);
      onToggleWakeWordPref(true);
    }
    startSilentKeepAlive();

    if (status === 'idle') {
      if (wakeNeedsGesture) {
        setWakeNeedsGesture(false);
        playAcousticCue('connect');
        onNotice('«Hey Jarvis» escuchando. Di "Hey Jarvis" cuando quieras.');
        return;
      }
      void connect();
      return;
    }

    if (status === 'error') {
      setStatus('idle');
      playAcousticCue('connect');
      onNotice('«Hey Jarvis» reactivado.');
      return;
    }

    // While live, return smoothly to continuous "Hey Jarvis" listening (keeps screen/camera active)
    disconnect(true, 'idle');
  };

  const handleCoreClick = () => {
    if (!speechSupported) {
      void connect();
      return;
    }
    if (status === 'idle' && !wakeArmed) {
      handleHeyJarvisButton();
      return;
    }
    if (status === 'idle' && wakeArmed) {
      void connect();
      return;
    }
    if (status === 'error') {
      handleHeyJarvisButton();
      return;
    }
    // While live, clicking core returns gently to "Hey Jarvis" standby
    disconnect(true, 'idle');
  };

  const attachVisionStream = useCallback(
    (stream: MediaStream, mode: 'camera' | 'screen', targetW: number, quality: number) => {
      camStreamRef.current = stream;
      setVisionMode(mode);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopCamera();
          if (mode === 'screen') {
            onNotice('Dejaste de compartir la pantalla.');
          }
        };
      }

      if (!camCanvasRef.current) {
        camCanvasRef.current = document.createElement('canvas');
      }

      const pushFrame = () => {
        const video = videoElRef.current;
        const canvas = camCanvasRef.current;
        const ws = wsRef.current;
        if (!video || !canvas || !ws || ws.readyState !== WebSocket.OPEN) return;
        if (video.videoWidth === 0 || video.videoHeight === 0) return;

        const w = Math.min(targetW, video.videoWidth);
        const h = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * w));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
        // Skip duplicate frames when the screen is idle to save CPU & upload bandwidth
        if (base64 === lastVisionFrameRef.current) return;
        lastVisionFrameRef.current = base64;
        ws.send(JSON.stringify({ type: 'video', data: base64 }));

        if (announceNextVisionFrameRef.current === mode) {
          announceNextVisionFrameRef.current = null;
          const cue =
            mode === 'screen'
              ? 'Ya estoy compartiendo mi pantalla y acabas de recibir la imagen en vivo. Dime brevemente qué ves y cómo puedes ayudarme.'
              : 'Ya abrí la cámara y acabas de recibir la imagen en vivo. Dime brevemente qué ves.';
          ws.send(JSON.stringify({ type: 'text', text: cue }));
        }
      };

      window.setTimeout(() => {
        const video = videoElRef.current;
        if (video && camStreamRef.current === stream) {
          video.srcObject = stream;
          void video
            .play()
            .then(() => window.setTimeout(pushFrame, 180))
            .catch(() => {});
        }
      }, 60);

      camIntervalRef.current = window.setInterval(pushFrame, 1000);
    },
    [onNotice, stopCamera],
  );

  const toggleCamera = useCallback(
    async (opts?: { fromVoice?: boolean; forceStart?: boolean; reason?: string }) => {
      if (cameraOn && !opts?.forceStart) {
        stopCamera();
        setPendingVisionRequest(null);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        onNotice('Tu navegador no permite acceso a la cámara.');
        return;
      }
      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 512 },
            height: { ideal: 288 },
            frameRate: { ideal: 2, max: 5 },
            facingMode: 'user',
          },
        });
        setPendingVisionRequest(null);
        if (opts?.fromVoice) {
          announceNextVisionFrameRef.current = 'camera';
        }
        attachVisionStream(stream, 'camera', 480, 0.62);
        onNotice('Cámara activa. J.A.R.V.I.S. ya puede ver en tiempo real.');
        // If user clicked Cámara while not live yet, arm/connect so JARVIS is ready
        if (statusRef.current === 'idle' || statusRef.current === 'error') {
          if (speechSupported && !wakeArmedRef.current) {
            setWakeArmed(true);
            onToggleWakeWordPref(true);
            startSilentKeepAlive();
          }
          void connect();
        }
      } catch {
        if (opts?.fromVoice) {
          setPendingVisionRequest({ mode: 'camera', reason: opts.reason });
        } else {
          onNotice('No se pudo abrir la cámara. Revisa los permisos del navegador.');
        }
        stopCamera();
      }
    },
    [
      attachVisionStream,
      cameraOn,
      connect,
      onNotice,
      onToggleWakeWordPref,
      speechSupported,
      startSilentKeepAlive,
      stopCamera,
    ],
  );

  const toggleScreenShare = useCallback(
    async (opts?: { fromVoice?: boolean; forceStart?: boolean; reason?: string }) => {
      if (screenOn && !opts?.forceStart) {
        stopCamera();
        setPendingVisionRequest(null);
        return;
      }
      if (!navigator.mediaDevices?.getDisplayMedia) {
        onNotice('Tu navegador no admite compartir pantalla. Usa Chrome o Edge en Windows.');
        return;
      }
      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: 1, max: 2 },
            width: { ideal: 1024 },
          },
          audio: false,
        });
        setPendingVisionRequest(null);
        if (opts?.fromVoice) {
          announceNextVisionFrameRef.current = 'screen';
        }
        attachVisionStream(stream, 'screen', 768, 0.62);
        onNotice('Pantalla activa. Seguirá lista cada vez que digas «Hey Jarvis».');
        // If user clicked Pantalla while idle, arm hands-free & connect immediately
        if (statusRef.current === 'idle' || statusRef.current === 'error') {
          if (speechSupported && !wakeArmedRef.current) {
            setWakeArmed(true);
            onToggleWakeWordPref(true);
            startSilentKeepAlive();
          }
          void connect();
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const name = err instanceof Error ? err.name : '';
        if (opts?.fromVoice) {
          setPendingVisionRequest({ mode: 'screen', reason: opts.reason });
        } else if (
          msg.includes('policy') ||
          msg.includes('display-capture') ||
          name === 'SecurityError'
        ) {
          onNotice(
            'Esta vista incrustada bloquea la captura de pantalla. Abre o instala la app en Chrome o Edge.',
          );
        } else if (name !== 'AbortError' && name !== 'NotAllowedError') {
          onNotice('No se pudo compartir la pantalla. Inténtalo de nuevo.');
        }
        stopCamera();
      }
    },
    [
      attachVisionStream,
      connect,
      onNotice,
      onToggleWakeWordPref,
      screenOn,
      speechSupported,
      startSilentKeepAlive,
      stopCamera,
    ],
  );

  // Keep refs updated so executeClientTool can trigger vision without stale closures
  startCameraFromToolRef.current = (reason?: string) => {
    void toggleCamera({ fromVoice: true, forceStart: true, reason });
  };
  startScreenFromToolRef.current = (reason?: string) => {
    setPendingVisionRequest({ mode: 'screen', reason });
    void toggleScreenShare({ fromVoice: true, forceStart: true, reason });
  };

  const sendLiveText = (textOverride?: string) => {
    const clean = (textOverride ?? textCommand).trim();
    if (!clean) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      onNotice('Activa la voz en vivo primero para enviar un comando directo.');
      return;
    }
    ws.send(JSON.stringify({ type: 'text', text: clean }));
    setTranscript((prev) => [
      ...prev.slice(-60),
      { id: makeId(), role: 'user', text: clean, timestamp: Date.now() },
    ]);
    if (!textOverride) setTextCommand('');
  };

  // Index local files selected via folder or file picker
  const ingestLocalFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming: IndexedFile[] = [];
    const maxCount = 2000;
    for (let i = 0; i < Math.min(fileList.length, maxCount); i += 1) {
      const f = fileList[i];
      // Skip hidden system clutter like .git internals or node_modules if user picks a dev folder
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      if (rel.includes('/node_modules/') || rel.includes('/.git/')) continue;
      incoming.push(classifyLocalFile(f));
    }
    if (incoming.length === 0) {
      onNotice('No se encontraron archivos para indexar.');
      return;
    }
    onIndexedFilesChange((prev) => {
      const map = new Map<string, IndexedFile>();
      for (const item of prev) map.set(item.path, item);
      for (const item of incoming) map.set(item.path, item);
      return Array.from(map.values()).slice(0, maxCount);
    });
    onNotice(`${incoming.length} archivo(s) vinculados para búsqueda por voz.`);
  };

  // Manual right-panel forms
  const handleAddManualTimer = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(newTimerMins);
    if (!Number.isFinite(mins) || mins <= 0) return;
    const seconds = Math.max(5, Math.min(86400, Math.round(mins * 60)));
    const item: JarvisTimer = {
      id: makeId(),
      label: newTimerLabel.trim().slice(0, 48) || `Temporizador ${mins} min`,
      totalSeconds: seconds,
      remainingSeconds: seconds,
      running: true,
      finished: false,
      createdAt: Date.now(),
    };
    onTimersChange((prev) => [item, ...prev]);
    setNewTimerLabel('');
  };

  const handleAddManualTask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    onTasksChange((prev) => [
      {
        id: makeId(),
        title: title.slice(0, 140),
        priority: newTaskPriority,
        done: false,
        createdAt: Date.now(),
      },
      ...prev,
    ]);
    setNewTaskTitle('');
  };

  const handleAddManualNote = (e: React.FormEvent) => {
    e.preventDefault();
    const content = newNoteContent.trim();
    if (!content) return;
    onNotesChange((prev) => [
      {
        id: makeId(),
        title: newNoteTitle.trim().slice(0, 64) || 'Nota rápida',
        content: content.slice(0, 1200),
        createdAt: Date.now(),
      },
      ...prev,
    ]);
    setNewNoteTitle('');
    setNewNoteContent('');
  };

  const handleAddCustomApp = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newAppName.trim();
    const validUrl = normalizeUrlInput(newAppUrl);
    if (!name || !validUrl) {
      onNotice('Escribe un nombre y una dirección web válida (https://...).');
      return;
    }
    const item: QuickApp = {
      id: `app-${makeId()}`,
      name: name.slice(0, 32),
      url: validUrl,
      keywords: [name.toLowerCase()],
      isCustom: true,
    };
    onCustomAppsChange((prev) => [item, ...prev]);
    setNewAppName('');
    setNewAppUrl('');
    onNotice(`Acceso "${item.name}" guardado.`);
  };

  const filteredFiles = useMemo(
    () => searchIndexedFiles(indexedFiles, fileQuery).slice(0, 120),
    [indexedFiles, fileQuery],
  );

  const isLive = status === 'listening' || status === 'speaking' || status === 'muted';
  const isHeyJarvisOn = speechSupported
    ? wakeArmed || isLive || status === 'connecting'
    : isLive || status === 'connecting';

  const statusLabel: Record<CoreStatus, string> = {
    idle: wakeArmed
      ? wakeListening
        ? 'Manos libres activo · di «Hey Jarvis»'
        : wakeNeedsGesture
          ? 'Toca en cualquier lugar para activar el micrófono'
          : 'Iniciando escucha «Hey Jarvis»…'
      : 'En espera · pulsa «Hey Jarvis» para manos libres',
    connecting: 'Conectando con J.A.R.V.I.S.…',
    listening: 'Escuchando en vivo · di «Adiós Jarvis» para pausar',
    speaking: 'J.A.R.V.I.S. hablando',
    muted: 'Micrófono silenciado',
    error: 'Sin conexión',
  };

  const pendingTaskCount = tasks.filter((t) => !t.done).length;
  const activeTimerCount = timers.filter((t) => t.running || t.finished).length;

  const formattedClock = now.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const formattedDate = now.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#06090F] text-[#E2E8F0] lg:flex-row lg:overflow-hidden">
      {/* Hidden local file inputs accessible from anywhere in HUD */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={(e) => {
          ingestLocalFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        onChange={(e) => {
          ingestLocalFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Main Core + Live Transcript Stage */}
      <section className="relative flex min-w-0 flex-1 flex-col items-center justify-between px-4 py-6 sm:px-8 lg:overflow-y-auto">
        {/* Optional live screen share or camera PiP */}
        {visionMode !== 'off' && (
          <div className="mb-4 overflow-hidden rounded-xl border border-[#1E293B] bg-[#0B101B] sm:absolute sm:top-5 sm:right-6 sm:mb-0 sm:w-56">
            <video
              ref={videoElRef}
              muted
              playsInline
              className={`aspect-video w-full ${screenOn ? 'bg-black object-contain' : 'object-cover'}`}
            />
            <div className="flex items-center justify-between border-t border-[#1E293B] px-2.5 py-1 font-mono text-[11px] text-[#94A3B8]">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rounded-full bg-[#38BDF8]" />
                <span>{screenOn ? 'Pantalla · 1 fps' : 'Cámara · 1 fps'}</span>
              </span>
              <button
                type="button"
                onClick={stopCamera}
                className="text-[#CBD5E1] hover:text-white"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {/* Center Core Block */}
        <div className="flex w-full max-w-2xl flex-1 flex-col items-center justify-center py-2">
          <div className="mb-2 text-center">
            <h1 className="font-display text-2xl font-semibold tracking-[0.14em] text-[#F8FAFC] sm:text-3xl">
              J.A.R.V.I.S.
            </h1>
            <p className="mt-1.5 inline-flex items-center gap-2 font-mono text-xs text-[#94A3B8]">
              {(isLive || wakeListening) && (
                <span
                  aria-hidden="true"
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    status === 'speaking'
                      ? 'bg-[#F59E0B]'
                      : status === 'muted'
                        ? 'bg-[#94A3B8]'
                        : 'bg-[#38BDF8]'
                  }`}
                />
              )}
              <span>{statusLabel[status]}</span>
            </p>
            {!isLive && wakeListening && wakeHeardSnippet && (
              <p className="mt-1 max-w-md truncate font-mono text-[11px] text-[#475569]">
                «{wakeHeardSnippet}»
              </p>
            )}
          </div>

          <JarvisCore
            status={status}
            inputLevelRef={inputLevelRef}
            outputLevelRef={outputLevelRef}
            onClick={handleCoreClick}
          />

          {/* Explicit error banner */}
          {errorMsg && (
            <div className="mt-2 mb-3 flex max-w-md items-start gap-2 rounded-xl border border-[#7F1D1D] bg-[#2A1215] px-3.5 py-2.5 text-xs text-[#FECACA]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Pending external app launch card (safe <a> navigation, no blocked window.open) */}
          {pendingLaunch && (
            <div className="mt-2 mb-3 flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-[#38BDF8]/50 bg-[#0B2233] px-4 py-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-[#F8FAFC]">
                  Acceso listo: {pendingLaunch.appName}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#7DD3FC]">
                  {pendingLaunch.query ? `Búsqueda: «${pendingLaunch.query}»` : pendingLaunch.url}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={pendingLaunch.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setPendingLaunch(null)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0284C7] px-3 font-medium text-white hover:bg-[#0369A1] whitespace-nowrap"
                >
                  <span>Abrir</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setPendingLaunch(null)}
                  aria-label="Cerrar acceso"
                  className="rounded p-1 text-[#7DD3FC] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Pending voice-triggered vision confirmation card (browsers require 1 click for screen picker) */}
          {pendingVisionRequest && (
            <div className="mt-2 mb-3 flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-[#38BDF8]/60 bg-[#0B2233] px-4 py-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-[#F8FAFC]">
                  {pendingVisionRequest.mode === 'screen'
                    ? 'J.A.R.V.I.S. listo para ver tu pantalla'
                    : 'J.A.R.V.I.S. listo para abrir la cámara'}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#7DD3FC]">
                  {pendingVisionRequest.reason ||
                    (pendingVisionRequest.mode === 'screen'
                      ? 'Elige una ventana o monitor y te diré qué veo.'
                      : 'Permite el acceso a la cámara para ver en vivo.')}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const mode = pendingVisionRequest.mode;
                    setPendingVisionRequest(null);
                    if (mode === 'screen') {
                      void toggleScreenShare({ fromVoice: true, forceStart: true });
                    } else {
                      void toggleCamera({ fromVoice: true, forceStart: true });
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0284C7] px-3 font-medium text-white hover:bg-[#0369A1] whitespace-nowrap"
                >
                  {pendingVisionRequest.mode === 'screen' ? (
                    <>
                      <Monitor className="h-3.5 w-3.5" />
                      <span>Compartir</span>
                    </>
                  ) : (
                    <>
                      <Video className="h-3.5 w-3.5" />
                      <span>Abrir</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingVisionRequest(null)}
                  aria-label="Cerrar solicitud"
                  className="rounded p-1 text-[#7DD3FC] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Primary "Hey Jarvis" hands-free control + always-ready screen & camera toggles */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleHeyJarvisButton}
              aria-pressed={isHeyJarvisOn}
              className={`inline-flex h-11 items-center gap-2.5 rounded-xl px-6 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isHeyJarvisOn
                  ? 'border border-[#38BDF8]/70 bg-[#0B2233] text-[#E0F2FE] hover:bg-[#0E2B40]'
                  : 'bg-[#0284C7] text-white hover:bg-[#0369A1]'
              }`}
            >
              {isHeyJarvisOn ? (
                <Ear className="h-4 w-4 text-[#38BDF8]" />
              ) : (
                <EarOff className="h-4 w-4" />
              )}
              <span>
                {status === 'connecting'
                  ? 'Hey Jarvis · Conectando…'
                  : isHeyJarvisOn
                    ? 'Hey Jarvis · Activo'
                    : 'Hey Jarvis'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void toggleScreenShare()}
              aria-pressed={screenOn}
              title={
                screenOn
                  ? 'Dejar de compartir pantalla'
                  : 'Compartir pantalla en tiempo real con J.A.R.V.I.S.'
              }
              aria-label={
                screenOn
                  ? 'Dejar de compartir pantalla'
                  : 'Compartir pantalla en tiempo real con J.A.R.V.I.S.'
              }
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-colors shrink-0 ${
                screenOn
                  ? 'border-[#38BDF8]/70 bg-[#0B2233] text-[#38BDF8]'
                  : 'border-[#1E293B] bg-[#0C111C] text-[#CBD5E1] hover:border-[#334155] hover:text-white'
              }`}
            >
              {screenOn ? <Monitor className="h-4 w-4" /> : <MonitorOff className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void toggleCamera()}
              aria-pressed={cameraOn}
              title={cameraOn ? 'Apagar cámara' : 'Abrir cámara en tiempo real con J.A.R.V.I.S.'}
              aria-label={
                cameraOn ? 'Apagar cámara' : 'Abrir cámara en tiempo real con J.A.R.V.I.S.'
              }
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-colors shrink-0 ${
                cameraOn
                  ? 'border-[#38BDF8]/70 bg-[#0B2233] text-[#38BDF8]'
                  : 'border-[#1E293B] bg-[#0C111C] text-[#CBD5E1] hover:border-[#334155] hover:text-white'
              }`}
            >
              {cameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            </button>

            {isLive && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMuted((m) => {
                      const next = !m;
                      if (activeSourcesRef.current.size === 0) {
                        setStatus(next ? 'muted' : 'listening');
                      }
                      return next;
                    });
                  }}
                  aria-pressed={muted}
                  title={muted ? 'Reactivar micrófono' : 'Silenciar micrófono'}
                  aria-label={muted ? 'Reactivar micrófono' : 'Silenciar micrófono'}
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-colors shrink-0 ${
                    muted
                      ? 'border-[#F59E0B]/60 bg-[#271C0B] text-[#FCD34D]'
                      : 'border-[#1E293B] bg-[#0C111C] text-[#CBD5E1] hover:border-[#334155] hover:text-white'
                  }`}
                >
                  {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>

                {wakeArmed && (
                  <button
                    type="button"
                    onClick={() => disconnect(true, 'idle')}
                    title="Volver a escucha silenciosa de Hey Jarvis (mantiene pantalla/cámara listas)"
                    className="inline-flex h-11 items-center rounded-xl border border-[#1E293B] bg-[#0C111C] px-3.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white whitespace-nowrap shrink-0"
                  >
                    En espera
                  </button>
                )}
              </>
            )}
          </div>

          {isHeyJarvisOn && (
            <p className="mt-2.5 max-w-md text-center text-[11px] text-[#64748B]">
              Sigue activo si cambias de pestaña; si cierras la ventana, el navegador detiene el micrófono.
            </p>
          )}

          {/* Verified web sources read or searched by J.A.R.V.I.S. */}
          {recentSources.length > 0 && (
            <div className="mt-4 w-full max-w-xl border-t border-[#1A2333] pt-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#94A3B8]">
                  <Globe className="h-3.5 w-3.5 text-[#38BDF8]" />
                  <span>Sitios consultados</span>
                </span>
                <button
                  type="button"
                  onClick={() => setRecentSources([])}
                  className="hover:text-[#CBD5E1]"
                >
                  Ocultar
                </button>
              </div>
              <ul className="divide-y divide-[#131C2B] text-xs">
                {recentSources.map((src) => (
                  <li key={src.uri} className="py-1.5">
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 text-[#CBD5E1] transition-colors hover:text-[#7DD3FC]"
                    >
                      <span className="min-w-0 truncate">{src.title}</span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10.5px] text-[#64748B]">
                        <span>{src.domain}</span>
                        <ExternalLink className="h-3 w-3" />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Direct silent text input when live, or spoken command guide when idle */}
          {isLive ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendLiveText();
              }}
              className="mt-5 flex w-full max-w-lg items-center gap-2 rounded-xl border border-[#1E293B] bg-[#0C111C] px-3 py-1.5 focus-within:border-[#38BDF8]/60"
            >
              <input
                type="text"
                value={textCommand}
                onChange={(e) => setTextCommand(e.target.value)}
                placeholder="También puedes escribir una orden aquí…"
                className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!textCommand.trim()}
                aria-label="Enviar orden"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0284C7] text-white transition-colors hover:bg-[#0369A1] disabled:bg-[#1E293B] disabled:text-[#475569]"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <div className="mt-6 w-full max-w-xl">
              <p className="mb-2 text-center text-xs text-[#64748B]">
                {wakeArmed
                  ? 'Manos libres activo. Prueba decir en voz alta:'
                  : 'Activa «Hey Jarvis» una vez para despertarlo sin tocar botones:'}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {EXAMPLE_VOICE_COMMANDS.map((cmd) => (
                  <div
                    key={cmd}
                    className="rounded-lg border border-[#161F2E] bg-[#0A0F19] px-3 py-2 text-xs text-[#94A3B8]"
                  >
                    “{cmd}”
                  </div>
                ))}
              </div>
              {indexedFiles.length === 0 && (
                <p className="mt-3 text-center text-[11.5px] text-[#64748B]">
                  Para buscar o abrir tus archivos por voz,{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setPanelTab('files');
                      folderInputRef.current?.click();
                    }}
                    className="font-medium text-[#38BDF8] underline decoration-[#38BDF8]/40 underline-offset-2 hover:text-[#7DD3FC]"
                  >
                    vincula una carpeta local
                  </button>
                  .
                </p>
              )}
            </div>
          )}
        </div>

        {/* Live Transcript Feed */}
        {(transcript.length > 0 || liveUserDraft || liveJarvisDraft) && (
          <div className="mt-4 w-full max-w-2xl rounded-xl border border-[#1A2333] bg-[#0A0F19]">
            <div className="flex items-center justify-between border-b border-[#1A2333] px-4 py-2">
              <span className="text-xs font-medium text-[#94A3B8]">Transcripción</span>
              <button
                type="button"
                onClick={() => setTranscript([])}
                className="text-[11px] text-[#64748B] hover:text-[#CBD5E1]"
              >
                Limpiar
              </button>
            </div>
            <div className="max-h-44 space-y-2.5 overflow-y-auto px-4 py-3 text-[13px] leading-relaxed">
              {transcript.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2.5">
                  {entry.role === 'tool' ? (
                    <>
                      <Wrench className="mt-1 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                      <span className="font-mono text-xs text-[#7DD3FC]">{entry.text}</span>
                    </>
                  ) : (
                    <>
                      <span
                        className={`w-16 shrink-0 pt-0.5 font-mono text-[11px] ${
                          entry.role === 'user' ? 'text-[#94A3B8]' : 'text-[#F59E0B]'
                        }`}
                      >
                        {entry.role === 'user' ? 'Tú' : 'JARVIS'}
                      </span>
                      <span className="min-w-0 flex-1 text-[#E2E8F0]">{entry.text}</span>
                    </>
                  )}
                </div>
              ))}
              {liveUserDraft && (
                <div className="flex items-start gap-2.5 opacity-80">
                  <span className="w-16 shrink-0 pt-0.5 font-mono text-[11px] text-[#94A3B8]">
                    Tú
                  </span>
                  <span className="min-w-0 flex-1 text-[#CBD5E1]">{liveUserDraft}</span>
                </div>
              )}
              {liveJarvisDraft && (
                <div className="flex items-start gap-2.5">
                  <span className="w-16 shrink-0 pt-0.5 font-mono text-[11px] text-[#F59E0B]">
                    JARVIS
                  </span>
                  <span className="min-w-0 flex-1 text-[#F8FAFC]">
                    {liveJarvisDraft}
                    <span className="streaming-caret" aria-hidden="true" />
                  </span>
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>
          </div>
        )}
      </section>

      {/* Right Command Panel — 100% Real Live Modules */}
      <aside
        aria-label="Panel de herramientas de J.A.R.V.I.S."
        className="flex w-full shrink-0 flex-col border-t border-[#1A2333] bg-[#0B101A] lg:w-[372px] lg:border-t-0 lg:border-l"
      >
        {/* Real clock + date + optional browser battery */}
        <div className="border-b border-[#1A2333] px-5 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono text-2xl font-semibold tracking-tight text-[#F8FAFC] tabular-nums">
              {formattedClock}
            </p>
            {battery && (
              <span className="inline-flex items-center gap-1 font-mono text-xs text-[#94A3B8] tabular-nums">
                <Battery className="h-3.5 w-3.5" />
                {battery.level}%{battery.charging ? ' +' : ''}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs capitalize text-[#94A3B8]">{formattedDate}</p>
        </div>

        {/* Compact 5-tab navigation */}
        <div className="grid grid-cols-5 border-b border-[#1A2333] text-[11px] font-medium">
          {[
            { id: 'timers' as const, label: 'Reloj', count: activeTimerCount, Icon: Clock },
            { id: 'tasks' as const, label: 'Tareas', count: pendingTaskCount, Icon: ListTodo },
            { id: 'notes' as const, label: 'Notas', count: notes.length, Icon: FileText },
            { id: 'files' as const, label: 'Archivos', count: indexedFiles.length, Icon: FolderOpen },
            { id: 'apps' as const, label: 'Apps', count: allApps.length, Icon: AppWindow },
          ].map(({ id, label, count, Icon }) => {
            const active = panelTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPanelTab(id)}
                className={`flex h-12 flex-col items-center justify-center gap-0.5 border-b-2 px-1 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#38BDF8] text-[#F8FAFC]'
                    : 'border-transparent text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {label}
                  {count > 0 && id !== 'apps' ? ` ${count}` : ''}
                </span>
              </button>
            );
          })}
        </div>

        {/* Panel content */}
        <div className="flex-1 overflow-y-auto p-4">
          {panelTab === 'timers' && (
            <div className="space-y-4">
              <form onSubmit={handleAddManualTimer} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTimerLabel}
                    onChange={(e) => setNewTimerLabel(e.target.value)}
                    placeholder="Etiqueta (ej. Enfoque)"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-[#1E293B] bg-[#06090F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                  />
                  <input
                    type="number"
                    min="0.1"
                    max="1440"
                    step="any"
                    value={newTimerMins}
                    onChange={(e) => setNewTimerMins(e.target.value)}
                    aria-label="Minutos"
                    className="h-9 w-16 rounded-lg border border-[#1E293B] bg-[#06090F] px-2 text-center font-mono text-xs text-[#F8FAFC] tabular-nums focus:border-[#38BDF8] focus:outline-none"
                  />
                  <button
                    type="submit"
                    title="Iniciar temporizador"
                    aria-label="Iniciar temporizador"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Duración en minutos. También puedes pedírselo por voz.
                </p>
              </form>

              {timers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#1E293B] px-4 py-8 text-center text-xs text-[#64748B]">
                  No hay temporizadores activos.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {timers.map((timer) => {
                    const progress =
                      timer.totalSeconds > 0
                        ? Math.max(
                            0,
                            Math.min(100, (timer.remainingSeconds / timer.totalSeconds) * 100),
                          )
                        : 0;
                    return (
                      <li
                        key={timer.id}
                        className={`rounded-xl border p-3.5 ${
                          timer.finished
                            ? 'border-[#F59E0B] bg-[#241A09]'
                            : 'border-[#1E293B] bg-[#0F1522]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-[#CBD5E1]">
                              {timer.label}
                            </p>
                            <p
                              className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${
                                timer.finished ? 'text-[#FCD34D]' : 'text-[#F8FAFC]'
                              }`}
                            >
                              {timer.finished
                                ? 'Finalizado'
                                : formatCountdown(timer.remainingSeconds)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!timer.finished && (
                              <button
                                type="button"
                                onClick={() =>
                                  onTimersChange((prev) =>
                                    prev.map((t) =>
                                      t.id === timer.id ? { ...t, running: !t.running } : t,
                                    ),
                                  )
                                }
                                aria-label={timer.running ? 'Pausar' : 'Reanudar'}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#1E293B] hover:text-white"
                              >
                                {timer.running ? (
                                  <Pause className="h-3.5 w-3.5" />
                                ) : (
                                  <Play className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onTimersChange((prev) =>
                                  prev.map((t) =>
                                    t.id === timer.id
                                      ? {
                                          ...t,
                                          remainingSeconds: t.totalSeconds,
                                          running: true,
                                          finished: false,
                                        }
                                      : t,
                                  ),
                                )
                              }
                              aria-label="Reiniciar"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#1E293B] hover:text-white"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onTimersChange((prev) => prev.filter((t) => t.id !== timer.id))
                              }
                              aria-label="Eliminar temporizador"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#94A3B8] hover:bg-[#3B171B] hover:text-[#FCA5A5]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[#1E293B]">
                          <div
                            className={`h-full transition-all duration-300 ${
                              timer.finished ? 'bg-[#F59E0B]' : 'bg-[#38BDF8]'
                            }`}
                            style={{ width: `${timer.finished ? 100 : progress}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {panelTab === 'tasks' && (
            <div className="space-y-4">
              <form onSubmit={handleAddManualTask} className="flex gap-2">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Nueva tarea…"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-[#1E293B] bg-[#06090F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                  aria-label="Prioridad"
                  className="h-9 rounded-lg border border-[#1E293B] bg-[#06090F] px-2 text-xs text-[#CBD5E1] focus:border-[#38BDF8] focus:outline-none"
                >
                  <option value="alta">Alta</option>
                  <option value="media">Media</option>
                  <option value="baja">Baja</option>
                </select>
                <button
                  type="submit"
                  aria-label="Añadir tarea"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              {tasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#1E293B] px-4 py-8 text-center text-xs text-[#64748B]">
                  Sin tareas registradas. Pídele a J.A.R.V.I.S. que añada una.
                </div>
              ) : (
                <ul className="divide-y divide-[#1A2333] rounded-xl border border-[#1E293B] bg-[#0F1522]">
                  {tasks.map((task) => (
                    <li key={task.id} className="flex items-start gap-2.5 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          onTasksChange((prev) =>
                            prev.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)),
                          )
                        }
                        aria-label={task.done ? 'Marcar pendiente' : 'Marcar completada'}
                        className="mt-0.5 shrink-0 text-[#64748B] hover:text-[#38BDF8]"
                      >
                        {task.done ? (
                          <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs leading-snug ${
                            task.done ? 'text-[#64748B] line-through' : 'text-[#E2E8F0]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] capitalize ${
                            task.priority === 'alta'
                              ? 'text-[#F59E0B]'
                              : task.priority === 'media'
                                ? 'text-[#94A3B8]'
                                : 'text-[#64748B]'
                          }`}
                        >
                          Prioridad {task.priority}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onTasksChange((prev) => prev.filter((t) => t.id !== task.id))
                        }
                        aria-label="Eliminar tarea"
                        className="rounded p-1 text-[#64748B] hover:bg-[#3B171B] hover:text-[#FCA5A5]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {tasks.some((t) => t.done) && (
                <button
                  type="button"
                  onClick={() => onTasksChange((prev) => prev.filter((t) => !t.done))}
                  className="inline-flex items-center gap-1.5 text-xs text-[#64748B] hover:text-[#CBD5E1]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Limpiar completadas</span>
                </button>
              )}
            </div>
          )}

          {panelTab === 'notes' && (
            <div className="space-y-4">
              <form onSubmit={handleAddManualNote} className="space-y-2">
                <input
                  type="text"
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  placeholder="Título de la nota"
                  className="h-9 w-full rounded-lg border border-[#1E293B] bg-[#06090F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={newNoteContent}
                  onChange={(e) => setNewNoteContent(e.target.value)}
                  placeholder="Escribe algo que J.A.R.V.I.S. deba recordar…"
                  className="w-full resize-none rounded-lg border border-[#1E293B] bg-[#06090F] px-3 py-2 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newNoteContent.trim()}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] text-xs font-medium text-white hover:bg-[#0369A1] disabled:bg-[#1E293B] disabled:text-[#475569]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Guardar nota</span>
                </button>
              </form>

              {notes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#1E293B] px-4 py-8 text-center text-xs text-[#64748B]">
                  Memoria vacía. Dile a J.A.R.V.I.S. “guarda una nota” y aparecerá aquí.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {notes.map((note) => (
                    <li
                      key={note.id}
                      className="rounded-xl border border-[#1E293B] bg-[#0F1522] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[#F8FAFC]">{note.title}</p>
                        <button
                          type="button"
                          onClick={() =>
                            onNotesChange((prev) => prev.filter((n) => n.id !== note.id))
                          }
                          aria-label="Eliminar nota"
                          className="rounded p-0.5 text-[#64748B] hover:text-[#FCA5A5]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#94A3B8]">
                        {note.content}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {panelTab === 'files' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] px-3 text-xs font-medium text-white hover:bg-[#0369A1] whitespace-nowrap"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Carpeta</span>
                </button>
                <button
                  type="button"
                  onClick={() => filesInputRef.current?.click()}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#0F1522] px-3 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-white whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Archivos</span>
                </button>
              </div>

              {indexedFiles.length > 0 && (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                    <input
                      type="text"
                      value={fileQuery}
                      onChange={(e) => setFileQuery(e.target.value)}
                      placeholder="Filtrar archivos vinculados…"
                      className="h-9 w-full rounded-lg border border-[#1E293B] bg-[#06090F] pl-8 pr-7 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                    />
                    {fileQuery && (
                      <button
                        type="button"
                        onClick={() => setFileQuery('')}
                        aria-label="Limpiar filtro"
                        className="absolute top-1/2 right-2 -translate-y-1/2 text-[#64748B] hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#64748B] tabular-nums">
                    <span>
                      {filteredFiles.length} de {indexedFiles.length} archivo(s)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onIndexedFilesChange([]);
                        setFileQuery('');
                      }}
                      className="hover:text-[#FCA5A5]"
                    >
                      Desvincular
                    </button>
                  </div>
                </>
              )}

              {indexedFiles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#1E293B] px-4 py-7 text-center text-xs leading-relaxed text-[#64748B]">
                  Vincula una carpeta de tu equipo (los archivos permanecen locales en tu navegador). Luego dile a J.A.R.V.I.S.: “busca el archivo…” o “abre…”.
                </div>
              ) : filteredFiles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#1E293B] px-4 py-6 text-center text-xs text-[#64748B]">
                  Sin archivos que coincidan con “{fileQuery}”.
                </div>
              ) : (
                <ul className="divide-y divide-[#1A2333] rounded-xl border border-[#1E293B] bg-[#0F1522]">
                  {filteredFiles.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setPreviewFile(item)}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-[#162033]"
                      >
                        {renderFileKindIcon(item.kind)}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-[#E2E8F0]">
                            {item.name}
                          </span>
                          <span className="block truncate font-mono text-[10.5px] text-[#64748B] tabular-nums">
                            {formatFileSize(item.size)} · {item.path}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {panelTab === 'apps' && (
            <div className="space-y-4">
              <form onSubmit={handleAddCustomApp} className="space-y-2">
                <input
                  type="text"
                  value={newAppName}
                  onChange={(e) => setNewAppName(e.target.value)}
                  placeholder="Nombre (ej. Figma, Mi banco)"
                  className="h-9 w-full rounded-lg border border-[#1E293B] bg-[#06090F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newAppUrl}
                    onChange={(e) => setNewAppUrl(e.target.value)}
                    placeholder="https://..."
                    className="h-9 min-w-0 flex-1 rounded-lg border border-[#1E293B] bg-[#06090F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Añadir acceso"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Di “Hey Jarvis, abre YouTube” o añade tus propios accesos web.
                </p>
              </form>

              <div className="grid grid-cols-2 gap-2">
                {allApps.map((app) => (
                  <div
                    key={app.id}
                    className="group flex items-center justify-between gap-1 rounded-lg border border-[#1E293B] bg-[#0F1522] px-2.5 py-2 transition-colors hover:border-[#334155]"
                  >
                    <a
                      href={app.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-medium text-[#E2E8F0] hover:text-[#7DD3FC]"
                    >
                      <span className="truncate">{app.name}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-[#64748B]" />
                    </a>
                    {app.isCustom && (
                      <button
                        type="button"
                        onClick={() =>
                          onCustomAppsChange((prev) => prev.filter((a) => a.id !== app.id))
                        }
                        aria-label={`Eliminar ${app.name}`}
                        className="rounded p-0.5 text-[#64748B] hover:text-[#FCA5A5]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Local file preview modal */}
      <FilePreviewModal
        item={previewFile}
        onClose={() => setPreviewFile(null)}
        onAnalyzeInChat={onAnalyzeFileInChat}
      />
    </div>
  );
}
