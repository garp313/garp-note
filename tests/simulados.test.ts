import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulado, finishSimulado, listSimulados, removeSimulado, resumePoint, upsertSimulado } from '../src/lib/simulados';
import { mergeLocalData } from '../src/lib/importLocal';
import type { AppData } from '../src/types';
import { parseSimuladoHtml, simuladoToHtml, type Question } from '../src/lib/simulado';

const sec = (id: string, pages: string[]) => ({ id, name: id, color: '#000', pages: pages.map(p => ({ id: p, title: 'T' + p, date: '20/12/2026', content: '' })) });
const base: AppData = {
  activeNb: null, activeSec: null, activePage: null,
  notebooks: [
    { id: 'n1', name: 'Banco de Dados', color: '#000', sections: [sec('s1', ['p1']), sec('s2', ['p2'])] },
    { id: 'n2', name: 'Cálculo', color: '#000', sections: [sec('s3', ['p3'])] },
  ],
};
const qs: Question[] = [
  { type: 'multipla', prompt: 'A?', options: ['x', 'y'], correctIndex: 1, answer: 'y', explanation: '', sourcePageId: 'p1' },
  { type: 'curta', prompt: 'B?', answer: 'b', explanation: '', sourcePageId: 'p2' },
];
const certo = { correct: true, given: 'y' }, errado = { correct: false, given: 'z' };
const novo = (at = '2026-12-30T10:00:00.000Z') => createSimulado(base, { mode: 'ia', keywords: ' joins ', secIds: ['s1', 's2', 's3'], questions: qs }, at);

test('simulado novo guarda origem, palavras-chave e questões, ainda sem nota', () => {
  const s = novo();
  assert.equal(s.title, 'Banco de Dados, Cálculo');
  assert.equal(s.keywords, 'joins');
  assert.equal(s.questions.length, 2);
  assert.deepEqual([s.progress, s.answers, s.results], [null, null, []]);
  assert.notEqual(novo().id, novo().id);
});

test('upsert inclui, depois atualiza sem duplicar nem alterar o estado anterior', () => {
  const s = novo();
  const d1 = upsertSimulado(base, s);
  const d2 = upsertSimulado(d1, { ...s, progress: [certo] });
  assert.equal(base.simulados, undefined);
  assert.equal(d2.simulados!.length, 1);
  assert.deepEqual(d2.simulados![0].progress, [certo]);
  assert.equal(d2.notebooks, base.notebooks);
  assert.equal(removeSimulado(d2, s.id).simulados!.length, 0);
});

test('concluir registra a nota; refazer soma tentativas', () => {
  const um = finishSimulado({ ...novo(), progress: [certo] }, [certo, errado], '2026-12-30T10:05:00.000Z');
  assert.equal(um.progress, null);
  assert.deepEqual(um.results, [{ at: '2026-12-30T10:05:00.000Z', score: 1, total: 2 }]);
  const dois = finishSimulado(um, [certo, certo], '2026-12-30T11:00:00.000Z');
  assert.deepEqual(dois.results.map(r => r.score), [1, 2]);
  assert.deepEqual(dois.answers, [certo, certo]);
});

test('retoma na primeira questão sem resposta; se todas foram respondidas, na última já corrigida', () => {
  assert.deepEqual(resumePoint({ ...novo(), progress: null }), { idx: 0, revealed: false });
  assert.deepEqual(resumePoint({ ...novo(), progress: [certo] }), { idx: 1, revealed: false });
  assert.deepEqual(resumePoint({ ...novo(), progress: [certo, errado] }), { idx: 1, revealed: true });
});

test('lista do mais novo para o mais antigo, com situação e melhor nota', () => {
  const a = novo('2026-12-28T10:00:00.000Z');
  const b = finishSimulado(finishSimulado(novo('2026-12-29T10:00:00.000Z'), [certo, certo], '2026-12-29T10:05:00.000Z'), [errado, errado], '2026-12-29T11:00:00.000Z');
  const c = { ...novo('2026-12-30T10:00:00.000Z'), progress: [certo] };
  const l = listSimulados({ ...base, simulados: [b, a, c] });
  assert.deepEqual(l.map(x => x.status), ['andamento', 'feito', 'novo']);
  assert.deepEqual(l[1].last, { score: 0, total: 2 });
  assert.deepEqual(l[1].best, { score: 2, total: 2 });
  assert.equal(l[0].answered, 1);
});

test('simulados de antes desta versão aparecem só com a nota, sem repetir os guardados', () => {
  const at = '2026-12-29T10:05:00.000Z';
  const s = finishSimulado(novo('2026-12-29T10:00:00.000Z'), [certo, errado], at);
  const l = listSimulados({ ...base, simulados: [s], quizHistory: [
    { at, pageId: 'p1', correct: true }, { at, pageId: 'p2', correct: false },
    { at: '2026-12-22T09:00:00.000Z', pageId: 'p3', correct: true }, { at: '2026-12-22T09:00:00.000Z', pageId: 'apagada', correct: false },
  ] });
  assert.equal(l.length, 2);
  assert.equal(l[1].status, 'antigo');
  assert.equal(l[1].title, 'Cálculo');
  assert.deepEqual(l[1].last, { score: 1, total: 2 });
});

test('excluir um simulado guardado não o traz de volta como antigo', () => {
  const at = '2026-12-29T10:05:00.000Z';
  const s = finishSimulado(novo('2026-12-29T10:00:00.000Z'), [certo, errado], at);
  const d = removeSimulado({ ...base, simulados: [s], quizHistory: [{ at, pageId: 'p1', correct: true, simId: s.id }] }, s.id);
  assert.equal(listSimulados(d).length, 0);
  assert.equal(d.quizHistory!.length, 1);
});

test('trazer anotações do navegador mantém os simulados', () => {
  const d = upsertSimulado(base, novo());
  assert.equal(mergeLocalData(d, base).merged.simulados!.length, 1);
});

// ── Antigos salvos como página ──
const atAntigo = '2026-12-30T14:34:04.914Z';
const misto: Question[] = [
  { type: 'multipla', prompt: 'Qual é "certo" & <ok>?', options: ['x < y', 'a & b', 'c', 'd'], correctIndex: 1, answer: 'a & b', explanation: 'Porque "sim" & pronto.', sourcePageId: '' },
  { type: 'curta', prompt: 'Por quê?', answer: 'Porque sim.', explanation: '', sourcePageId: '' },
  { type: 'lacuna', prompt: 'A _____ é a taxa.', answer: 'derivada', explanation: 'Trecho', sourcePageId: '' },
];
const respostas = [certo, errado, { correct: true, given: '' }].map((r, i) => (i === 0 ? { ...r, given: 'a & b' } : r));
const comPagina = (html: string, marks = [true, false, true]): AppData => {
  const d: AppData = JSON.parse(JSON.stringify(base));
  d.notebooks[0].sections.push({ id: 'sSim', name: 'Simulados', color: '#000', pages: [{ id: 'pSim', title: 'renomeada', date: '30/12/2026', content: html }] });
  d.quizHistory = marks.map((correct, i) => ({ at: atAntigo, pageId: ['p1', 'p2', 'p1'][i], correct }));
  return d;
};
const titulo = `Simulado ${new Date(atAntigo).toLocaleDateString('pt-BR')} — 2/3`;
const html = simuladoToHtml(misto, respostas, titulo);

test('página de simulado volta a ser questões', () => {
  const r = parseSimuladoHtml(html)!;
  assert.deepEqual(r.questions, misto);
  assert.deepEqual(r.answers, respostas);
  assert.equal(parseSimuladoHtml('<h2>Outra coisa</h2><p>texto</p>'), null);
});

test('simulado antigo salvo como página pode ser refeito e revisto', () => {
  const [i] = listSimulados(comPagina(html));
  assert.equal(i.status, 'feito');
  assert.deepEqual(i.last, { score: 2, total: 3 });
  assert.deepEqual(i.sim!.questions.map(q => q.sourcePageId), ['p1', 'p2', 'p1']);
  assert.deepEqual(i.sim!.answers, respostas);
  assert.deepEqual(i.sim!.secIds, ['s1', 's2']);
});

test('refazer o antigo guarda como tentativa nova do mesmo simulado, sem duplicar', () => {
  const d = comPagina(html);
  const refeito = finishSimulado(listSimulados(d)[0].sim!, [certo, certo, certo], '2026-12-31T10:00:00.000Z');
  const l = listSimulados(upsertSimulado(d, refeito));
  assert.equal(l.length, 1);
  assert.equal(l[0].attempts, 2);
  assert.deepEqual(l[0].best, { score: 3, total: 3 });
});

test('página que não corresponde às respostas não é usada', () => {
  const [i] = listSimulados(comPagina(html, [false, true, true]));
  assert.equal(i.status, 'antigo');
  assert.equal(i.sim, null);
});

test('excluir um antigo tira da lista e mantém os acertos nas estatísticas', () => {
  const d = comPagina(html);
  const depois = removeSimulado(d, listSimulados(d)[0].id);
  assert.equal(listSimulados(depois).length, 0);
  assert.equal(depois.quizHistory!.length, 3);
  const refeito = finishSimulado(listSimulados(d)[0].sim!, [certo, certo, certo], '2026-12-31T10:00:00.000Z');
  assert.equal(listSimulados(removeSimulado(upsertSimulado(d, refeito), refeito.id)).length, 0);
});
