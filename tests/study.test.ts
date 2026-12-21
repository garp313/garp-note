import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractDoubts, weakTopics, recentPages, studyDays, parseBrDate } from '../src/lib/study';
import type { AppData } from '../src/types';

const data: AppData = {
  activeNb: 'n1', activeSec: 's1', activePage: 'p1',
  notebooks: [{ id: 'n1', name: 'Cálculo', color: '#f00', sections: [{ id: 's1', name: 'Integrais', color: '#f00', pages: [
    { id: 'p1', title: 'Partes', date: '20/12/2026', content: '<p><span style="x">❓ Dúvida: </span>&nbsp;Quando usar LIATE?</p><p>outro</p>' },
    { id: 'p2', title: 'Séries', date: '18/12/2026', content: '<div><span>❓ Dúvida: </span>Convergência absoluta</div><div><span>❓ Dúvida: </span>&nbsp;</div>' },
    { id: 'p3', title: 'Antiga', date: '01/01/2026', content: 'nada' },
  ] }] }],
  quizHistory: [
    { at: '2026-12-20T10:00:00Z', pageId: 'p2', correct: false },
    { at: '2026-12-20T10:01:00Z', pageId: 'p2', correct: false },
    { at: '2026-12-20T10:02:00Z', pageId: 'p2', correct: true },
    { at: '2026-12-20T10:03:00Z', pageId: 'p1', correct: true },
    { at: '2026-12-20T10:04:00Z', pageId: 'p1', correct: true },
    { at: '2026-12-20T10:05:00Z', pageId: 'p1', correct: false },
    { at: '2026-12-20T10:06:00Z', pageId: 'p3', correct: false },
  ],
};

test('extractDoubts pega o texto depois de "❓ Dúvida:" e ignora vazias', () => {
  const d = extractDoubts(data);
  assert.deepEqual(d.map(x => x.text), ['Quando usar LIATE?', 'Convergência absoluta']);
  assert.equal(d[0].pageId, 'p1');
  assert.equal(d[0].notebookName, 'Cálculo');
});

test('weakTopics ordena por taxa de erro e exige 2 tentativas', () => {
  const w = weakTopics(data);
  assert.deepEqual(w.map(x => x.pageId), ['p2', 'p1']);
  assert.equal(w[0].wrong, 2);
  assert.equal(w[0].total, 3);
  assert.ok(Math.abs(w[0].errorRate - 2 / 3) < 1e-9);
});

test('parseBrDate entende dd/mm/aaaa', () => {
  assert.equal(parseBrDate('20/12/2026')?.toISOString().slice(0, 10), '2026-12-20');
  assert.equal(parseBrDate('xx'), null);
});

test('recentPages traz as mais recentes primeiro', () => {
  assert.deepEqual(recentPages(data, 2).map(p => p.pageId), ['p1', 'p2']);
});

test('studyDays conta dias com edição ou simulado', () => {
  const days = studyDays(data);
  assert.equal(days.get('2026-12-20'), 8);
  assert.equal(days.get('2026-12-18'), 1);
});
