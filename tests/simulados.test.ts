import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulado, finishSimulado, listSimulados, removeSimulado, resumePoint, upsertSimulado } from '../src/lib/simulados';
import { mergeLocalData } from '../src/lib/importLocal';
import type { AppData } from '../src/types';
import type { Question } from '../src/lib/simulado';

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
