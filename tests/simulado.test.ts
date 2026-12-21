import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pagesToText, buildClozeQuestions, normalizeAnswer, simuladoToHtml, type SourcePage } from '../src/lib/simulado';

const pages: SourcePage[] = [
  { id: 'p1', title: 'Derivadas', content: '<p>A <b>derivada</b> representa a taxa de variação instantânea.</p><p>Texto sem marcação.</p>' },
  { id: 'p2', title: 'Integrais', content: '<div>A <span style="background-color: rgb(255, 235, 59);">integral definida</span> calcula a área sob a curva.</div>' },
];

test('normalizeAnswer ignora acentos, maiúsculas e espaços', () => {
  assert.equal(normalizeAnswer('  Variação  Instantânea '), normalizeAnswer('variacao instantanea'));
});

test('pagesToText marca a origem de cada página e tira o HTML', () => {
  const t = pagesToText(pages);
  assert.match(t, /\[\[pagina:p1\]\] Derivadas/);
  assert.ok(!t.includes('<b>'));
  assert.match(t, /taxa de variação/);
});

test('lacunas saem de negrito e marca-texto', () => {
  const qs = buildClozeQuestions(pages, [], 10);
  assert.equal(qs.length, 2);
  const d = qs.find(q => q.sourcePageId === 'p1')!;
  assert.equal(d.type, 'lacuna');
  assert.equal(d.answer, 'derivada');
  assert.match(d.prompt, /A _{3,} representa a taxa de variação instantânea\./);
  assert.ok(qs.some(q => q.answer === 'integral definida'));
});

test('palavras-chave filtram as lacunas', () => {
  const qs = buildClozeQuestions(pages, ['área'], 10);
  assert.equal(qs.length, 1);
  assert.equal(qs[0].answer, 'integral definida');
});

test('respeita a quantidade pedida', () => {
  assert.equal(buildClozeQuestions(pages, [], 1).length, 1);
});

test('simuladoToHtml escapa o texto e mostra a nota', () => {
  const html = simuladoToHtml(
    [{ type: 'curta', prompt: 'O que é <script>?', answer: 'x', explanation: 'y', sourcePageId: 'p1' }],
    [{ correct: true, given: 'x' }],
    'Teste',
  );
  assert.ok(!html.includes('<script>'));
  assert.match(html, /1 de 1/);
});
