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
