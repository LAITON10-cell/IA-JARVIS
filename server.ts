import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, ThinkingLevel, Type } from '@google/genai';
import type { Content, FunctionDeclaration, LiveServerMessage, Part } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side client with required telemetry header
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client required for speechMetadata and speechConfig on SDK >= 3.0
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client required for Live API (BidiGenerateContent) on SDK >= 3.0
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

type ReasoningDepth = 'lite' | 'fast' | 'balanced' | 'deep' | 'max';
type ResponseLength = 'concise' | 'normal' | 'detailed';
type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

interface IncomingAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'text';
  data?: string;
}

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
  attachments?: IncomingAttachment[];
}

interface WebSource {
  uri: string;
  title: string;
  domain: string;
}

const ALLOWED_VOICES = new Set<VoiceName>(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
const ALLOWED_AUDIO_MIMES = new Set<string>([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);
const ALLOWED_BINARY_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

// Live JARVIS tool declarations
const JARVIS_LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'create_timer',
    description:
      'Crea e inicia un temporizador de cuenta regresiva visible en el panel con alerta sonora al terminar.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: {
          type: Type.STRING,
          description: 'Nombre breve del temporizador, por ejemplo "Café" o "Descanso".',
        },
        seconds: {
          type: Type.INTEGER,
          description: 'Duración total en segundos (entre 5 y 86400).',
        },
      },
      required: ['label', 'seconds'],
    },
  },
  {
    name: 'cancel_timer',
    description: 'Cancela y elimina un temporizador activo por su nombre (o el último si se omite).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: {
          type: Type.STRING,
          description: 'Nombre o parte del nombre del temporizador a cancelar.',
        },
      },
    },
  },
  {
    name: 'add_task',
    description: 'Agrega una nueva tarea a la lista de pendientes del usuario en el panel.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Descripción concisa de la tarea.',
        },
        priority: {
          type: Type.STRING,
          description: 'Prioridad de la tarea: "alta", "media" o "baja".',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'complete_task',
    description: 'Marca como completada una tarea existente que coincida con el texto indicado.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Título o palabras clave de la tarea a completar.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'save_note',
    description: 'Guarda una nota o dato importante en la memoria persistente del panel.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Título corto de la nota.',
        },
        content: {
          type: Type.STRING,
          description: 'Contenido completo a recordar.',
        },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'get_workspace_status',
    description:
      'Consulta la hora local actual, la fecha, los temporizadores activos, las tareas pendientes y las notas guardadas del usuario.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        section: {
          type: Type.STRING,
          description: 'Sección a consultar: "todo", "temporizadores", "tareas" o "notas".',
        },
      },
    },
  },
  {
    name: 'calculate',
    description:
      'Evalúa con exactitud una expresión matemática aritmética (+, -, *, /, ^, paréntesis, decimales).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        expression: {
          type: Type.STRING,
          description: 'Expresión matemática, por ejemplo "(1450 * 0.19) + 1450".',
        },
      },
      required: ['expression'],
    },
  },
  {
    name: 'search_files',
    description:
      'Busca archivos reales dentro de la carpeta o archivos que el usuario haya vinculado en la pestaña Archivos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Nombre, palabra clave o ruta parcial del archivo a buscar (vacío para listar recientes).',
        },
        extension: {
          type: Type.STRING,
          description: 'Extensión opcional para filtrar, por ejemplo "pdf", "png", "txt", "ts".',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'open_file',
    description:
      'Abre y muestra en pantalla un archivo real vinculado por el usuario (imagen, PDF, audio, video, texto o código).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Nombre o palabras clave del archivo a abrir.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'open_app',
    description:
      'Abre una vista interna de la aplicación (chat, tareas, notas, temporizadores, archivos, apps, configuracion) o prepara el acceso directo listo para abrir una app web (YouTube, Spotify, Gmail, WhatsApp Web, Google Drive, Maps, GitHub, Google, o accesos personalizados del usuario).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Nombre de la app, sitio web o sección interna (ej. "YouTube", "Spotify", "Gmail", "chat", "archivos").',
        },
        query: {
          type: Type.STRING,
          description: 'Búsqueda opcional dentro de esa app (ej. "Iron Man" al abrir YouTube o Google).',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'browse_web',
    description:
      'Busca información actualizada en internet usando búsqueda web real y devuelve un resumen con fuentes verificadas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Consulta de búsqueda clara y específica en internet.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'visit_website',
    description:
      'Entra a un sitio web público específico (URL http/https), lee su contenido real y extrae la información solicitada.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: 'Dirección web completa, por ejemplo "https://es.wikipedia.org/wiki/Iron_Man".',
        },
        question: {
          type: Type.STRING,
          description: 'Qué dato o resumen concreto buscar dentro de la página (opcional).',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'start_screen_share',
    description:
      'Activa o verifica la vista en tiempo real de la pantalla del PC del usuario cuando pregunta si puedes ver su pantalla, qué estás viendo o pide ayuda con algo abierto en su equipo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Breve descripción de lo que el usuario quiere que mires en su pantalla.',
        },
      },
    },
  },
  {
    name: 'start_camera',
    description:
      'Abre y activa la cámara del dispositivo en tiempo real cuando el usuario pide abrir la cámara o mostrar algo frente a ella.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Motivo breve para abrir la cámara.',
        },
      },
    },
  },
  {
    name: 'stop_vision',
    description:
      'Cierra o detiene la transmisión activa de pantalla o cámara cuando el usuario pide dejar de ver, apagar la cámara o dejar de compartir pantalla.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'go_standby',
    description:
      'Pone a J.A.R.V.I.S. en modo espera y vuelve a la escucha silenciosa de "Hey Jarvis" cuando el usuario se despide o dice "descansa", "eso es todo", "adiós Jarvis".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Motivo breve de despedida.',
        },
      },
    },
  },
];

// Validate public HTTP(S) URLs and block private/loopback/metadata targets (SSRF protection)
function isPublicHttpUrl(raw: string): URL | null {
  try {
    const candidate = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host.includes(':') ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal' ||
      host === 'metadata' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.startsWith('100.64.')
    ) {
      return null;
    }
    const m172 = /^172\.(\d+)\./.exec(host);
    if (m172) {
      const octet = Number(m172[1]);
      if (octet >= 16 && octet <= 31) return null;
    }
    if (!host.includes('.')) return null;
    return parsed;
  } catch {
    return null;
  }
}

function htmlToPlainText(html: string): { title: string; text: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (titleMatch?.[1] || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  return { title, text };
}

async function runLiveWebSearch(
  query: string,
): Promise<{ ok: true; answer: string; sources: WebSource[] } | { ok: false; error: string }> {
  const cleanQuery = query.trim().slice(0, 300);
  if (!cleanQuery) return { ok: false, error: 'Consulta de búsqueda vacía.' };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Busca en la web y responde en español directo y conciso (máximo 75 palabras): ${cleanQuery}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ googleSearch: {} }],
      },
    });
    const sourceMap = new Map<string, WebSource>();
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    for (const c of chunks) {
      const uri = c.web?.uri;
      if (typeof uri === 'string' && isSafeHttpUrl(uri) && !sourceMap.has(uri)) {
        sourceMap.set(uri, {
          uri,
          title:
            typeof c.web?.title === 'string' && c.web.title.trim()
              ? c.web.title.trim()
              : extractDomain(uri),
          domain: extractDomain(uri),
        });
      }
    }
    return {
      ok: true,
      answer: (response.text ?? '').trim().slice(0, 2000) || 'No se encontraron datos concluyentes.',
      sources: Array.from(sourceMap.values()).slice(0, 6),
    };
  } catch (err) {
    const formatted = formatApiError(err);
    return { ok: false, error: formatted.message };
  }
}

async function runLiveVisitWebsite(
  rawUrl: string,
  question?: string,
): Promise<
  | { ok: true; url: string; title: string; content: string }
  | { ok: false; error: string }
> {
  const parsed = isPublicHttpUrl(rawUrl);
  if (!parsed) {
    return { ok: false, error: 'URL no válida o no permitida. Solo se permiten sitios web públicos http/https.' };
  }

  try {
    const resp = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(5500),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; JarvisWebReader/1.0)',
        Accept: 'text/html, text/plain, application/json;q=0.9, */*;q=0.5',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
    });

    // Verify redirected destination is still a safe public URL
    if (!isPublicHttpUrl(resp.url)) {
      return { ok: false, error: 'La redirección apunta a una dirección no permitida.' };
    }

    if (!resp.ok) {
      return { ok: false, error: `El sitio respondió con código HTTP ${resp.status}.` };
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (
      !contentType.includes('text/') &&
      !contentType.includes('application/json') &&
      !contentType.includes('application/xml') &&
      !contentType.includes('application/xhtml')
    ) {
      return { ok: false, error: `El enlace apunta a un archivo no legible como texto (${contentType || 'binario'}).` };
    }

    // Stream up to 250 KB safely
    const reader = resp.body?.getReader();
    let rawText = '';
    if (reader) {
      const decoder = new TextDecoder();
      let totalBytes = 0;
      const limit = 160_000;
      while (totalBytes < limit) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        rawText += decoder.decode(value, { stream: true });
      }
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
    } else {
      rawText = (await resp.text()).slice(0, 160_000);
    }

    const { title, text } = contentType.includes('html')
      ? htmlToPlainText(rawText)
      : { title: extractDomain(resp.url), text: rawText.replace(/\s+/g, ' ').trim() };

    const excerpt = text.slice(0, 3200);
    if (!excerpt) {
      return { ok: false, error: 'La página no devolvió texto legible (puede requerir JavaScript o inicio de sesión).' };
    }

    return {
      ok: true,
      url: resp.url,
      title: title || extractDomain(resp.url),
      content: question?.trim()
        ? `Pregunta del usuario: ${question.trim()}\n\nContenido extraído:\n${excerpt}`
        : excerpt,
    };
  } catch (err) {
    const msg = err instanceof Error && err.name === 'TimeoutError'
      ? 'El sitio web tardó demasiado en responder.'
      : 'No se pudo acceder a ese sitio web en este momento.';
    return { ok: false, error: msg };
  }
}

// Safe recursive-descent arithmetic evaluator (no eval / Function)
function evaluateMathExpression(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const input = raw.replace(/\s+/g, '').replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/');
  if (!input || input.length > 160 || !/^[0-9+\-*/().^]+$/.test(input)) {
    return { ok: false, error: 'Expresión matemática no válida.' };
  }

  let pos = 0;

  const parseExpression = (): number => {
    let left = parseTerm();
    while (pos < input.length && (input[pos] === '+' || input[pos] === '-')) {
      const op = input[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (pos < input.length && (input[pos] === '*' || input[pos] === '/')) {
      const op = input[pos++];
      const right = parsePower();
      if (op === '/' && right === 0) throw new Error('División entre cero');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (pos < input.length && input[pos] === '^') {
      pos++;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (input[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (input[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (input[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (input[pos] !== ')') throw new Error('Paréntesis sin cerrar');
      pos++;
      return val;
    }
    const start = pos;
    let dots = 0;
    while (pos < input.length && (/[0-9]/.test(input[pos]) || input[pos] === '.')) {
      if (input[pos] === '.') dots++;
      if (dots > 1) throw new Error('Número decimal inválido');
      pos++;
    }
    if (start === pos) throw new Error('Se esperaba un número');
    const num = Number(input.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Número fuera de rango');
    return num;
  };

  try {
    const result = parseExpression();
    if (pos !== input.length || !Number.isFinite(result)) {
      return { ok: false, error: 'No se pudo evaluar la expresión.' };
    }
    return { ok: true, value: Math.round(result * 1e10) / 1e10 };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de cálculo.',
    };
  }
}

function buildJarvisLiveInstruction(userTitle: string, customInstruction: string): string {
  const today = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const address = userTitle.trim() || 'señor';

  const lines = [
    'Eres J.A.R.V.I.S., un asistente de inteligencia artificial por voz y visión en tiempo real con un estilo sereno, brillante, cortés y sutilmente ingenioso.',
    `Dirígete al usuario de forma natural como "${address}" cuando encaje, sin repetirlo en exceso en cada frase.`,
    'Habla en español natural, directo y ágil (1 o 2 frases cortas por defecto, salvo que el usuario pida una explicación larga). Evita rodeos, introducciones innecesarias, símbolos de Markdown o leer URLs.',
    `Fecha actual: ${today}.`,
    'Tienes herramientas reales: ver la pantalla del PC (start_screen_share), abrir la cámara (start_camera), detener cámara/pantalla (stop_vision), entrar y leer sitios web públicos (visit_website), buscar información en internet con fuentes (browse_web), preparar accesos directos para apps web y abrir vistas internas (open_app), buscar y abrir archivos reales vinculados (search_files, open_file), temporizadores con alarma sonora (create_timer, cancel_timer), tareas (add_task, complete_task), notas en memoria (save_note), estado del panel (get_workspace_status), cálculos exactos (calculate) y volver a modo espera (go_standby).',
    'Usa visit_website cuando el usuario mencione un sitio web o enlace concreto para leerlo y resumirlo. Usa browse_web cuando pida noticias, clima, precios o datos recientes de internet. Usa open_app cuando quiera abrir una app o sitio en su navegador.',
    'Cuando el usuario pida buscar o abrir un archivo y no haya ninguna carpeta vinculada aún, infórmale con claridad que vincule primero su carpeta en la pestaña Archivos del panel derecho.',
    'Si el usuario se despide o te pide descansar ("adiós Jarvis", "descansa", "eso es todo"), despídete en una frase muy breve y llama a go_standby.',
    'La visión de pantalla y cámara está siempre disponible y lista. Cuando el usuario te pregunte "¿puedes ver mi pantalla?", "¿qué ves?" o te pida abrir la cámara, responde que SÍ: si ya recibes imagen, describe de inmediato lo que ves; si aún no está compartida, llama a start_screen_share o start_camera. Si la herramienta indica que falta un clic de permiso del navegador, dile brevemente que elija su pantalla o pulse el botón en pantalla para empezar a verla.',
  ];

  const extra = customInstruction.trim();
  if (extra) {
    lines.push(`Instrucciones adicionales del usuario:\n${extra.slice(0, 1500)}`);
  }

  return lines.join('\n\n');
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Error desconocido');
  const lower = raw.toLowerCase();
  const statusProp =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: 'No se encontró una clave de API configurada. Revísala en Settings > Secrets.',
    };
  }
  if (
    statusProp === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid')
  ) {
    return {
      status: 403,
      message:
        'La clave de API no es válida o no tiene permisos suficientes. Verifícala en Settings > Secrets.',
    };
  }
  if (statusProp === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Se alcanzó el límite temporal de solicitudes. Intenta de nuevo en unos segundos o revisa tu plan en Settings > Secrets.',
    };
  }
  if (statusProp === 404 || lower.includes('not_found')) {
    return {
      status: 404,
      message: 'El modelo solicitado no está disponible en este momento.',
    };
  }
  if (statusProp === 400 || lower.includes('invalid_argument')) {
    return {
      status: 400,
      message:
        'La solicitud contiene un archivo o formato no compatible. Revisa el mensaje e inténtalo nuevamente.',
    };
  }
  return {
    status: statusProp && statusProp >= 400 && statusProp < 600 ? statusProp : 500,
    message: 'Ocurrió un error al procesar la respuesta. Intenta de nuevo en un momento.',
  };
}

function isRetryableError(err: unknown): boolean {
  const statusProp =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;
  if (statusProp === 500 || statusProp === 502 || statusProp === 503 || statusProp === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return msg.includes('unavailable') || msg.includes('overloaded') || msg.includes('econnreset');
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isRetryableError(err)) {
        throw err;
      }
      const delayMs = 450 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
}

function buildSystemInstruction(
  baseInstruction: string,
  responseLength: ResponseLength,
  webSearch: boolean,
): string {
  const today = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const lengthGuidance: Record<ResponseLength, string> = {
    concise: 'Mantén tus respuestas breves, directas y al grano, sin rellenos innecesarios.',
    normal:
      'Ofrece respuestas claras, bien estructuradas y con la profundidad justa para la consulta.',
    detailed:
      'Explica con profundidad, incluye matices, ejemplos prácticos y pasos claros cuando aporten valor.',
  };

  const parts: string[] = [
    'Eres un asistente de inteligencia artificial preciso, claro, útil y honesto.',
    'Responde siempre en el mismo idioma en que te escriba el usuario (por defecto en español natural y fluido).',
    `Fecha actual de referencia: ${today}.`,
    lengthGuidance[responseLength] ?? lengthGuidance.normal,
    'Utiliza Markdown limpio cuando mejore la lectura: encabezados sobrios, listas, tablas para comparaciones y bloques de código con su lenguaje etiquetado.',
    'Si no sabes un dato con certeza o falta contexto, indícalo con transparencia sin inventar información.',
  ];

  if (webSearch) {
    parts.push(
      'Tienes acceso a búsqueda web actualizada y lectura de enlaces. Úsalos cuando necesites datos recientes, verificables o el contenido de una URL mencionada.',
    );
  }

  const trimmedCustom = baseInstruction.trim();
  if (trimmedCustom) {
    parts.push(`Instrucciones activas del asistente:\n${trimmedCustom.slice(0, 4000)}`);
  }

  return parts.join('\n\n');
}

function mapDepthToModel(
  depth: ReasoningDepth,
  webSearch: boolean,
): { model: string; thinkingLevel: ThinkingLevel; includeThoughts: boolean } {
  if (depth === 'lite' && !webSearch) {
    return {
      model: 'gemini-3.1-flash-lite',
      thinkingLevel: ThinkingLevel.MINIMAL,
      includeThoughts: false,
    };
  }
  switch (depth) {
    case 'lite':
    case 'fast':
      return {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.LOW,
        includeThoughts: false,
      };
    case 'balanced':
      return {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.MEDIUM,
        includeThoughts: true,
      };
    case 'deep':
      return {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.HIGH,
        includeThoughts: true,
      };
    case 'max':
      return {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.XHIGH,
        includeThoughts: true,
      };
    default:
      return {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.MEDIUM,
        includeThoughts: true,
      };
  }
}

function normalizeMimeType(raw: string): string {
  return raw.split(';')[0].trim().toLowerCase();
}

function buildContents(messages: IncomingMessage[]): Content[] {
  const contents: Content[] = [];
  for (const msg of messages) {
    if (msg.role !== 'user' && msg.role !== 'model') continue;
    const parts: Part[] = [];

    if (Array.isArray(msg.attachments)) {
      for (const att of msg.attachments.slice(0, 4)) {
        if (!att || typeof att.name !== 'string') continue;
        const cleanMime = normalizeMimeType(att.mimeType || 'application/octet-stream');
        if (att.kind === 'text' && typeof att.data === 'string' && att.data.length > 0) {
          const snippet = att.data.slice(0, 80_000);
          parts.push({
            text: `[Archivo adjunto: ${att.name}]\n\`\`\`\n${snippet}\n\`\`\``,
          });
        } else if (
          (att.kind === 'image' || att.kind === 'pdf') &&
          typeof att.data === 'string' &&
          att.data.length > 0 &&
          ALLOWED_BINARY_MIMES.has(cleanMime)
        ) {
          parts.push({
            inlineData: {
              mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
              data: att.data,
            },
          });
        }
      }
    }

    const text = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (text) {
      parts.push({ text });
    } else if (parts.length > 0 && msg.role === 'user') {
      parts.push({ text: 'Analiza el archivo adjunto.' });
    }

    if (parts.length > 0) {
      contents.push({ role: msg.role, parts });
    }
  }
  return contents;
}

function extractDomain(rawUri: string): string {
  try {
    const parsed = new URL(rawUri);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return rawUri;
  }
}

function isSafeHttpUrl(rawUri: string): boolean {
  try {
    const parsed = new URL(rawUri);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' bloque de código omitido. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]{1,3}\s?/g, '')
    .replace(/\|/g, ', ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, liveSupported: true });
  });

  // Streaming conversational chat (SSE)
  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      const formatted = formatApiError(new Error('Missing GEMINI_API_KEY'));
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const body = req.body as {
      messages?: IncomingMessage[];
      depth?: ReasoningDepth;
      webSearch?: boolean;
      systemInstruction?: string;
      responseLength?: ResponseLength;
    };

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Debes enviar al menos un mensaje.' });
      return;
    }

    const depth: ReasoningDepth =
      body.depth && ['lite', 'fast', 'balanced', 'deep', 'max'].includes(body.depth)
        ? body.depth
        : 'balanced';
    const responseLength: ResponseLength =
      body.responseLength && ['concise', 'normal', 'detailed'].includes(body.responseLength)
        ? body.responseLength
        : 'normal';
    const webSearch = Boolean(body.webSearch);
    const customInstruction =
      typeof body.systemInstruction === 'string' ? body.systemInstruction : '';

    const contents = buildContents(body.messages.slice(-40));
    if (contents.length === 0) {
      res.status(400).json({ error: 'No se encontró contenido válido en la conversación.' });
      return;
    }

    const { model, thinkingLevel, includeThoughts } = mapDepthToModel(depth, webSearch);
    const systemInstruction = buildSystemInstruction(customInstruction, responseLength, webSearch);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const hasUrlInMessages = body.messages.some(
      (m) => typeof m.text === 'string' && /https?:\/\/\S+/i.test(m.text),
    );
    const activeTools = webSearch
      ? hasUrlInMessages
        ? [{ googleSearch: {} }, { urlContext: {} }]
        : [{ googleSearch: {} }]
      : undefined;

    try {
      const stream = await withRetry(() =>
        ai.models.generateContentStream({
          model,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: {
              thinkingLevel,
              ...(includeThoughts ? { includeThoughts: true } : {}),
            },
            ...(activeTools ? { tools: activeTools } : {}),
          },
        }),
      );

      const sourceMap = new Map<string, WebSource>();
      const querySet = new Set<string>();

      for await (const chunk of stream) {
        if (clientClosed) break;

        const candidate = chunk.candidates?.[0];
        const parts = candidate?.content?.parts;

        if (Array.isArray(parts) && parts.length > 0) {
          for (const part of parts) {
            if (typeof part.text === 'string' && part.text.length > 0) {
              if (part.thought) {
                sendEvent({ type: 'thought', text: part.text });
              } else {
                sendEvent({ type: 'delta', text: part.text });
              }
            }
          }
        } else if (typeof chunk.text === 'string' && chunk.text.length > 0) {
          sendEvent({ type: 'delta', text: chunk.text });
        }

        const grounding = candidate?.groundingMetadata;
        if (Array.isArray(grounding?.webSearchQueries)) {
          for (const q of grounding.webSearchQueries) {
            if (typeof q === 'string' && q.trim()) {
              querySet.add(q.trim());
            }
          }
        }
        if (Array.isArray(grounding?.groundingChunks)) {
          for (const gChunk of grounding.groundingChunks) {
            const uri = gChunk.web?.uri;
            if (typeof uri === 'string' && isSafeHttpUrl(uri) && !sourceMap.has(uri)) {
              const title =
                typeof gChunk.web?.title === 'string' && gChunk.web.title.trim()
                  ? gChunk.web.title.trim()
                  : extractDomain(uri);
              sourceMap.set(uri, {
                uri,
                title,
                domain: extractDomain(uri),
              });
            }
          }
        }
      }

      if (!clientClosed) {
        if (sourceMap.size > 0 || querySet.size > 0) {
          sendEvent({
            type: 'sources',
            sources: Array.from(sourceMap.values()).slice(0, 12),
            queries: Array.from(querySet).slice(0, 6),
          });
        }
        sendEvent({ type: 'done' });
      }
    } catch (err) {
      console.error('[/api/chat/stream] Error:', err);
      const formatted = formatApiError(err);
      sendEvent({ type: 'error', message: formatted.message, status: formatted.status });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Concise automatic conversation title generation
  app.post('/api/title', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'Clave de API no configurada.' });
      return;
    }

    const { userMessage, assistantMessage } = req.body as {
      userMessage?: string;
      assistantMessage?: string;
    };

    const promptText = typeof userMessage === 'string' ? userMessage.trim().slice(0, 600) : '';
    if (!promptText) {
      res.status(400).json({ error: 'Mensaje vacío.' });
      return;
    }

    const replySnippet =
      typeof assistantMessage === 'string' ? assistantMessage.trim().slice(0, 400) : '';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Genera un título breve y descriptivo (máximo 6 palabras, sin comillas, sin punto final, en el mismo idioma del mensaje) para esta conversación.\n\nUsuario: ${promptText}\nAsistente: ${replySnippet}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
      const rawTitle = (response.text ?? '')
        .replace(/["«»*#`]/g, '')
        .replace(/[.?!]+$/, '')
        .trim();
      const title = rawTitle.slice(0, 64) || promptText.slice(0, 48);
      res.json({ title });
    } catch {
      res.json({ title: promptText.slice(0, 48) });
    }
  });

  // Voice transcription via gemini-3.5-transcribe
  app.post('/api/transcribe', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      const formatted = formatApiError(new Error('Missing GEMINI_API_KEY'));
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const { audioBase64, mimeType } = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (typeof audioBase64 !== 'string' || audioBase64.length < 32) {
      res.status(400).json({ error: 'No se recibió audio válido para transcribir.' });
      return;
    }

    const cleanMime = normalizeMimeType(mimeType || 'audio/webm');
    const resolvedMime = ALLOWED_AUDIO_MIMES.has(cleanMime) ? cleanMime : 'audio/webm';

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: resolvedMime,
                  data: audioBase64,
                },
              },
              {
                text: 'Transcribe este audio con exactitud y puntuación natural. Devuelve únicamente el texto transcrito, sin comentarios adicionales.',
              },
            ],
          },
        }),
      );
      const text = (response.text ?? '').trim();
      res.json({ text });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Natural Text-to-Speech via gemini-3.8-flash-lite-tts (unary returns complete WAV file)
  app.post('/api/tts', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      const formatted = formatApiError(new Error('Missing GEMINI_API_KEY'));
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const { text, voice } = req.body as { text?: string; voice?: string };
    const cleaned = typeof text === 'string' ? stripMarkdownForSpeech(text).slice(0, 2600) : '';
    if (!cleaned) {
      res.status(400).json({ error: 'No hay texto disponible para leer en voz alta.' });
      return;
    }

    const selectedVoice: VoiceName =
      voice && ALLOWED_VOICES.has(voice as VoiceName) ? (voice as VoiceName) : 'Charon';

    try {
      const response = await withRetry(() =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleaned,
                  speechMetadata: {
                    style: 'Voz serena, culta, clara y elegante, con dicción precisa.',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        }),
      );

      const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: 'No se pudo generar el audio. Intenta nuevamente.' });
        return;
      }
      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Create HTTP server first so both /api/live and optional Vite HMR can share port 3000 cleanly
  const httpServer = http.createServer(app);
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  // Serve frontend: built assets in production, Vite middleware in dev
  const distDir = path.resolve(__dirname, 'dist');
  if (IS_PROD && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    if (hmrDisabled) {
      // Vite's middleware client still attempts a WebSocket connection (defaulting to port 24678)
      // even when server.hmr/ws are disabled. Provide the exact exported helpers (style injection,
      // no-op HMR context, injectQuery, ErrorOverlay) without opening an HMR WebSocket.
      const noopViteClient = [
        'const sheetsMap = new Map();',
        'let lastInsertedStyle;',
        'export function updateStyle(id, content) {',
        '  let style = sheetsMap.get(id);',
        '  if (!style) {',
        '    style = document.createElement("style");',
        '    style.setAttribute("type", "text/css");',
        '    style.setAttribute("data-vite-dev-id", id);',
        '    style.textContent = content;',
        '    if (!lastInsertedStyle) {',
        '      document.head.appendChild(style);',
        '      setTimeout(() => { lastInsertedStyle = undefined; }, 0);',
        '    } else {',
        '      lastInsertedStyle.insertAdjacentElement("afterend", style);',
        '    }',
        '    lastInsertedStyle = style;',
        '  } else if (style.textContent !== content) {',
        '    style.textContent = content;',
        '  }',
        '  sheetsMap.set(id, style);',
        '}',
        'export function removeStyle(id) {',
        '  const style = sheetsMap.get(id);',
        '  if (style) {',
        '    style.remove();',
        '    sheetsMap.delete(id);',
        '  }',
        '}',
        'export function createHotContext() {',
        '  return {',
        '    data: {},',
        '    accept() {},',
        '    acceptExports() {},',
        '    dispose() {},',
        '    prune() {},',
        '    invalidate() {},',
        '    on() {},',
        '    off() {},',
        '    send() {},',
        '  };',
        '}',
        'export function injectQuery(url, queryToInject) {',
        '  if (!url || (url[0] !== "." && url[0] !== "/")) return url;',
        '  const pathname = url.replace(/[?#].*$/, "");',
        '  const { search, hash } = new URL(url, "http://vite.dev");',
        '  return `${pathname}?${queryToInject}${search ? "&" + search.slice(1) : ""}${hash || ""}`;',
        '}',
        'export class ErrorOverlay extends HTMLElement {',
        '  constructor() { super(); }',
        '  close() { this.remove(); }',
        '}',
        '',
      ].join('\n');

      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(noopViteClient);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : undefined,
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Attach WebSocket bridge for Gemini Live API (/api/live)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 10 * 1024 * 1024 });

  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath === '/api/live') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else if (IS_PROD || hmrDisabled) {
      socket.destroy();
    }
    // In dev with HMR enabled, let Vite's attached upgrade handler accept vite-hmr sockets
  });

  wss.on('connection', (clientWs: WebSocket, req: http.IncomingMessage) => {
    if (!process.env.GEMINI_API_KEY) {
      sendWsJson(clientWs, {
        type: 'error',
        message: 'No se encontró la clave de API. Configúrala en Settings > Secrets.',
      });
      clientWs.close();
      return;
    }

    const parsedUrl = new URL(req.url || '/api/live', 'http://localhost');
    const requestedVoice = parsedUrl.searchParams.get('voice') || 'Charon';
    const voiceName: VoiceName = ALLOWED_VOICES.has(requestedVoice as VoiceName)
      ? (requestedVoice as VoiceName)
      : 'Charon';
    const userTitle = (parsedUrl.searchParams.get('title') || 'señor').slice(0, 40);
    const customInst = (parsedUrl.searchParams.get('inst') || '').slice(0, 1500);

    type LiveSession = Awaited<ReturnType<typeof liveAi.live.connect>>;
    let liveSession: LiveSession | null = null;
    let isClosing = false;
    const pendingClientTools = new Map<
      string,
      { name: string; timer: ReturnType<typeof setTimeout> }
    >();

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      for (const [, entry] of pendingClientTools) {
        clearTimeout(entry.timer);
      }
      pendingClientTools.clear();
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    };

    const sessionPromise = liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: JARVIS_LIVE_TOOLS }],
        systemInstruction: buildJarvisLiveInstruction(userTitle, customInst),
      },
      callbacks: {
        onopen: () => {
          sendWsJson(clientWs, { type: 'ready', voice: voiceName });
        },
        onmessage: (message: LiveServerMessage) => {
          if (isClosing) return;

          const serverContent = message.serverContent;
          if (serverContent?.modelTurn?.parts) {
            for (const part of serverContent.modelTurn.parts) {
              if (part.inlineData?.data) {
                sendWsJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }
          }

          if (serverContent?.inputTranscription?.text) {
            sendWsJson(clientWs, {
              type: 'input_transcript',
              text: serverContent.inputTranscription.text,
            });
          }

          if (serverContent?.outputTranscription?.text) {
            sendWsJson(clientWs, {
              type: 'output_transcript',
              text: serverContent.outputTranscription.text,
            });
          }

          if (serverContent?.interrupted) {
            sendWsJson(clientWs, { type: 'interrupted' });
          }

          if (serverContent?.turnComplete) {
            sendWsJson(clientWs, { type: 'turn_complete' });
          }

          if (message.toolCall?.functionCalls?.length) {
            for (const call of message.toolCall.functionCalls) {
              const callId = call.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const callName = call.name || '';
              const callArgs = (call.args ?? {}) as Record<string, unknown>;

              if (callName === 'calculate') {
                const expr = typeof callArgs.expression === 'string' ? callArgs.expression : '';
                const evalRes = evaluateMathExpression(expr);
                const payload = evalRes.ok
                  ? { expression: expr, result: evalRes.value }
                  : { expression: expr, error: evalRes.error };

                sendWsJson(clientWs, {
                  type: 'tool_log',
                  name: callName,
                  summary: evalRes.ok ? `${expr} = ${evalRes.value}` : evalRes.error,
                });

                void sessionPromise.then((s) => {
                  if (!isClosing) {
                    s.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: callName,
                          response: payload,
                        },
                      ],
                    });
                  }
                });
              } else if (callName === 'browse_web') {
                const query = typeof callArgs.query === 'string' ? callArgs.query.trim() : '';
                sendWsJson(clientWs, {
                  type: 'tool_log',
                  name: callName,
                  summary: query ? `Buscando en la web: «${query}»` : 'Buscando en la web…',
                });

                void runLiveWebSearch(query)
                  .then((searchRes) => {
                    if (isClosing) return;
                    if (searchRes.ok && searchRes.sources.length > 0) {
                      sendWsJson(clientWs, {
                        type: 'web_sources',
                        sources: searchRes.sources,
                      });
                    }
                    sendWsJson(clientWs, {
                      type: 'tool_log',
                      name: callName,
                      summary: searchRes.ok
                        ? `Búsqueda lista (${searchRes.sources.length} fuente${searchRes.sources.length === 1 ? '' : 's'})`
                        : searchRes.error,
                    });
                    const responsePayload = searchRes.ok
                      ? {
                          ok: true,
                          answer: searchRes.answer,
                          sources: searchRes.sources.map((s) => ({
                            title: s.title,
                            url: s.uri,
                            domain: s.domain,
                          })),
                        }
                      : { ok: false, error: searchRes.error };

                    return sessionPromise.then((s) => {
                      if (!isClosing) {
                        s.sendToolResponse({
                          functionResponses: [
                            {
                              id: callId,
                              name: callName,
                              response: responsePayload,
                            },
                          ],
                        });
                      }
                    });
                  })
                  .catch(() => {
                    if (isClosing) return;
                    void sessionPromise.then((s) => {
                      if (!isClosing) {
                        s.sendToolResponse({
                          functionResponses: [
                            {
                              id: callId,
                              name: callName,
                              response: { ok: false, error: 'No se pudo completar la búsqueda web.' },
                            },
                          ],
                        });
                      }
                    });
                  });
              } else if (callName === 'visit_website') {
                const url = typeof callArgs.url === 'string' ? callArgs.url.trim() : '';
                const question =
                  typeof callArgs.question === 'string' ? callArgs.question.trim() : undefined;
                sendWsJson(clientWs, {
                  type: 'tool_log',
                  name: callName,
                  summary: url ? `Entrando a ${extractDomain(url)}…` : 'Leyendo sitio web…',
                });

                void runLiveVisitWebsite(url, question)
                  .then((visitRes) => {
                    if (isClosing) return;
                    if (visitRes.ok) {
                      sendWsJson(clientWs, {
                        type: 'web_sources',
                        sources: [
                          {
                            uri: visitRes.url,
                            title: visitRes.title,
                            domain: extractDomain(visitRes.url),
                          },
                        ],
                      });
                    }
                    sendWsJson(clientWs, {
                      type: 'tool_log',
                      name: callName,
                      summary: visitRes.ok
                        ? `Sitio leído: ${visitRes.title}`
                        : visitRes.error,
                    });
                    const responsePayload = visitRes.ok
                      ? {
                          ok: true,
                          url: visitRes.url,
                          title: visitRes.title,
                          content: visitRes.content,
                        }
                      : { ok: false, error: visitRes.error };

                    return sessionPromise.then((s) => {
                      if (!isClosing) {
                        s.sendToolResponse({
                          functionResponses: [
                            {
                              id: callId,
                              name: callName,
                              response: responsePayload,
                            },
                          ],
                        });
                      }
                    });
                  })
                  .catch(() => {
                    if (isClosing) return;
                    void sessionPromise.then((s) => {
                      if (!isClosing) {
                        s.sendToolResponse({
                          functionResponses: [
                            {
                              id: callId,
                              name: callName,
                              response: { ok: false, error: 'No se pudo leer ese sitio web.' },
                            },
                          ],
                        });
                      }
                    });
                  });
              } else {
                // Delegate UI state tool execution to client workspace with 5s timeout guard
                const timeout = setTimeout(() => {
                  if (pendingClientTools.delete(callId) && !isClosing) {
                    void sessionPromise.then((s) => {
                      s.sendToolResponse({
                        functionResponses: [
                          {
                            id: callId,
                            name: callName,
                            response: { ok: false, error: 'Tiempo de espera agotado.' },
                          },
                        ],
                      });
                    });
                  }
                }, 5000);

                pendingClientTools.set(callId, { name: callName, timer: timeout });
                sendWsJson(clientWs, {
                  type: 'tool_call',
                  id: callId,
                  name: callName,
                  args: callArgs,
                });
              }
            }
          }
        },
        onerror: (errEvent) => {
          console.error('[/api/live] Live API error:', errEvent);
          sendWsJson(clientWs, {
            type: 'error',
            message: 'Se interrumpió la conexión de voz en vivo. Intenta reconectar.',
          });
        },
        onclose: (closeEvent) => {
          if (!isClosing) {
            const reason =
              closeEvent && typeof closeEvent.reason === 'string' && closeEvent.reason
                ? closeEvent.reason
                : undefined;
            sendWsJson(clientWs, {
              type: 'closed',
              reason,
            });
            cleanup();
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          }
        },
      },
    });

    sessionPromise
      .then((session) => {
        if (isClosing) {
          session.close();
          return;
        }
        liveSession = session;
      })
      .catch((err) => {
        console.error('[/api/live] Connect failed:', err);
        const formatted = formatApiError(err);
        sendWsJson(clientWs, { type: 'error', message: formatted.message });
        cleanup();
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.close();
        }
      });

    clientWs.on('message', (rawData) => {
      if (isClosing) return;
      let msg: {
        type?: string;
        data?: string;
        text?: string;
        id?: string;
        name?: string;
        response?: Record<string, unknown>;
      };
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string') {
        void sessionPromise.then((s) => {
          if (!isClosing) {
            s.sendRealtimeInput({
              audio: { data: msg.data!, mimeType: 'audio/pcm;rate=16000' },
            });
          }
        });
      } else if (msg.type === 'video' && typeof msg.data === 'string') {
        void sessionPromise.then((s) => {
          if (!isClosing) {
            s.sendRealtimeInput({
              video: { data: msg.data!, mimeType: 'image/jpeg' },
            });
          }
        });
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        const cleanText = msg.text.trim().slice(0, 2000);
        void sessionPromise.then((s) => {
          if (!isClosing) {
            s.sendRealtimeInput({ text: cleanText });
          }
        });
      } else if (msg.type === 'tool_result' && typeof msg.id === 'string') {
        const entry = pendingClientTools.get(msg.id);
        if (entry) {
          clearTimeout(entry.timer);
          pendingClientTools.delete(msg.id);
          void sessionPromise.then((s) => {
            if (!isClosing) {
              s.sendToolResponse({
                functionResponses: [
                  {
                    id: msg.id!,
                    name: msg.name || entry.name,
                    response: msg.response ?? { ok: true },
                  },
                ],
              });
            }
          });
        }
      }
    });

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
