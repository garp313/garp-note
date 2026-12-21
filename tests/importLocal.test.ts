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
