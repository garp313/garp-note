import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST, maxDuration } from '../src/app/api/simulado/route';
import { attemptTimeout, buildGenerationConfig, GEMINI_TIMEOUT_MS, modelChain } from '../src/lib/gemini';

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

const questao = { type: 'curta', prompt: 'O que é derivada?', answer: 'Taxa de variação.', explanation: 'x', sourcePageId: 'p1' };
const ok = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: [questao] }) }] } }] });
const erro = (status: number, nome: string) => Response.json({ error: { status: nome } }, { status });
/** Responde a cada chamada com o próximo item e guarda os modelos pedidos. */
function fila(...respostas: Array<() => Response>) {
  const modelos: string[] = [];
  console.error = () => {};
  globalThis.fetch = (async (url: unknown) => {
    modelos.push(String(url).match(/models\/([^:]+):/)![1]);
    return respostas[Math.min(modelos.length, respostas.length) - 1]();
  }) as typeof fetch;
  return modelos;
}
const timeout = (): Response => { throw new DOMException('timeout', 'TimeoutError'); };

test('ordem dos modelos começa pelo configurado e não repete', () => {
  assert.deepEqual(modelChain('gemini-3.8-flash'), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
  assert.deepEqual(modelChain('gemini-3.6-flash'), ['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']);
});

test('o tempo é dividido entre os modelos que faltam', () => {
  assert.equal(attemptTimeout(90_000, 3), 30_000);
  assert.equal(attemptTimeout(80_000, 1), 80_000);
  assert.ok(attemptTimeout(-5, 1) >= 1);
});

test('modelo cheio, sem cota, lento ou com resposta inválida passa para o próximo', async () => {
  const invalida = () => Response.json({ candidates: [] });
  for (const falha of [() => erro(503, 'UNAVAILABLE'), () => erro(429, 'RESOURCE_EXHAUSTED'), () => erro(404, 'NOT_FOUND'), timeout, invalida]) {
    const modelos = fila(falha, ok);
    const res = await POST(pedido());
    assert.equal(res.status, 200);
    assert.deepEqual(modelos, ['gemini-3.8-flash', 'gemini-3.6-flash']);
  }
});

test('dois modelos cheios: usa o terceiro', async () => {
  const modelos = fila(() => erro(503, 'UNAVAILABLE'), timeout, ok);
  assert.equal((await POST(pedido())).status, 200);
  assert.equal(modelos.length, 3);
});

test('todos cheios: avisa depois de tentar os três', async () => {
  const modelos = fila(() => erro(503, 'UNAVAILABLE'));
  const res = await POST(pedido());
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /sobrecarregado/);
  assert.equal(modelos.length, 3);
});

test('chave recusada não insiste nos outros modelos', async () => {
  const modelos = fila(() => erro(403, 'PERMISSION_DENIED'));
  const res = await POST(pedido());
  assert.match((await res.json()).error, /403/);
  assert.equal(modelos.length, 1);
});
