import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeLocalData } from '../src/lib/importLocal';
import type { AppData } from '../src/types';

const nb = (id: string, name: string, pageId = 'p1', content = 'x') => ({
  id, name, color: '#000',
  sections: [{ id: 's-' + id, name: 'S', color: '#000', pages: [{ id: pageId, title: 'T', content, date: '01/01/2026' }] }],
});
const data = (...nbs: ReturnType<typeof nb>[]): AppData => ({ notebooks: nbs, activeNb: nbs[0]?.id ?? null, activeSec: null, activePage: null });

test('dados idênticos não adicionam nada', () => {
  const a = data(nb('nb1', 'Trabalho'));
  const r = mergeLocalData(a, JSON.parse(JSON.stringify(a)));
  assert.equal(r.added, 0);
  assert.equal(r.merged.notebooks.length, 1);
});

test('caderno novo é adicionado', () => {
  const r = mergeLocalData(data(nb('nb1', 'Trabalho')), data(nb('nb9', 'Cálculo')));
  assert.equal(r.added, 1);
  assert.deepEqual(r.merged.notebooks.map(n => n.name), ['Trabalho', 'Cálculo']);
});

test('mesmo id com conteúdo diferente vira cópia com ids novos', () => {
  const r = mergeLocalData(data(nb('nb1', 'Trabalho', 'p1', 'a')), data(nb('nb1', 'Faculdade', 'p1', 'b')));
  assert.equal(r.added, 1);
  assert.equal(r.merged.notebooks.length, 2);
  const copy = r.merged.notebooks[1];
  assert.notEqual(copy.id, 'nb1');
  assert.notEqual(copy.sections[0].pages[0].id, 'p1');
  assert.equal(copy.sections[0].pages[0].content, 'b');
  const ids = r.merged.notebooks.flatMap(n => [n.id, ...n.sections.flatMap(s => [s.id, ...s.pages.map(p => p.id)])]);
  assert.equal(new Set(ids).size, ids.length);
});

test('conta vazia recebe tudo e ativa o primeiro caderno', () => {
  const r = mergeLocalData(data(), data(nb('nb1', 'Faculdade')));
  assert.equal(r.added, 1);
  assert.equal(r.merged.activeNb, 'nb1');
});

test('não altera o objeto original da conta', () => {
  const a = data(nb('nb1', 'Trabalho'));
  const snap = JSON.stringify(a);
  mergeLocalData(a, data(nb('nb2', 'X')));
  assert.equal(JSON.stringify(a), snap);
});

// ---- caderno que já está na conta (ids com timestamp), editado depois ----
const TS = 'nb1781703591169';
const full = (pages: { id: string; title?: string; content: string; date: string }[], extra = {}): AppData => ({
  notebooks: [{ id: TS, name: 'Auditorias', color: '#000', ...extra, sections: [{ id: 's1', name: 'S', color: '#000', pages: pages.map(p => ({ title: 'T', ...p })) }] }],
  activeNb: TS, activeSec: null, activePage: null,
});

test('caderno editado na conta depois não volta como cópia', () => {
  const r = mergeLocalData(
    full([{ id: 'p1', content: 'novo', date: '21/12/2026' }, { id: 'p2', content: 'extra', date: '21/12/2026' }], { group: 'trabalho' }),
    full([{ id: 'p1', content: 'velho', date: '17/12/2026' }]));
  assert.equal(r.added, 0);
  assert.equal(r.merged.notebooks.length, 1);
});
test('ordem das chaves não importa na comparação', () => {
  const a = full([{ id: 'p1', content: 'x', date: '17/12/2026' }]);
  const b = JSON.parse(JSON.stringify(a)); const p = b.notebooks[0].sections[0].pages[0];
  b.notebooks[0].sections[0].pages[0] = { date: p.date, content: p.content, title: p.title, id: p.id };
  assert.equal(mergeLocalData(a, b).added, 0);
});
test('página que só existe no navegador entra no mesmo caderno', () => {
  const r = mergeLocalData(full([{ id: 'p1', content: 'x', date: '17/12/2026' }]),
    full([{ id: 'p1', content: 'x', date: '17/12/2026' }, { id: 'p9', content: 'só aqui', date: '18/12/2026' }]));
  assert.equal(r.added, 1);
  assert.deepEqual(r.names, ['Auditorias']);
  assert.equal(r.merged.notebooks.length, 1);
  assert.deepEqual(r.merged.notebooks[0].sections[0].pages.map(x => x.content), ['x', 'só aqui']);
});
test('página editada no navegador no mesmo dia ou depois vira cópia, sem sobrescrever', () => {
  const acc = full([{ id: 'p1', content: 'conta', date: '17/12/2026' }]);
  const loc = full([{ id: 'p1', content: 'navegador', date: '19/12/2026' }]);
  const r = mergeLocalData(acc, loc);
  const pages = r.merged.notebooks[0].sections[0].pages;
  assert.deepEqual(pages.map(x => x.content), ['conta', 'navegador']);
  assert.notEqual(pages[1].id, 'p1');
  assert.match(pages[1].title, /deste navegador/);
  assert.equal(mergeLocalData(r.merged, loc).added, 0, 'trazer de novo não duplica');
});
test('cópia de caderno já trazida não é oferecida outra vez', () => {
  const loc = data(nb('nb1', 'Faculdade', 'p1', 'b'));
  const r = mergeLocalData(data(nb('nb1', 'Trabalho', 'p1', 'a')), loc);
  assert.equal(mergeLocalData(r.merged, loc).added, 0);
});
