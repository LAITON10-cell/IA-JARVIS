import type { IndexedFile, QuickApp } from '../types';

export const BUILTIN_APPS: QuickApp[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    url: 'https://www.youtube.com',
    searchUrlTemplate: 'https://www.youtube.com/results?search_query={q}',
    keywords: ['youtube', 'videos', 'video', 'yt'],
  },
  {
    id: 'spotify',
    name: 'Spotify',
    url: 'https://open.spotify.com',
    searchUrlTemplate: 'https://open.spotify.com/search/{q}',
    keywords: ['spotify', 'musica', 'música', 'canciones', 'podcast'],
  },
  {
    id: 'gmail',
    name: 'Gmail',
    url: 'https://mail.google.com',
    searchUrlTemplate: 'https://mail.google.com/mail/u/0/#search/{q}',
    keywords: ['gmail', 'correo', 'correos', 'email', 'mail'],
  },
  {
    id: 'drive',
    name: 'Google Drive',
    url: 'https://drive.google.com',
    searchUrlTemplate: 'https://drive.google.com/drive/search?q={q}',
    keywords: ['drive', 'google drive', 'nube', 'documentos'],
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Web',
    url: 'https://web.whatsapp.com',
    keywords: ['whatsapp', 'wasap', 'wsp', 'mensajes'],
  },
  {
    id: 'maps',
    name: 'Google Maps',
    url: 'https://maps.google.com',
    searchUrlTemplate: 'https://www.google.com/maps/search/{q}',
    keywords: ['maps', 'mapas', 'google maps', 'ubicacion', 'direcciones'],
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    url: 'https://calendar.google.com',
    keywords: ['calendar', 'calendario', 'agenda', 'eventos'],
  },
  {
    id: 'github',
    name: 'GitHub',
    url: 'https://github.com',
    searchUrlTemplate: 'https://github.com/search?q={q}',
    keywords: ['github', 'git', 'repositorios', 'codigo'],
  },
  {
    id: 'notion',
    name: 'Notion',
    url: 'https://www.notion.so',
    keywords: ['notion', 'wiki', 'apuntes'],
  },
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    url: 'https://es.wikipedia.org',
    searchUrlTemplate: 'https://es.wikipedia.org/w/index.php?search={q}',
    keywords: ['wikipedia', 'wiki', 'enciclopedia'],
  },
  {
    id: 'translate',
    name: 'Traductor',
    url: 'https://translate.google.com',
    searchUrlTemplate: 'https://translate.google.com/?text={q}',
    keywords: ['traductor', 'translate', 'traducir'],
  },
  {
    id: 'google',
    name: 'Google',
    url: 'https://www.google.com',
    searchUrlTemplate: 'https://www.google.com/search?q={q}',
    keywords: ['google', 'buscador', 'navegador', 'internet', 'web'],
  },
];

export function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeUrlInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return isSafeExternalUrl(candidate) ? candidate : null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function findMatchingApp(rawName: string, apps: QuickApp[]): QuickApp | null {
  const target = normalizeText(rawName);
  if (!target) return null;

  // Exact match by name or keyword first
  for (const app of apps) {
    if (normalizeText(app.name) === target) return app;
    if (app.keywords.some((k) => normalizeText(k) === target)) return app;
  }

  // Partial containment match
  for (const app of apps) {
    const normName = normalizeText(app.name);
    if (normName.includes(target) || target.includes(normName)) return app;
    if (
      app.keywords.some((k) => {
        const nk = normalizeText(k);
        return nk.includes(target) || target.includes(nk);
      })
    ) {
      return app;
    }
  }
  return null;
}

export function buildAppUrl(app: QuickApp, query?: string): string {
  const cleanQuery = query?.trim();
  if (cleanQuery && app.searchUrlTemplate) {
    return app.searchUrlTemplate.replace('{q}', encodeURIComponent(cleanQuery));
  }
  return app.url;
}

const TEXT_EXTS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'tsv',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'swift',
  'c',
  'cpp',
  'h',
  'cs',
  'php',
  'sql',
  'sh',
  'html',
  'htm',
  'css',
  'scss',
  'svg',
  'log',
]);

export function classifyLocalFile(file: File): IndexedFile {
  const name = file.name;
  const relPath =
    (file as File & { webkitRelativePath?: string }).webkitRelativePath || name;
  const parts = name.toLowerCase().split('.');
  const extension = parts.length > 1 ? parts[parts.length - 1] : '';
  const mime = (file.type || '').toLowerCase();

  let kind: IndexedFile['kind'] = 'other';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(extension)) {
    kind = 'image';
  } else if (mime === 'application/pdf' || extension === 'pdf') {
    kind = 'pdf';
  } else if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(extension)) {
    kind = 'audio';
  } else if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv'].includes(extension)) {
    kind = 'video';
  } else if (mime.startsWith('text/') || mime === 'application/json' || TEXT_EXTS.has(extension)) {
    kind = 'text';
  }

  return {
    id: `${relPath}-${file.size}-${file.lastModified}`,
    name,
    path: relPath,
    extension,
    size: file.size,
    mimeType: mime || 'application/octet-stream',
    lastModified: file.lastModified,
    kind,
    file,
  };
}

export function searchIndexedFiles(
  files: IndexedFile[],
  rawQuery: string,
  rawExt?: string,
): IndexedFile[] {
  const query = normalizeText(rawQuery);
  const extFilter = rawExt ? rawExt.toLowerCase().replace(/^\./, '').trim() : '';
  const tokens = query.split(/\s+/).filter(Boolean);

  return files
    .map((item) => {
      if (extFilter && item.extension !== extFilter) {
        return { item, score: 0 };
      }
      if (tokens.length === 0) {
        return { item, score: 1 };
      }
      const normName = normalizeText(item.name);
      const normPath = normalizeText(item.path);
      let score = 0;

      if (normName === query) score += 100;
      else if (normName.startsWith(query)) score += 60;
      else if (normName.includes(query)) score += 40;
      else if (normPath.includes(query)) score += 25;

      let matchedTokens = 0;
      for (const tok of tokens) {
        if (normName.includes(tok)) {
          score += 18;
          matchedTokens += 1;
        } else if (normPath.includes(tok)) {
          score += 10;
          matchedTokens += 1;
        }
      }
      if (matchedTokens === tokens.length && tokens.length > 1) {
        score += 20;
      }
      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.item.lastModified - a.item.lastModified)
    .map((entry) => entry.item);
}

// Wake-word detector accounting for common Spanish speech-to-text variants of "Jarvis"
const WAKE_REGEX =
  /\b(?:(?:hey|hei|ey|ei|oye|ok|okay|okey|hola)\s+)?(jarvis|yarvis|harvis|garvis|jarbis|yarbis|jervis|charvis|jarvi|jarviz|iarvis)\b[,.:;!?]*/i;

export function detectWakeWord(transcript: string): { matched: boolean; trailingCommand: string } {
  const clean = transcript
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const match = WAKE_REGEX.exec(clean);
  if (!match) {
    return { matched: false, trailingCommand: '' };
  }
  const endIdx = match.index + match[0].length;
  const trailing = transcript.slice(endIdx).replace(/^[\s,.:;!?-]+/, '').trim();
  return { matched: true, trailingCommand: trailing };
}
