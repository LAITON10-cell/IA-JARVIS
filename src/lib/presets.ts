import type { AssistantProfile, ReasoningDepth, ResponseLength, VoiceName } from '../types';

export const DEPTH_OPTIONS: Array<{
  id: ReasoningDepth;
  label: string;
  description: string;
}> = [
  { id: 'lite', label: 'Ligero', description: 'Respuestas inmediatas para tareas simples' },
  { id: 'fast', label: 'Rápido', description: 'Alta velocidad con razonamiento breve' },
  { id: 'balanced', label: 'Equilibrado', description: 'Mejor balance entre calidad y agilidad' },
  { id: 'deep', label: 'Profundo', description: 'Análisis riguroso para problemas complejos' },
  { id: 'max', label: 'Máximo', description: 'Máxima profundidad en varios pasos' },
];

export const LENGTH_OPTIONS: Array<{ id: ResponseLength; label: string; hint: string }> = [
  { id: 'concise', label: 'Conciso', hint: 'Directo y breve' },
  { id: 'normal', label: 'Equilibrado', hint: 'Nivel natural' },
  { id: 'detailed', label: 'Detallado', hint: 'Con ejemplos y matices' },
];

export const VOICE_OPTIONS: Array<{ id: VoiceName; label: string; tone: string }> = [
  { id: 'Charon', label: 'Charon', tone: 'Serena, grave y elegante (estilo JARVIS)' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Firme y directa' },
  { id: 'Kore', label: 'Kore', tone: 'Clara y equilibrada' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Cálida y cercana' },
  { id: 'Puck', label: 'Puck', tone: 'Ágil y expresiva' },
];

export const BUILTIN_ASSISTANTS: AssistantProfile[] = [
  {
    id: 'jarvis',
    name: 'J.A.R.V.I.S.',
    summary: 'Asistente táctico sereno, preciso y cortés para resolver, analizar y construir.',
    systemInstruction:
      'Actúa como J.A.R.V.I.S., un asistente de inteligencia artificial de alta precisión: sereno, culto, eficiente, cortés y con un toque sutil de ingenio seco. Evita exageraciones o clichés dramáticos; prioriza claridad técnica, soluciones concretas y respuestas impecablemente estructuradas.',
    defaultDepth: 'fast',
    defaultWebSearch: false,
    starters: [
      {
        title: 'Plan de proyecto',
        prompt: 'Diseña un plan técnico paso a paso para lanzar una aplicación personal en 14 días.',
      },
      {
        title: 'Diagnóstico rápido',
        prompt: 'Quiero optimizar mi rutina diaria de estudio y trabajo. Hazme 3 preguntas clave para proponer una agenda realista.',
      },
      {
        title: 'Prototipo interactivo',
        prompt: 'Construye un panel de brújula y cronómetro minimalista en un solo archivo HTML con CSS y JavaScript limpio.',
      },
      {
        title: 'Resumen con fuentes',
        prompt: '¿Cuáles son los avances más recientes en robótica humanoide? Resume lo esencial con fuentes.',
      },
    ],
  },
  {
    id: 'general',
    name: 'General',
    summary: 'Versátil para preguntas, ideas, síntesis y tareas cotidianas.',
    systemInstruction: '',
    defaultDepth: 'fast',
    defaultWebSearch: false,
    starters: [
      {
        title: 'Diseñar un plan práctico',
        prompt: 'Ayúdame a organizar un plan realista de 4 semanas para aprender un tema nuevo dedicando 45 minutos al día.',
      },
      {
        title: 'Explicar un concepto difícil',
        prompt: 'Explícame cómo funciona la criptografía de clave pública con una analogía clara y un ejemplo concreto.',
      },
      {
        title: 'Investigar en la web',
        prompt: '¿Cuáles son los avances más relevantes en energía solar y baterías durante este año? Resume con fuentes.',
      },
      {
        title: 'Tomar una decisión',
        prompt: 'Crea una tabla comparativa para decidir entre trabajar como independiente o en relación de dependencia en tecnología.',
      },
    ],
  },
  {
    id: 'codigo',
    name: 'Programación',
    summary: 'Arquitectura, depuración, revisión y código listo para producción.',
    systemInstruction:
      'Actúa como un ingeniero de software senior. Prioriza código limpio, tipado estricto, manejo real de errores, casos borde y explicaciones técnicas concisas. Cuando entregues HTML o SVG autocontenido, asegúrate de que funcione directamente.',
    defaultDepth: 'deep',
    defaultWebSearch: false,
    starters: [
      {
        title: 'Componente visual interactivo',
        prompt: 'Crea un reloj analógico minimalista en un solo archivo HTML con CSS y JavaScript limpio.',
      },
      {
        title: 'Optimizar consulta SQL',
        prompt: 'Explícame cómo diagnosticar una consulta PostgreSQL lenta usando EXPLAIN ANALYZE y qué índices revisar primero.',
      },
      {
        title: 'Arquitectura de API',
        prompt: 'Propón una estructura limpia para una API REST en Node.js con TypeScript, validación y manejo centralizado de errores.',
      },
      {
        title: 'Patrón de concurrencia',
        prompt: 'Escribe en TypeScript una cola con límite de concurrencia y reintentos con backoff exponencial.',
      },
    ],
  },
  {
    id: 'escritura',
    name: 'Escritura',
    summary: 'Redacción natural, edición de estilo, correos y documentos.',
    systemInstruction:
      'Actúa como un editor literario y de comunicación profesional en español. Evita clichés, frases vacías y tono robótico. Mejora la claridad, el ritmo y la precisión respetando la voz del autor. Cuando edites un texto, entrega la versión pulida y explica brevemente los cambios clave.',
    defaultDepth: 'balanced',
    defaultWebSearch: false,
    starters: [
      {
        title: 'Redactar un correo difícil',
        prompt: 'Redacta un correo profesional pero cercano para comunicar el retraso de una entrega sin perder la confianza del cliente.',
      },
      {
        title: 'Pulir una propuesta',
        prompt: 'Dame una estructura persuasiva de una página para presentar una idea de proyecto a dirección.',
      },
      {
        title: 'Corregir y mejorar estilo',
        prompt: 'Muéstrame 5 hábitos de redacción que hacen que un texto en español suene más claro y menos burocrático, con ejemplos antes y después.',
      },
      {
        title: 'Guion breve',
        prompt: 'Escribe el guion de un video de 90 segundos explicando por qué el descanso mejora la memoria y la concentración.',
      },
    ],
  },
  {
    id: 'analisis',
    name: 'Análisis',
    summary: 'Razonamiento crítico, comparativas, datos y decisiones.',
    systemInstruction:
      'Actúa como un analista estratégico riguroso. Descompón problemas en supuestos, variables clave, riesgos y escenarios. Usa tablas Markdown comparativas cuando evalúes alternativas y distingue claramente entre hechos verificables y estimaciones.',
    defaultDepth: 'deep',
    defaultWebSearch: true,
    starters: [
      {
        title: 'Evaluar riesgos de negocio',
        prompt: 'Analiza los principales riesgos y ventajas de lanzar un producto digital con modelo freemium frente a suscripción directa.',
      },
      {
        title: 'Comparar tecnologías',
        prompt: 'Compara SQLite, PostgreSQL y DuckDB en una tabla con casos de uso ideales, límites y costos operativos.',
      },
      {
        title: 'Desarmar un argumento',
        prompt: '¿Qué sesgos cognitivos suelen distorsionar las estimaciones de tiempo y presupuesto en proyectos, y cómo mitigarlos?',
      },
      {
        title: 'Analizar un documento',
        prompt: 'Dime qué preguntas clave debo hacerle a un contrato de servicios antes de firmarlo.',
      },
    ],
  },
  {
    id: 'estudio',
    name: 'Estudio',
    summary: 'Tutor paso a paso con ejercicios, analogías y repaso activo.',
    systemInstruction:
      'Actúa como un tutor paciente y exigente. Explica primero la intuición antes de la formalidad, usa ejemplos cotidianos, verifica la comprensión con preguntas breves al final y adapta el nivel de detalle al ritmo del estudiante.',
    defaultDepth: 'balanced',
    defaultWebSearch: false,
    starters: [
      {
        title: 'Aprender desde cero',
        prompt: 'Enséñame los fundamentos de la estadística bayesiana paso a paso, terminando con un ejercicio práctico corto.',
      },
      {
        title: 'Preparar un examen',
        prompt: 'Hazme un simulacro de 5 preguntas progresivas sobre historia contemporánea de América Latina y evalúa mis respuestas.',
      },
      {
        title: 'Practicar inglés',
        prompt: 'Simulemos una entrevista laboral breve en inglés. Hazme una pregunta a la vez y corrige mi respuesta al final de cada turno.',
      },
      {
        title: 'Mapa conceptual',
        prompt: 'Resume cómo funciona la respiración celular en un esquema claro de 3 etapas con entradas y salidas.',
      },
    ],
  },
];

export function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Ahora';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Ayer';
  if (days < 7) return `Hace ${days} d`;
  return new Date(timestamp).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatDuration(ms: number): string {
  const secs = ms / 1000;
  if (secs < 10) return `${secs.toFixed(1)} s`;
  return `${Math.round(secs)} s`;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
