import type { Attachment } from '../types';

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per file
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);

const TEXT_EXTENSIONS = new Set([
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
  'env',
  'js',
  'mjs',
  'cjs',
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
  'hpp',
  'cs',
  'php',
  'sql',
  'sh',
  'bash',
  'zsh',
  'html',
  'htm',
  'css',
  'scss',
  'svg',
  'log',
]);

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`No se pudo leer el archivo ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`No se pudo leer el archivo ${file.name}.`));
    reader.readAsText(file);
  });
}

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export async function processFileToAttachment(file: File): Promise<Attachment> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${file.name}" supera el límite de 8 MB.`);
  }

  const mime = (file.type || '').toLowerCase();
  const ext = getExtension(file.name);
  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (IMAGE_MIMES.has(mime)) {
    const dataUrl = await readAsDataUrl(file);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    return {
      id,
      name: file.name,
      mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
      size: file.size,
      kind: 'image',
      data: base64,
      previewUrl: dataUrl,
    };
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    const dataUrl = await readAsDataUrl(file);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    return {
      id,
      name: file.name,
      mimeType: 'application/pdf',
      size: file.size,
      kind: 'pdf',
      data: base64,
    };
  }

  if (mime.startsWith('text/') || mime === 'application/json' || TEXT_EXTENSIONS.has(ext)) {
    const text = await readAsText(file);
    return {
      id,
      name: file.name,
      mimeType: mime || 'text/plain',
      size: file.size,
      kind: 'text',
      data: text.slice(0, 80_000),
    };
  }

  throw new Error(
    `Formato no compatible para "${file.name}". Usa imágenes, PDF o archivos de texto y código.`,
  );
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result ?? '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo procesar el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}
