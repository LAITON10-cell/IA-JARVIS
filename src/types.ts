export type ReasoningDepth = 'lite' | 'fast' | 'balanced' | 'deep' | 'max';

export type ResponseLength = 'concise' | 'normal' | 'detailed';

export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

export type ThemeMode = 'light' | 'dark';

export type WorkspaceView = 'jarvis' | 'chat';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf' | 'text';
  data?: string;
  previewUrl?: string;
  strippedFromStorage?: boolean;
}

export interface WebSource {
  uri: string;
  title: string;
  domain: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  thought?: string;
  sources?: WebSource[];
  searchQueries?: string[];
  attachments?: Attachment[];
  createdAt: number;
  durationMs?: number;
  depth?: ReasoningDepth;
  webSearchUsed?: boolean;
  isError?: boolean;
}

export interface AssistantProfile {
  id: string;
  name: string;
  summary: string;
  systemInstruction: string;
  defaultDepth: ReasoningDepth;
  defaultWebSearch: boolean;
  isCustom?: boolean;
  starters: Array<{ title: string; prompt: string }>;
}

export interface Conversation {
  id: string;
  title: string;
  assistantId: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  depth: ReasoningDepth;
  webSearch: boolean;
}

export interface UserPreferences {
  userTitle: string;
  customInstruction: string;
  responseLength: ResponseLength;
  voice: VoiceName;
  showThoughtsByDefault: boolean;
  defaultDepth: ReasoningDepth;
  defaultWebSearch: boolean;
  autoSpeakInChat: boolean;
  wakeWordEnabled: boolean;
}

export interface JarvisTimer {
  id: string;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  finished: boolean;
  createdAt: number;
}

export type TaskPriority = 'alta' | 'media' | 'baja';

export interface JarvisTask {
  id: string;
  title: string;
  priority: TaskPriority;
  done: boolean;
  createdAt: number;
}

export interface JarvisNote {
  id: string;
  title: string;
  content: string;
  createdAt: number;
}

export interface IndexedFile {
  id: string;
  name: string;
  path: string;
  extension: string;
  size: number;
  mimeType: string;
  lastModified: number;
  kind: 'image' | 'pdf' | 'text' | 'audio' | 'video' | 'other';
  file: File;
}

export interface QuickApp {
  id: string;
  name: string;
  url: string;
  searchUrlTemplate?: string;
  keywords: string[];
  isCustom?: boolean;
}

export interface PendingLaunch {
  id: string;
  appName: string;
  url: string;
  query?: string;
  timestamp: number;
}

export interface LiveTranscriptEntry {
  id: string;
  role: 'user' | 'jarvis' | 'tool';
  text: string;
  timestamp: number;
}
