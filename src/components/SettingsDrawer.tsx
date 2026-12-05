import { useState, useRef, useEffect } from 'react';
import { Loader2, Plus, Square, Trash2, Volume2, X } from 'lucide-react';
import type {
  AssistantProfile,
  ReasoningDepth,
  UserPreferences,
  VoiceName,
} from '../types';
import {
  BUILTIN_ASSISTANTS,
  DEPTH_OPTIONS,
  LENGTH_OPTIONS,
  VOICE_OPTIONS,
} from '../lib/presets';

interface SettingsDrawerProps {
  open: boolean;
  initialTab: 'preferences' | 'assistants';
  onClose: () => void;
  preferences: UserPreferences;
  onUpdatePreferences: (next: UserPreferences) => void;
  customAssistants: AssistantProfile[];
  onSaveCustomAssistant: (assistant: AssistantProfile) => void;
  onDeleteCustomAssistant: (id: string) => void;
  onUseAssistant: (id: string) => void;
  onClearAllConversations: () => void;
  conversationCount: number;
  onNotice: (msg: string) => void;
}

export function SettingsDrawer({
  open,
  initialTab,
  onClose,
  preferences,
  onUpdatePreferences,
  customAssistants,
  onSaveCustomAssistant,
  onDeleteCustomAssistant,
  onUseAssistant,
  onClearAllConversations,
  conversationCount,
  onNotice,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<'preferences' | 'assistants'>(initialTab);
  const [confirmClear, setConfirmClear] = useState(false);

  // Voice preview state
  const [previewVoice, setPreviewVoice] = useState<VoiceName | null>(null);
  const [previewLoading, setPreviewLoading] = useState<VoiceName | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // New/Edit custom assistant form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [instruction, setInstruction] = useState('');
  const [defaultDepth, setDefaultDepth] = useState<ReasoningDepth>('balanced');
  const [defaultWebSearch, setDefaultWebSearch] = useState(false);

  useEffect(() => {
    setTab(initialTab);
    if (initialTab === 'assistants' && open) {
      setShowForm(false);
    }
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) {
      audioRef.current?.pause();
      setPreviewVoice(null);
      setConfirmClear(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPreviewVoice(null);
  };

  const handleTestVoice = async (voice: VoiceName) => {
    if (previewVoice === voice) {
      stopPreview();
      return;
    }
    stopPreview();
    setPreviewLoading(voice);
    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `Hola, soy Lumen con la voz ${voice}. ¿En qué puedo ayudarte hoy?`,
          voice,
        }),
      });
      const data = (await response.json()) as { audioBase64?: string; error?: string };
      if (!response.ok || !data.audioBase64) {
        throw new Error(data.error || 'No se pudo generar la muestra de voz.');
      }
      const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
      audioRef.current = audio;
      setPreviewVoice(voice);
      audio.onended = () => setPreviewVoice(null);
      audio.onerror = () => setPreviewVoice(null);
      await audio.play();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Error al probar la voz.');
    } finally {
      setPreviewLoading(null);
    }
  };

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setSummary('');
    setInstruction('');
    setDefaultDepth('balanced');
    setDefaultWebSearch(false);
    setShowForm(true);
  };

  const openEditForm = (assistant: AssistantProfile) => {
    setEditingId(assistant.id);
    setName(assistant.name);
    setSummary(assistant.summary);
    setInstruction(assistant.systemInstruction);
    setDefaultDepth(assistant.defaultDepth);
    setDefaultWebSearch(assistant.defaultWebSearch);
    setShowForm(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanInstruction = instruction.trim();
    if (!cleanName || !cleanInstruction) return;

    const id =
      editingId ||
      `custom-${crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;

    const profile: AssistantProfile = {
      id,
      name: cleanName.slice(0, 32),
      summary: summary.trim().slice(0, 140) || 'Asistente personalizado configurado por ti.',
      systemInstruction: cleanInstruction.slice(0, 4000),
      defaultDepth,
      defaultWebSearch,
      isCustom: true,
      starters: [
        {
          title: `Comenzar con ${cleanName}`,
          prompt: `Preséntame brevemente cómo puedes ayudarme según tu rol de ${cleanName}.`,
        },
        {
          title: 'Revisar una idea',
          prompt: 'Tengo una idea inicial y quiero que me hagas 3 preguntas clave antes de desarrollarla.',
        },
        {
          title: 'Plan de acción',
          prompt: 'Ayúdame a estructurar los próximos pasos concretos para mi tarea actual.',
        },
        {
          title: 'Ejemplo práctico',
          prompt: 'Dame un ejemplo práctico bien estructurado de tu especialidad.',
        },
      ],
    };

    onSaveCustomAssistant(profile);
    setShowForm(false);
    onNotice(editingId ? 'Asistente actualizado.' : 'Asistente creado.');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-[#101828]/40 backdrop-blur-[1px]"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-label="Personalizar Lumen"
        className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-[#E4E7EC] bg-white dark:border-[#232A38] dark:bg-[#0F131B]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E4E7EC] px-6 py-4 dark:border-[#1F2633]">
          <h2 className="font-display text-lg font-semibold text-[#101828] dark:text-[#F9FAFB]">
            Personalizar Lumen
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] hover:bg-[#F2F4F7] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:bg-[#1C2331] dark:hover:text-[#F2F4F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive segmented tabs */}
        <div className="border-b border-[#E4E7EC] px-6 py-3 dark:border-[#1F2633]">
          <div className="inline-flex rounded-lg bg-[#F2F4F7] p-1 dark:bg-[#161C27]">
            <button
              type="button"
              onClick={() => setTab('preferences')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'preferences'
                  ? 'bg-white text-[#101828] shadow-xs dark:bg-[#232B3B] dark:text-[#F9FAFB]'
                  : 'text-[#475467] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:text-[#F2F4F7]'
              }`}
            >
              Preferencias
            </button>
            <button
              type="button"
              onClick={() => setTab('assistants')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'assistants'
                  ? 'bg-white text-[#101828] shadow-xs dark:bg-[#232B3B] dark:text-[#F9FAFB]'
                  : 'text-[#475467] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:text-[#F2F4F7]'
              }`}
            >
              Asistentes ({BUILTIN_ASSISTANTS.length + customAssistants.length})
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {tab === 'preferences' ? (
            <div className="space-y-6">
              {/* How JARVIS addresses the user */}
              <div>
                <label
                  htmlFor="user-title"
                  className="block text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]"
                >
                  Cómo debe llamarte
                </label>
                <p className="mt-1 text-xs leading-relaxed text-[#667085] dark:text-[#98A2B3]">
                  J.A.R.V.I.S. usará este trato o nombre al hablarte en voz en vivo y en chat.
                </p>
                <input
                  id="user-title"
                  type="text"
                  maxLength={40}
                  value={preferences.userTitle}
                  onChange={(e) =>
                    onUpdatePreferences({
                      ...preferences,
                      userTitle: e.target.value.slice(0, 40),
                    })
                  }
                  placeholder="Ej.: señor, Sebastián, jefe, capitana"
                  className="mt-2 h-10 w-full rounded-xl border border-[#D0D5DD] bg-[#F8F9FA] px-3.5 text-sm text-[#101828] placeholder:text-[#667085] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7] dark:placeholder:text-[#7D8799] dark:focus:border-[#60A5FA]"
                />
              </div>

              {/* Custom system instruction */}
              <div>
                <label
                  htmlFor="custom-instruction"
                  className="block text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]"
                >
                  Instrucciones personalizadas
                </label>
                <p className="mt-1 text-xs leading-relaxed text-[#667085] dark:text-[#98A2B3]">
                  Se aplican en todas tus conversaciones. Por ejemplo: tu profesión, tono preferido o formato de salida.
                </p>
                <textarea
                  id="custom-instruction"
                  rows={4}
                  value={preferences.customInstruction}
                  onChange={(e) =>
                    onUpdatePreferences({
                      ...preferences,
                      customInstruction: e.target.value.slice(0, 2000),
                    })
                  }
                  placeholder="Ej.: Háblame de tú, prioriza ejemplos en TypeScript y evita explicaciones demasiado largas."
                  className="mt-2.5 w-full rounded-xl border border-[#D0D5DD] bg-[#F8F9FA] px-3.5 py-2.5 text-sm leading-relaxed text-[#101828] placeholder:text-[#667085] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7] dark:placeholder:text-[#7D8799] dark:focus:border-[#60A5FA]"
                />
                <p className="mt-1 text-right text-[11px] text-[#667085] tabular-nums dark:text-[#7D8799]">
                  {preferences.customInstruction.length} / 2000
                </p>
              </div>

              {/* Response length */}
              <div>
                <p className="text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]">
                  Extensión de respuestas
                </p>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {LENGTH_OPTIONS.map((opt) => {
                    const active = preferences.responseLength === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdatePreferences({ ...preferences, responseLength: opt.id })
                        }
                        className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#101828] dark:border-[#3B82F6] dark:bg-[#172554]/45 dark:text-[#F9FAFB]'
                            : 'border-[#E4E7EC] bg-white text-[#344054] hover:border-[#CBD5E1] dark:border-[#232A38] dark:bg-[#12161F] dark:text-[#CBD5E1]'
                        }`}
                      >
                        <span className="block text-xs font-semibold">{opt.label}</span>
                        <span className="mt-0.5 block text-[11px] text-[#667085] dark:text-[#98A2B3]">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Default depth */}
              <div>
                <label
                  htmlFor="default-depth"
                  className="block text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]"
                >
                  Profundidad predeterminada
                </label>
                <select
                  id="default-depth"
                  value={preferences.defaultDepth}
                  onChange={(e) =>
                    onUpdatePreferences({
                      ...preferences,
                      defaultDepth: e.target.value as ReasoningDepth,
                    })
                  }
                  className="mt-2 h-10 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 text-sm text-[#101828] focus:border-[#1D4ED8] focus:outline-none dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7] dark:focus:border-[#60A5FA]"
                >
                  {DEPTH_OPTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} — {d.description}
                    </option>
                  ))}
                </select>
              </div>

              {/* Voice selector with real TTS preview */}
              <div>
                <p className="text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]">
                  Voz de lectura en voz alta
                </p>
                <p className="mt-1 text-xs text-[#667085] dark:text-[#98A2B3]">
                  Se usa cuando pulsas Escuchar en cualquier respuesta.
                </p>
                <div className="mt-2.5 divide-y divide-[#EAECF0] rounded-xl border border-[#E4E7EC] dark:divide-[#1F2633] dark:border-[#232A38]">
                  {VOICE_OPTIONS.map((v) => {
                    const selected = preferences.voice === v.id;
                    const playing = previewVoice === v.id;
                    const loading = previewLoading === v.id;
                    return (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <label className="flex flex-1 cursor-pointer items-center gap-3">
                          <input
                            type="radio"
                            name="lumen-voice"
                            checked={selected}
                            onChange={() =>
                              onUpdatePreferences({ ...preferences, voice: v.id })
                            }
                            className="h-4 w-4 accent-[#1D4ED8]"
                          />
                          <span>
                            <span className="block text-[13.5px] font-medium text-[#101828] dark:text-[#F2F4F7]">
                              {v.label}
                            </span>
                            <span className="block text-[11.5px] text-[#667085] dark:text-[#98A2B3]">
                              {v.tone}
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() => void handleTestVoice(v.id)}
                          disabled={loading}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E7EC] px-2.5 text-xs font-medium text-[#344054] transition-colors hover:bg-[#F2F4F7] disabled:opacity-50 dark:border-[#262E3E] dark:text-[#D0D5DD] dark:hover:bg-[#1B2230] whitespace-nowrap shrink-0"
                        >
                          {loading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : playing ? (
                            <Square className="h-3 w-3 fill-current text-[#1D4ED8] dark:text-[#60A5FA]" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5" />
                          )}
                          <span>{playing ? 'Detener' : 'Probar'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-3 border-t border-[#EAECF0] pt-5 dark:border-[#1F2633]">
                <label className="flex cursor-pointer items-center justify-between gap-4">
                  <span>
                    <span className="block text-sm font-medium text-[#101828] dark:text-[#F2F4F7]">
                      Mostrar razonamiento expandido
                    </span>
                    <span className="block text-xs text-[#667085] dark:text-[#98A2B3]">
                      Abre automáticamente el resumen de pasos en respuestas nuevas.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={preferences.showThoughtsByDefault}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        showThoughtsByDefault: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4">
                  <span>
                    <span className="block text-sm font-medium text-[#101828] dark:text-[#F2F4F7]">
                      Activar búsqueda web al iniciar chat
                    </span>
                    <span className="block text-xs text-[#667085] dark:text-[#98A2B3]">
                      Consulta fuentes actuales de internet por defecto.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={preferences.defaultWebSearch}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        defaultWebSearch: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4">
                  <span>
                    <span className="block text-sm font-medium text-[#101828] dark:text-[#F2F4F7]">
                      Leer respuestas automáticamente en chat
                    </span>
                    <span className="block text-xs text-[#667085] dark:text-[#98A2B3]">
                      Reproduce cada respuesta con la voz elegida al terminar de escribirse.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={preferences.autoSpeakInChat}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        autoSpeakInChat: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                </label>
              </div>

              {/* Danger zone */}
              <div className="border-t border-[#EAECF0] pt-5 dark:border-[#1F2633]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#101828] dark:text-[#F2F4F7]">
                      Historial local
                    </p>
                    <p className="text-xs text-[#667085] tabular-nums dark:text-[#98A2B3]">
                      {conversationCount}{' '}
                      {conversationCount === 1 ? 'conversación guardada' : 'conversaciones guardadas'} en este navegador.
                    </p>
                  </div>
                  {confirmClear ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllConversations();
                          setConfirmClear(false);
                        }}
                        className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B91C1C]"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="rounded-lg border border-[#D0D5DD] px-2.5 py-1.5 text-xs font-medium text-[#344054] dark:border-[#262E3E] dark:text-[#CBD5E1]"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={conversationCount === 0}
                      onClick={() => setConfirmClear(true)}
                      className="rounded-lg border border-[#FCA5A5] px-3 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:opacity-40 dark:border-[#7F1D1D] dark:text-[#FCA5A5] dark:hover:bg-[#2A1215] whitespace-nowrap shrink-0"
                    >
                      Borrar todo
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {showForm ? (
                <form onSubmit={handleSaveForm} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]">
                      {editingId ? 'Editar asistente' : 'Nuevo asistente personalizado'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowForm(false)}
                      className="text-xs font-medium text-[#667085] hover:text-[#101828] dark:text-[#98A2B3] dark:hover:text-[#F2F4F7]"
                    >
                      Volver
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor="ast-name"
                      className="block text-xs font-medium text-[#344054] dark:text-[#CBD5E1]"
                    >
                      Nombre
                    </label>
                    <input
                      id="ast-name"
                      type="text"
                      required
                      maxLength={32}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej.: Mentor de Python, Corrector legal"
                      className="mt-1.5 h-10 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 text-sm text-[#101828] focus:border-[#1D4ED8] focus:outline-none dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7] dark:focus:border-[#60A5FA]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ast-summary"
                      className="block text-xs font-medium text-[#344054] dark:text-[#CBD5E1]"
                    >
                      Descripción breve
                    </label>
                    <input
                      id="ast-summary"
                      type="text"
                      maxLength={140}
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      placeholder="¿Para qué sirve este asistente?"
                      className="mt-1.5 h-10 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 text-sm text-[#101828] focus:border-[#1D4ED8] focus:outline-none dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7] dark:focus:border-[#60A5FA]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ast-inst"
                      className="block text-xs font-medium text-[#344054] dark:text-[#CBD5E1]"
                    >
                      Instrucciones del sistema
                    </label>
                    <textarea
                      id="ast-inst"
                      required
                      rows={5}
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      placeholder="Describe el rol, tono, reglas y formato que debe seguir este asistente."
                      className="mt-1.5 w-full rounded-xl border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#101828] focus:border-[#1D4ED8] focus:outline-none dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7] dark:focus:border-[#60A5FA]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="ast-depth"
                        className="block text-xs font-medium text-[#344054] dark:text-[#CBD5E1]"
                      >
                        Profundidad
                      </label>
                      <select
                        id="ast-depth"
                        value={defaultDepth}
                        onChange={(e) => setDefaultDepth(e.target.value as ReasoningDepth)}
                        className="mt-1.5 h-10 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 text-sm text-[#101828] focus:border-[#1D4ED8] focus:outline-none dark:border-[#262E3E] dark:bg-[#141923] dark:text-[#F2F4F7]"
                      >
                        {DEPTH_OPTIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="mt-6 flex cursor-pointer items-center gap-2.5 text-sm text-[#101828] dark:text-[#F2F4F7]">
                      <input
                        type="checkbox"
                        checked={defaultWebSearch}
                        onChange={(e) => setDefaultWebSearch(e.target.checked)}
                        className="h-4 w-4 accent-[#1D4ED8]"
                      />
                      <span>Usar búsqueda web</span>
                    </label>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowForm(false)}
                      className="rounded-lg border border-[#D0D5DD] px-4 py-2 text-xs font-medium text-[#344054] hover:bg-[#F2F4F7] dark:border-[#262E3E] dark:text-[#CBD5E1] dark:hover:bg-[#1C2331]"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6]"
                    >
                      {editingId ? 'Guardar cambios' : 'Crear asistente'}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs leading-relaxed text-[#667085] dark:text-[#98A2B3]">
                      Crea perfiles con instrucciones propias para cambiar rápidamente el comportamiento de Lumen.
                    </p>
                    <button
                      type="button"
                      onClick={openCreateForm}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Nuevo</span>
                    </button>
                  </div>

                  {customAssistants.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-[#667085] dark:text-[#98A2B3]">
                        Tus asistentes
                      </p>
                      <div className="divide-y divide-[#EAECF0] rounded-xl border border-[#E4E7EC] dark:divide-[#1F2633] dark:border-[#232A38]">
                        {customAssistants.map((ast) => (
                          <div key={ast.id} className="flex items-start justify-between gap-3 p-3.5">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]">
                                {ast.name}
                              </p>
                              <p className="mt-0.5 text-xs text-[#667085] dark:text-[#98A2B3]">
                                {ast.summary}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onUseAssistant(ast.id);
                                  onClose();
                                }}
                                className="rounded-md px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:bg-[#EFF6FF] dark:text-[#60A5FA] dark:hover:bg-[#172554]/50"
                              >
                                Usar
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditForm(ast)}
                                className="rounded-md px-2 py-1 text-xs font-medium text-[#475467] hover:bg-[#F2F4F7] dark:text-[#98A2B3] dark:hover:bg-[#1B2230]"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomAssistant(ast.id)}
                                aria-label={`Eliminar ${ast.name}`}
                                className="rounded-md p-1.5 text-[#667085] hover:bg-[#FEF2F2] hover:text-[#B91C1C] dark:text-[#98A2B3] dark:hover:bg-[#2A1215] dark:hover:text-[#FCA5A5]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="mb-2 text-xs font-medium text-[#667085] dark:text-[#98A2B3]">
                      Incluidos
                    </p>
                    <div className="divide-y divide-[#EAECF0] rounded-xl border border-[#E4E7EC] dark:divide-[#1F2633] dark:border-[#232A38]">
                      {BUILTIN_ASSISTANTS.map((ast) => (
                        <div key={ast.id} className="flex items-start justify-between gap-3 p-3.5">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[#101828] dark:text-[#F2F4F7]">
                              {ast.name}
                            </p>
                            <p className="mt-0.5 text-xs text-[#667085] dark:text-[#98A2B3]">
                              {ast.summary}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onUseAssistant(ast.id);
                              onClose();
                            }}
                            className="rounded-md px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:bg-[#EFF6FF] dark:text-[#60A5FA] dark:hover:bg-[#172554]/50 shrink-0"
                          >
                            Usar
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
