import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  ArrowDown,
  Download,
  MessageSquare,
  PanelLeft,
  Plus,
  Radio,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AssistantProfile,
  Attachment,
  ChatMessage,
  Conversation,
  IndexedFile,
  JarvisNote,
  JarvisTask,
  JarvisTimer,
  QuickApp,
  ReasoningDepth,
  ThemeMode,
  UserPreferences,
  WebSource,
  WorkspaceView,
} from './types';
import { BUILTIN_ASSISTANTS } from './lib/presets';
import { playAcousticCue } from './lib/audio';
import { processFileToAttachment } from './lib/files';
import {
  exportConversationMarkdown,
  loadConversations,
  loadCustomApps,
  loadCustomAssistants,
  loadNotes,
  loadPreferences,
  loadTasks,
  loadTheme,
  loadWorkspaceView,
  saveConversations,
  saveCustomApps,
  saveCustomAssistants,
  saveNotes,
  savePreferences,
  saveTasks,
  saveTheme,
  saveWorkspaceView,
} from './lib/storage';
import { Sidebar } from './components/Sidebar';
import { EmptyState } from './components/EmptyState';
import { MessageItem } from './components/MessageItem';
import { Composer } from './components/Composer';
import { SettingsDrawer } from './components/SettingsDrawer';
import { JarvisHud } from './components/JarvisHud';
import { BrandMark } from './components/BrandMark';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

interface Notice {
  id: number;
  text: string;
}

export default function App() {
  const [view, setView] = useState<WorkspaceView>(() => loadWorkspaceView());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [customAssistants, setCustomAssistants] = useState<AssistantProfile[]>(() =>
    loadCustomAssistants(),
  );
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(null);

  // Real JARVIS workspace modules (timers run globally across both views)
  const [timers, setTimers] = useState<JarvisTimer[]>([]);
  const [tasks, setTasks] = useState<JarvisTask[]>(() => loadTasks());
  const [notes, setNotes] = useState<JarvisNote[]>(() => loadNotes());
  const [indexedFiles, setIndexedFiles] = useState<IndexedFile[]>([]);
  const [customApps, setCustomApps] = useState<QuickApp[]>(() => loadCustomApps());

  // Draft controls when starting a brand-new chat conversation
  const [draftAssistantId, setDraftAssistantId] = useState<string>('jarvis');
  const [draftDepth, setDraftDepth] = useState<ReasoningDepth>(() => loadPreferences().defaultDepth);
  const [draftWebSearch, setDraftWebSearch] = useState<boolean>(
    () => loadPreferences().defaultWebSearch,
  );

  // Composer inputs
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  // Streaming state
  const [streamingConvId, setStreamingConvId] = useState<string | null>(null);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Layout & overlays
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'preferences' | 'assistants'>('preferences');
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // TTS playback state + in-memory audio cache
  const [ttsMessageId, setTtsMessageId] = useState<string | null>(null);
  const [ttsState, setTtsState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());

  // Scroll container state
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const stickToBottomRef = useRef(true);

  const allAssistants = useMemo(
    () => [...BUILTIN_ASSISTANTS, ...customAssistants],
    [customAssistants],
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const currentAssistantId = activeConversation?.assistantId ?? draftAssistantId;
  const activeAssistant = useMemo(
    () => allAssistants.find((a) => a.id === currentAssistantId) ?? BUILTIN_ASSISTANTS[0],
    [allAssistants, currentAssistantId],
  );

  const currentDepth = activeConversation?.depth ?? draftDepth;
  const currentWebSearch = activeConversation?.webSearch ?? draftWebSearch;
  const isStreamingActive = streamingConvId !== null && streamingConvId === activeId;

  const pushNotice = useCallback((text: string) => {
    const id = Date.now();
    setNotice({ id, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.id === id ? null : curr));
    }, 4000);
  }, []);

  // Persist user data
  useEffect(() => {
    saveWorkspaceView(view);
  }, [view]);

  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    savePreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    saveCustomAssistants(customAssistants);
  }, [customAssistants]);

  useEffect(() => {
    saveTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    saveNotes(notes);
  }, [notes]);

  useEffect(() => {
    saveCustomApps(customApps);
  }, [customApps]);

  useEffect(() => {
    if (streamingMsgId) return;
    saveConversations(conversations);
  }, [conversations, streamingMsgId]);

  // Global 1-second timer countdown loop with acoustic chime when finished
  useEffect(() => {
    const hasRunning = timers.some((t) => t.running && !t.finished);
    if (!hasRunning) return;

    const id = window.setInterval(() => {
      const completedLabels: string[] = [];
      setTimers((prev) =>
        prev.map((timer) => {
          if (!timer.running || timer.finished) return timer;
          const next = timer.remainingSeconds - 1;
          if (next <= 0) {
            completedLabels.push(timer.label);
            return { ...timer, remainingSeconds: 0, running: false, finished: true };
          }
          return { ...timer, remainingSeconds: next };
        }),
      );
      if (completedLabels.length > 0) {
        playAcousticCue('timer');
        pushNotice(`Temporizador finalizado: ${completedLabels.join(', ')}`);
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [timers, pushNotice]);

  // Cleanup audio and active streams on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      ttsAudioRef.current?.pause();
    };
  }, []);

  // Close lightbox on Escape
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    stickToBottomRef.current = true;
    setShowScrollBottom(false);
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < 96;
    stickToBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom && el.scrollHeight > el.clientHeight + 200);
  }, []);

  useEffect(() => {
    if (view !== 'chat' || !activeConversation) return;
    if (stickToBottomRef.current) {
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [activeConversation?.messages, activeConversation, view]);

  const stopTts = useCallback(() => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    setTtsMessageId(null);
    setTtsState('idle');
  }, []);

  const speakMessage = useCallback(
    async (messageId: string, text: string) => {
      stopTts();
      const cacheKey = `${messageId}:${preferences.voice}`;
      const cached = ttsCacheRef.current.get(cacheKey);
      if (cached) {
        const audio = new Audio(`data:audio/wav;base64,${cached}`);
        ttsAudioRef.current = audio;
        setTtsMessageId(messageId);
        setTtsState('playing');
        audio.onended = () => stopTts();
        audio.onerror = () => stopTts();
        try {
          await audio.play();
        } catch {
          stopTts();
        }
        return;
      }

      setTtsMessageId(messageId);
      setTtsState('loading');
      try {
        const response = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voice: preferences.voice,
          }),
        });
        const data = (await response.json()) as { audioBase64?: string; error?: string };
        if (!response.ok || !data.audioBase64) {
          throw new Error(data.error || 'No se pudo generar la lectura en voz alta.');
        }

        if (ttsCacheRef.current.size >= 3) {
          const oldest = ttsCacheRef.current.keys().next().value;
          if (oldest) ttsCacheRef.current.delete(oldest);
        }
        ttsCacheRef.current.set(cacheKey, data.audioBase64);

        const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
        ttsAudioRef.current = audio;
        setTtsState('playing');
        audio.onended = () => stopTts();
        audio.onerror = () => stopTts();
        await audio.play();
      } catch (err) {
        stopTts();
        pushNotice(err instanceof Error ? err.message : 'No se pudo reproducir el audio.');
      }
    },
    [preferences.voice, pushNotice, stopTts],
  );

  const handleToggleSpeak = useCallback(
    async (message: ChatMessage) => {
      if (ttsMessageId === message.id && ttsState === 'playing') {
        stopTts();
        return;
      }
      await speakMessage(message.id, message.text);
    },
    [speakMessage, stopTts, ttsMessageId, ttsState],
  );

  const handleStopStream = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStreamingConvId(null);
    setStreamingMsgId(null);
  }, []);

  const handleNewConversation = useCallback(
    (assistantIdOverride?: string) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
        setStreamingConvId(null);
        setStreamingMsgId(null);
      }
      stopTts();
      setActiveId(null);
      setInput('');
      setAttachments([]);
      const targetId = assistantIdOverride ?? draftAssistantId;
      const profile = allAssistants.find((a) => a.id === targetId) ?? BUILTIN_ASSISTANTS[0];
      setDraftAssistantId(profile.id);
      setDraftDepth(assistantIdOverride ? profile.defaultDepth : preferences.defaultDepth);
      setDraftWebSearch(
        assistantIdOverride ? profile.defaultWebSearch : preferences.defaultWebSearch,
      );
      if (assistantIdOverride) {
        setView('chat');
      }
    },
    [allAssistants, draftAssistantId, preferences.defaultDepth, preferences.defaultWebSearch, stopTts],
  );

  // Keyboard shortcut: Ctrl/Cmd + Shift + O for new chat conversation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setView('chat');
        handleNewConversation();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [handleNewConversation]);

  const handleSelectAssistantInEmpty = useCallback(
    (assistantId: string) => {
      const profile = allAssistants.find((a) => a.id === assistantId);
      if (!profile) return;
      setDraftAssistantId(profile.id);
      setDraftDepth(profile.defaultDepth);
      setDraftWebSearch(profile.defaultWebSearch);
    },
    [allAssistants],
  );

  const handleDepthChange = useCallback(
    (next: ReasoningDepth) => {
      if (activeId) {
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, depth: next } : c)),
        );
      } else {
        setDraftDepth(next);
      }
    },
    [activeId],
  );

  const handleWebSearchChange = useCallback(
    (next: boolean) => {
      if (activeId) {
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, webSearch: next } : c)),
        );
      } else {
        setDraftWebSearch(next);
      }
    },
    [activeId],
  );

  const generateAutoTitle = useCallback(
    async (convId: string, userMessage: string, assistantMessage: string) => {
      try {
        const res = await fetch('/api/title', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userMessage, assistantMessage }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { title?: string };
        const clean = data.title?.trim();
        if (!clean) return;
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, title: clean } : c)),
        );
      } catch {
        // silent fallback
      }
    },
    [],
  );

  const runStream = useCallback(
    async (params: {
      convId: string;
      historyForApi: ChatMessage[];
      assistantMsgId: string;
      depth: ReasoningDepth;
      webSearch: boolean;
      assistantProfile: AssistantProfile;
      shouldAutoTitle: boolean;
      firstUserText: string;
    }) => {
      const {
        convId,
        historyForApi,
        assistantMsgId,
        depth,
        webSearch,
        assistantProfile,
        shouldAutoTitle,
        firstUserText,
      } = params;

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setStreamingConvId(convId);
      setStreamingMsgId(assistantMsgId);
      stickToBottomRef.current = true;

      const startedAt = Date.now();
      let accumulatedText = '';
      let accumulatedThought = '';
      let collectedSources: WebSource[] | undefined;
      let collectedQueries: string[] | undefined;
      let hadError = false;

      const addressHint =
        assistantProfile.id === 'jarvis' && preferences.userTitle.trim()
          ? `Cuando resulte natural, dirígete al usuario como "${preferences.userTitle.trim()}".`
          : '';

      const combinedInstruction = [
        assistantProfile.systemInstruction.trim(),
        addressHint,
        preferences.customInstruction.trim(),
      ]
        .filter(Boolean)
        .join('\n\n');

      const updateAssistantMessage = (updater: (msg: ChatMessage) => ChatMessage) => {
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== convId) return conv;
            return {
              ...conv,
              updatedAt: Date.now(),
              messages: conv.messages.map((m) => (m.id === assistantMsgId ? updater(m) : m)),
            };
          }),
        );
      };

      try {
        const response = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            depth,
            webSearch,
            responseLength: preferences.responseLength,
            systemInstruction: combinedInstruction,
            messages: historyForApi.map((m) => ({
              role: m.role,
              text: m.text,
              attachments: m.attachments
                ?.filter((a) => Boolean(a.data))
                .map((a) => ({
                  name: a.name,
                  mimeType: a.mimeType,
                  kind: a.kind,
                  data: a.data,
                })),
            })),
          }),
        });

        if (!response.ok) {
          let errMsg = 'No se pudo conectar con el servidor.';
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) errMsg = errJson.error;
          } catch {
            // ignore
          }
          throw new Error(errMsg);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('El navegador no recibió el flujo de respuesta.');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            let event: {
              type?: string;
              text?: string;
              sources?: WebSource[];
              queries?: string[];
              message?: string;
            };
            try {
              event = JSON.parse(jsonStr);
            } catch {
              continue;
            }

            if (event.type === 'thought' && typeof event.text === 'string') {
              accumulatedThought += event.text;
              const nextThought = accumulatedThought;
              updateAssistantMessage((m) => ({ ...m, thought: nextThought }));
            } else if (event.type === 'delta' && typeof event.text === 'string') {
              accumulatedText += event.text;
              const nextText = accumulatedText;
              updateAssistantMessage((m) => ({ ...m, text: nextText }));
            } else if (event.type === 'sources') {
              collectedSources = Array.isArray(event.sources) ? event.sources : undefined;
              collectedQueries = Array.isArray(event.queries) ? event.queries : undefined;
              updateAssistantMessage((m) => ({
                ...m,
                sources: collectedSources,
                searchQueries: collectedQueries,
              }));
            } else if (event.type === 'error') {
              hadError = true;
              const errorMessage = event.message || 'Ocurrió un error al generar la respuesta.';
              updateAssistantMessage((m) => ({
                ...m,
                text: errorMessage,
                isError: true,
                durationMs: Date.now() - startedAt,
              }));
            }
          }
        }

        const durationMs = Date.now() - startedAt;
        if (!hadError) {
          if (!accumulatedText.trim()) {
            updateAssistantMessage((m) => ({
              ...m,
              text: 'La respuesta quedó vacía. Intenta reformular tu pregunta o regenerar.',
              isError: true,
              durationMs,
            }));
          } else {
            updateAssistantMessage((m) => ({
              ...m,
              durationMs,
            }));
            if (shouldAutoTitle && firstUserText) {
              void generateAutoTitle(convId, firstUserText, accumulatedText);
            }
            if (preferences.autoSpeakInChat) {
              void speakMessage(assistantMsgId, accumulatedText);
            }
          }
        }
      } catch (err) {
        if (controller.signal.aborted) {
          const durationMs = Date.now() - startedAt;
          updateAssistantMessage((m) => ({
            ...m,
            text: m.text || 'Generación detenida.',
            durationMs,
          }));
        } else {
          const message =
            err instanceof Error ? err.message : 'Ocurrió un error inesperado al responder.';
          updateAssistantMessage((m) => ({
            ...m,
            text: message,
            isError: true,
            durationMs: Date.now() - startedAt,
          }));
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setStreamingConvId(null);
          setStreamingMsgId(null);
        }
      }
    },
    [
      generateAutoTitle,
      preferences.autoSpeakInChat,
      preferences.customInstruction,
      preferences.responseLength,
      preferences.userTitle,
      speakMessage,
    ],
  );

  const sendPrompt = useCallback(
    (overrideText?: string, overrideWebSearch?: boolean) => {
      if (streamingMsgId) return;
      const textToSend = (overrideText ?? input).trim();
      const filesToSend = overrideText !== undefined ? [] : attachments;
      if (!textToSend && filesToSend.length === 0) return;

      const now = Date.now();
      const userMsg: ChatMessage = {
        id: makeId(),
        role: 'user',
        text:
          textToSend ||
          (filesToSend.length === 1
            ? `Analiza "${filesToSend[0].name}".`
            : 'Analiza los archivos adjuntos.'),
        attachments: filesToSend.length > 0 ? filesToSend : undefined,
        createdAt: now,
      };

      const effectiveWebSearch =
        typeof overrideWebSearch === 'boolean' ? overrideWebSearch : currentWebSearch;
      const effectiveDepth = currentDepth;

      const assistantMsg: ChatMessage = {
        id: makeId(),
        role: 'model',
        text: '',
        createdAt: now + 1,
        depth: effectiveDepth,
        webSearchUsed: effectiveWebSearch,
      };

      let targetConvId = activeId;
      let historyForApi: ChatMessage[] = [];
      let shouldAutoTitle = false;

      if (!targetConvId || !activeConversation) {
        const initialTitle =
          userMsg.text.length > 48 ? `${userMsg.text.slice(0, 48).trim()}…` : userMsg.text;
        targetConvId = makeId();
        shouldAutoTitle = true;
        const newConv: Conversation = {
          id: targetConvId,
          title: initialTitle,
          assistantId: activeAssistant.id,
          messages: [userMsg, assistantMsg],
          createdAt: now,
          updatedAt: now,
          depth: effectiveDepth,
          webSearch: effectiveWebSearch,
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(targetConvId);
        historyForApi = [userMsg];
      } else {
        const previousMessages = activeConversation.messages.filter((m) => !m.isError);
        shouldAutoTitle = activeConversation.messages.length === 0;
        historyForApi = [...previousMessages, userMsg];
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  webSearch: effectiveWebSearch,
                  updatedAt: now,
                  messages: [...c.messages, userMsg, assistantMsg],
                }
              : c,
          ),
        );
      }

      if (overrideText === undefined) {
        setInput('');
        setAttachments([]);
      }

      void runStream({
        convId: targetConvId,
        historyForApi,
        assistantMsgId: assistantMsg.id,
        depth: effectiveDepth,
        webSearch: effectiveWebSearch,
        assistantProfile: activeAssistant,
        shouldAutoTitle,
        firstUserText: userMsg.text,
      });
    },
    [
      activeAssistant,
      activeConversation,
      activeId,
      attachments,
      currentDepth,
      currentWebSearch,
      input,
      runStream,
      streamingMsgId,
    ],
  );

  const handleRegenerate = useCallback(() => {
    if (!activeConversation || streamingMsgId) return;
    const msgs = activeConversation.messages;
    if (msgs.length === 0) return;

    let lastUserIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (msgs[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return;

    const kept = msgs.slice(0, lastUserIdx + 1);
    const assistantMsg: ChatMessage = {
      id: makeId(),
      role: 'model',
      text: '',
      createdAt: Date.now(),
      depth: activeConversation.depth,
      webSearchUsed: activeConversation.webSearch,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? { ...c, updatedAt: Date.now(), messages: [...kept, assistantMsg] }
          : c,
      ),
    );

    void runStream({
      convId: activeConversation.id,
      historyForApi: kept.filter((m) => !m.isError),
      assistantMsgId: assistantMsg.id,
      depth: activeConversation.depth,
      webSearch: activeConversation.webSearch,
      assistantProfile: activeAssistant,
      shouldAutoTitle: false,
      firstUserText: kept[lastUserIdx].text,
    });
  }, [activeAssistant, activeConversation, runStream, streamingMsgId]);

  const handleEditUserMessage = useCallback(
    (messageId: string, newText: string) => {
      if (!activeConversation || streamingMsgId) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
      if (idx < 0) return;

      const updatedUser: ChatMessage = {
        ...activeConversation.messages[idx],
        text: newText,
        createdAt: Date.now(),
      };
      const kept = [...activeConversation.messages.slice(0, idx), updatedUser];
      const assistantMsg: ChatMessage = {
        id: makeId(),
        role: 'model',
        text: '',
        createdAt: Date.now() + 1,
        depth: activeConversation.depth,
        webSearchUsed: activeConversation.webSearch,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, updatedAt: Date.now(), messages: [...kept, assistantMsg] }
            : c,
        ),
      );

      void runStream({
        convId: activeConversation.id,
        historyForApi: kept.filter((m) => !m.isError),
        assistantMsgId: assistantMsg.id,
        depth: activeConversation.depth,
        webSearch: activeConversation.webSearch,
        assistantProfile: activeAssistant,
        shouldAutoTitle: idx === 0,
        firstUserText: newText,
      });
    },
    [activeAssistant, activeConversation, runStream, streamingMsgId],
  );

  const handleDeleteConversation = useCallback(
    (id: string) => {
      if (streamingConvId === id) {
        handleStopStream();
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        setActiveId(null);
      }
    },
    [activeId, handleStopStream, streamingConvId],
  );

  const handleRenameConversation = useCallback((id: string, title: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
  }, []);

  const handleTogglePin = useCallback((id: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)));
  }, []);

  const handleSaveCustomAssistant = useCallback((profile: AssistantProfile) => {
    setCustomAssistants((prev) => {
      const exists = prev.some((a) => a.id === profile.id);
      if (exists) {
        return prev.map((a) => (a.id === profile.id ? profile : a));
      }
      return [...prev, profile];
    });
  }, []);

  const handleDeleteCustomAssistant = useCallback(
    (id: string) => {
      setCustomAssistants((prev) => prev.filter((a) => a.id !== id));
      if (draftAssistantId === id) {
        setDraftAssistantId('jarvis');
      }
      pushNotice('Asistente eliminado.');
    },
    [draftAssistantId, pushNotice],
  );

  const handleClearAllConversations = useCallback(() => {
    handleStopStream();
    stopTts();
    setConversations([]);
    setActiveId(null);
    pushNotice('Historial borrado.');
  }, [handleStopStream, pushNotice, stopTts]);

  const handleAnalyzeFileInChat = useCallback(
    async (item: IndexedFile) => {
      try {
        const attachment = await processFileToAttachment(item.file);
        setView('chat');
        setAttachments((prev) => [...prev.slice(0, 3), attachment]);
        setInput((prev) => prev || `Analiza el archivo "${item.name}" y resúmeme lo más importante.`);
        pushNotice(`"${item.name}" adjuntado en el chat.`);
      } catch (err) {
        pushNotice(err instanceof Error ? err.message : 'No se pudo adjuntar el archivo.');
      }
    },
    [pushNotice],
  );

  const lastAssistantId = useMemo(() => {
    const msgs = activeConversation?.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (msgs[i].role === 'model') return msgs[i].id;
    }
    return null;
  }, [activeConversation]);

  const isHud = view === 'jarvis';

  return (
    <div
      className={`flex h-dvh w-full overflow-hidden ${
        isHud
          ? 'bg-[#06090F] text-[#E2E8F0]'
          : 'bg-[#F8F9FA] text-[#101828] dark:bg-[#0B0E14] dark:text-[#F2F4F7]'
      }`}
    >
      {/* Sidebar shown in Chat mode */}
      {!isHud && (
        <Sidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          conversations={conversations}
          activeId={activeId}
          onSelectConversation={(id) => {
            stopTts();
            setActiveId(id);
            stickToBottomRef.current = true;
          }}
          onNewConversation={() => handleNewConversation()}
          onDeleteConversation={handleDeleteConversation}
          onRenameConversation={handleRenameConversation}
          onTogglePin={handleTogglePin}
          onOpenSettings={(tab = 'preferences') => {
            setSettingsTab(tab);
            setSettingsOpen(true);
          }}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        />
      )}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single-row workspace header */}
        <header
          className={`flex h-14 shrink-0 items-center justify-between gap-4 border-b px-4 sm:px-6 ${
            isHud
              ? 'border-[#1A2333] bg-[#080C14]'
              : 'border-[#EAECF0] bg-[#F8F9FA]/90 backdrop-blur-xs dark:border-[#1B212E] dark:bg-[#0B0E14]/90'
          }`}
        >
          {/* Left Zone: Brand / Breadcrumb */}
          <div className="flex min-w-0 items-center gap-2.5">
            {isHud ? (
              <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                <BrandMark size={22} />
                <span className="font-display text-[15px] font-semibold tracking-tight text-[#F8FAFC]">
                  Lumen · J.A.R.V.I.S.
                </span>
              </div>
            ) : (
              <>
                {!sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    aria-label="Abrir barra lateral"
                    title="Abrir barra lateral"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#475467] transition-colors hover:bg-[#EAECF0] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#171C26] dark:hover:text-[#F2F4F7]"
                  >
                    <PanelLeft className="h-[18px] w-[18px]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Abrir menú"
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#475467] transition-colors hover:bg-[#EAECF0] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#171C26] dark:hover:text-[#F2F4F7] lg:hidden ${
                    !sidebarOpen ? 'hidden' : ''
                  }`}
                >
                  <PanelLeft className="h-[18px] w-[18px]" />
                </button>
                <div className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="font-display font-semibold text-[#101828] dark:text-[#F9FAFB] whitespace-nowrap shrink-0">
                    {activeAssistant.name}
                  </span>
                  {activeConversation && (
                    <>
                      <span className="text-[#98A2B3] dark:text-[#475467]" aria-hidden="true">
                        /
                      </span>
                      <span className="hidden truncate text-[#475467] sm:inline dark:text-[#98A2B3]">
                        {activeConversation.title}
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Center Zone: Clean mode switch (Voz en vivo / Chat) */}
          <div
            role="tablist"
            aria-label="Vista del asistente"
            className={`inline-flex items-center rounded-lg p-0.5 shrink-0 ${
              isHud
                ? 'border border-[#1E293B] bg-[#0D1320]'
                : 'bg-[#E9ECEF] dark:bg-[#151A24]'
            }`}
          >
            <button
              role="tab"
              type="button"
              aria-selected={isHud}
              onClick={() => {
                stopTts();
                setView('jarvis');
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isHud
                  ? 'bg-[#162033] text-[#F8FAFC]'
                  : 'text-[#475467] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:text-[#F2F4F7]'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Voz en vivo</span>
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={!isHud}
              onClick={() => setView('chat')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                !isHud
                  ? 'bg-white text-[#101828] shadow-xs dark:bg-[#222B3B] dark:text-[#F9FAFB]'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat</span>
            </button>
          </div>

          {/* Right Zone: Contextual compact actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isHud ? (
              <>
                <PWAInstallButton variant="hud" onNotice={pushNotice} />
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab('preferences');
                    setSettingsOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#0D1320] px-3 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Personalizar</span>
                </button>
              </>
            ) : (
              <>
                <PWAInstallButton variant="chat" onNotice={pushNotice} />
                <button
                  type="button"
                  onClick={() =>
                    setPreferences((p) => ({ ...p, autoSpeakInChat: !p.autoSpeakInChat }))
                  }
                  aria-pressed={preferences.autoSpeakInChat}
                  title="Leer automáticamente las respuestas en voz alta"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    preferences.autoSpeakInChat
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/60 dark:text-[#93C5FD]'
                      : 'text-[#475467] hover:bg-[#EAECF0] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#171C26] dark:hover:text-[#F2F4F7]'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Auto-voz</span>
                </button>
                {activeConversation && activeConversation.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => exportConversationMarkdown(activeConversation)}
                    title="Exportar conversación como Markdown"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#475467] transition-colors hover:bg-[#EAECF0] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#171C26] dark:hover:text-[#F2F4F7] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">Exportar</span>
                  </button>
                )}
                {!sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => handleNewConversation()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-white px-3 text-xs font-medium text-[#101828] transition-colors hover:bg-[#F2F4F7] dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7] dark:hover:bg-[#1B2230] whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Nueva</span>
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {/* Active View */}
        {isHud ? (
          <JarvisHud
            preferences={preferences}
            onToggleWakeWordPref={(enabled) =>
              setPreferences((p) => ({ ...p, wakeWordEnabled: enabled }))
            }
            timers={timers}
            onTimersChange={setTimers}
            tasks={tasks}
            onTasksChange={setTasks}
            notes={notes}
            onNotesChange={setNotes}
            indexedFiles={indexedFiles}
            onIndexedFilesChange={setIndexedFiles}
            customApps={customApps}
            onCustomAppsChange={setCustomApps}
            onSwitchToChat={() => setView('chat')}
            onOpenSettings={() => {
              setSettingsTab('preferences');
              setSettingsOpen(true);
            }}
            onAnalyzeFileInChat={(item) => void handleAnalyzeFileInChat(item)}
            onNotice={pushNotice}
          />
        ) : (
          <>
            <main className="relative flex min-h-0 flex-1 flex-col">
              <div
                ref={scrollRef}
                onScroll={handleScroll}
                className="flex min-h-0 flex-1 flex-col overflow-y-auto"
              >
                {!activeConversation || activeConversation.messages.length === 0 ? (
                  <EmptyState
                    assistants={allAssistants}
                    activeAssistant={activeAssistant}
                    onSelectAssistant={handleSelectAssistantInEmpty}
                    onSelectPrompt={(prompt, preferWeb) => sendPrompt(prompt, preferWeb)}
                    onOpenCreateAssistant={() => {
                      setSettingsTab('assistants');
                      setSettingsOpen(true);
                    }}
                  />
                ) : (
                  <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
                    {activeConversation.messages.map((msg) => (
                      <MessageItem
                        key={msg.id}
                        message={msg}
                        theme={theme}
                        isStreaming={streamingMsgId === msg.id}
                        isLastAssistant={msg.id === lastAssistantId}
                        showThoughtsByDefault={preferences.showThoughtsByDefault}
                        ttsStatus={ttsMessageId === msg.id ? ttsState : 'idle'}
                        onToggleSpeak={(m) => void handleToggleSpeak(m)}
                        onRegenerate={handleRegenerate}
                        onEditUserMessage={handleEditUserMessage}
                        onInspectImage={(url, alt) => setLightbox({ url, alt })}
                        assistantName={activeAssistant.name}
                      />
                    ))}
                  </div>
                )}
              </div>

              {showScrollBottom && activeConversation && activeConversation.messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => scrollToBottom('smooth')}
                  aria-label="Ir al final de la conversación"
                  className="absolute bottom-3 left-1/2 z-10 inline-flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#D0D5DD] bg-white px-3.5 text-xs font-medium text-[#344054] shadow-md transition-colors hover:bg-[#F2F4F7] dark:border-[#2C3546] dark:bg-[#151A24] dark:text-[#EAECF0] dark:hover:bg-[#1E2533]"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                  <span>Ir al final</span>
                </button>
              )}
            </main>

            <footer className="shrink-0 bg-[#F8F9FA] dark:bg-[#0B0E14]">
              <Composer
                value={input}
                onChange={setInput}
                attachments={attachments}
                onAttachmentsChange={setAttachments}
                depth={currentDepth}
                onDepthChange={handleDepthChange}
                webSearch={currentWebSearch}
                onWebSearchChange={handleWebSearchChange}
                isStreaming={isStreamingActive}
                onSend={() => sendPrompt()}
                onStop={handleStopStream}
                onNotice={pushNotice}
                placeholder={
                  activeAssistant.id === 'jarvis'
                    ? 'Escribe a J.A.R.V.I.S., pega una imagen o arrastra un archivo…'
                    : activeAssistant.id === 'general'
                      ? 'Pregunta cualquier cosa, pega una imagen o arrastra un archivo…'
                      : `Escribe a Lumen (${activeAssistant.name})…`
                }
              />
            </footer>
          </>
        )}
      </div>

      {/* Settings & Custom Assistants drawer */}
      <SettingsDrawer
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        preferences={preferences}
        onUpdatePreferences={setPreferences}
        customAssistants={customAssistants}
        onSaveCustomAssistant={handleSaveCustomAssistant}
        onDeleteCustomAssistant={handleDeleteCustomAssistant}
        onUseAssistant={(id) => handleNewConversation(id)}
        onClearAllConversations={handleClearAllConversations}
        conversationCount={conversations.length}
        onNotice={pushNotice}
      />

      {/* Attached image lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.alt}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Cerrar imagen"
            className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightbox.url}
            alt={lightbox.alt}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}

      {/* Subtle toast notification */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-[#2C3546] bg-[#131A27] px-4 py-2.5 text-xs font-medium text-[#F2F4F7] shadow-lg"
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Cerrar aviso"
            className="rounded p-0.5 text-[#98A2B3] hover:text-[#F2F4F7]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* Offline connectivity indicator */}
      <OfflineIndicator />
    </div>
  );
}
