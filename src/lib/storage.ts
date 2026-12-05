import type {
  AssistantProfile,
  Conversation,
  JarvisNote,
  JarvisTask,
  QuickApp,
  ThemeMode,
  UserPreferences,
  WorkspaceView,
} from '../types';

const CONVERSATIONS_KEY = 'lumen_conversations_v1';
const PREFERENCES_KEY = 'lumen_preferences_v1';
const CUSTOM_ASSISTANTS_KEY = 'lumen_custom_assistants_v1';
const THEME_KEY = 'lumen_theme';
const TASKS_KEY = 'lumen_jarvis_tasks_v1';
const NOTES_KEY = 'lumen_jarvis_notes_v1';
const APPS_KEY = 'lumen_jarvis_apps_v1';
const VIEW_KEY = 'lumen_workspace_view_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  userTitle: 'señor',
  customInstruction: '',
  responseLength: 'normal',
  voice: 'Charon',
  showThoughtsByDefault: false,
  defaultDepth: 'fast',
  defaultWebSearch: false,
  autoSpeakInChat: false,
  wakeWordEnabled: true,
};

export function loadWorkspaceView(): WorkspaceView {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === 'jarvis' || saved === 'chat') return saved;
  } catch {
    // ignore
  }
  return 'jarvis';
}

export function saveWorkspaceView(view: WorkspaceView): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // ignore
  }
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadCustomAssistants(): AssistantProfile[] {
  try {
    const raw = localStorage.getItem(CUSTOM_ASSISTANTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AssistantProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomAssistants(assistants: AssistantProfile[]): void {
  try {
    localStorage.setItem(CUSTOM_ASSISTANTS_KEY, JSON.stringify(assistants));
  } catch {
    // ignore
  }
}

export function loadTasks(): JarvisTask[] {
  try {
    const raw = localStorage.getItem(TASKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as JarvisTask[]) : [];
  } catch {
    return [];
  }
}

export function saveTasks(tasks: JarvisTask[]): void {
  try {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadNotes(): JarvisNote[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as JarvisNote[]) : [];
  } catch {
    return [];
  }
}

export function saveNotes(notes: JarvisNote[]): void {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadCustomApps(): QuickApp[] {
  try {
    const raw = localStorage.getItem(APPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuickApp[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomApps(apps: QuickApp[]): void {
  try {
    localStorage.setItem(APPS_KEY, JSON.stringify(apps.slice(0, 60)));
  } catch {
    // ignore
  }
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as Conversation[];
  } catch {
    return [];
  }
}

function compactConversationsForStorage(conversations: Conversation[]): Conversation[] {
  return conversations.slice(0, 60).map((conv) => ({
    ...conv,
    messages: conv.messages.map((msg) => {
      if (!msg.attachments || msg.attachments.length === 0) return msg;
      return {
        ...msg,
        attachments: msg.attachments.map((att) => {
          if (att.kind !== 'text' && att.data && att.data.length > 120_000) {
            return {
              ...att,
              data: undefined,
              previewUrl: undefined,
              strippedFromStorage: true,
            };
          }
          if (att.kind === 'text' && att.data && att.data.length > 40_000) {
            return {
              ...att,
              data: att.data.slice(0, 40_000),
            };
          }
          return att;
        }),
      };
    }),
  }));
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    const compacted = compactConversationsForStorage(conversations);
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(compacted));
  } catch {
    try {
      const lean = conversations.slice(0, 40).map((conv) => ({
        ...conv,
        messages: conv.messages.map((msg) => ({
          ...msg,
          attachments: msg.attachments?.map((att) => ({
            ...att,
            data: att.kind === 'text' ? att.data?.slice(0, 8000) : undefined,
            previewUrl: undefined,
            strippedFromStorage: att.kind !== 'text' ? true : att.strippedFromStorage,
          })),
        })),
      }));
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(lean));
    } catch {
      // ignore
    }
  }
}

export function exportConversationMarkdown(conv: Conversation): void {
  const lines: string[] = [
    `# ${conv.title}`,
    '',
    `Exportado el ${new Date().toLocaleDateString('es-ES', { dateStyle: 'long' })}`,
    '',
    '---',
    '',
  ];

  for (const msg of conv.messages) {
    lines.push(msg.role === 'user' ? '## Tú' : '## J.A.R.V.I.S. / Lumen');
    lines.push('');
    if (msg.attachments && msg.attachments.length > 0) {
      lines.push(`*Adjuntos: ${msg.attachments.map((a) => a.name).join(', ')}*`);
      lines.push('');
    }
    lines.push(msg.text);
    if (msg.sources && msg.sources.length > 0) {
      lines.push('');
      lines.push('**Fuentes:**');
      for (const s of msg.sources) {
        lines.push(`- [${s.title}](${s.uri})`);
      }
    }
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = conv.title
    .toLowerCase()
    .replace(/[^a-z0-9áéíóúñ]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
  a.href = url;
  a.download = `${slug || 'conversacion'}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
