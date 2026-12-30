import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST, maxDuration } from '../src/app/api/simulado/route';
import { buildGenerationConfig, GEMINI_TIMEOUT_MS } from '../src/lib/gemini';

const realFetch = globalThis.fetch;
const realError = console.error;
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

process.env.GEMINI_API_KEY = 'chave-de-teste';
process.env.GEMINI_MODEL = 'gemini-3.8-flash';

const pedido = () => new NextRequest('http://localhost/api/simulado', {
  method: 'POST',
  body: JSON.stringify({ content: '[[pagina:p1]] Derivadas\nTaxa de variação.', keywords: [], count: 1, types: ['curta'] }),
});

test('modelos 3.x usam raciocínio baixo; 2.5 não recebe o campo', () => {
  assert.deepEqual(buildGenerationConfig('gemini-3.8-flash', {}).thinkingConfig, { thinkingLevel: 'low' });
  assert.equal(buildGenerationConfig('gemini-2.5-flash', {}).thinkingConfig, undefined);
});

test('o app desiste antes de o Vercel derrubar a função', () => {
  assert.ok(GEMINI_TIMEOUT_MS + 5_000 <= maxDuration * 1000);
});

test('pedido ao Gemini leva o raciocínio baixo e um prazo, e devolve as questões', async () => {
  let sent: any; let signal: unknown;
  globalThis.fetch = (async (_u: unknown, init: any) => {
    sent = JSON.parse(init.body); signal = init.signal;
    const q = { type: 'curta', prompt: 'O que é derivada?', answer: 'Taxa de variação.', explanation: 'x', sourcePageId: 'p1' };
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: [q] }) }] } }] });
  }) as typeof fetch;
  const res = await POST(pedido());
  assert.equal(res.status, 200);
  assert.equal((await res.json()).questions.length, 1);
  assert.equal(sent.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.ok(signal instanceof AbortSignal);
});

test('demora do Gemini vira aviso claro', async () => {
  console.error = () => {};
  globalThis.fetch = (async () => { throw new DOMException('timeout', 'TimeoutError'); }) as typeof fetch;
  const res = await POST(pedido());
  assert.equal(res.status, 504);
  assert.match((await res.json()).error, /demorou/);
});

test('demora no meio da resposta também vira aviso claro', async () => {
  console.error = () => {};
  globalThis.fetch = (async () => ({ ok: true, status: 200, json: async () => { throw new DOMException('timeout', 'TimeoutError'); } })) as unknown as typeof fetch;
  const res = await POST(pedido());
  assert.equal(res.status, 504);
});

test('erro do Gemini registra o motivo no log, sem anotações nem chave', async () => {
  const logs: string[] = [];
  console.error = (...a: unknown[]) => { logs.push(a.join(' ')); };
  globalThis.fetch = (async () => Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 })) as typeof fetch;
  const res = await POST(pedido());
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /sobrecarregado/);
  const log = logs.join('\n');
  assert.match(log, /503 UNAVAILABLE/);
  assert.ok(!log.includes('Derivadas') && !log.includes('chave-de-teste'));
});
