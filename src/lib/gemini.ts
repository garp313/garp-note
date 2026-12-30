export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

// Abaixo do maxDuration da rota, para o app avisar em vez de o Vercel derrubar a função.
export const GEMINI_TIMEOUT_MS = 110_000;

/** Os modelos 3.x "pensam" em nível médio por padrão, o que é lento demais para um simulado. */
export function buildGenerationConfig(model: string, responseSchema: object) {
  const thinks = !/^gemini-[12]\b/.test(model);
  return {
    responseMimeType: 'application/json',
    responseSchema,
    ...(thinks ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
  };
}

// Todos têm nível gratuito. O 3.8 Flash vive cheio nesse nível, por isso os reservas.
const FALLBACK_MODELS = [DEFAULT_GEMINI_MODEL, 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];

/** O modelo configurado primeiro, depois os reservas, sem repetir. */
export function modelChain(preferred: string): string[] {
  return [preferred, ...FALLBACK_MODELS.filter(m => m !== preferred)];
}

/** Divide o tempo que resta entre os modelos que ainda faltam tentar. */
export function attemptTimeout(remainingMs: number, modelsLeft: number): number {
  return Math.max(1_000, Math.floor(remainingMs / Math.max(1, modelsLeft)));
}

export const isTimeout = (e: unknown) => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
