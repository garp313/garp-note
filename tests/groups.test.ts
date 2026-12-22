import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupOf, orderByGroup, startsGroup } from '../src/lib/groups';
import type { Notebook } from '../src/types';

const nb = (id: string, group?: 'estudo' | 'trabalho'): Notebook => ({ id, name: id, color: '#000', sections: [], ...(group ? { group } : {}) });

test('cadernos antigos do trabalho caem em Trabalho e os demais em Estudo', () => {
  assert.equal(groupOf(nb('nb1')), 'trabalho');
  assert.equal(groupOf(nb('nb1790773117614')), 'trabalho');
  assert.equal(groupOf(nb('nb1781209950533')), 'estudo');
});
test('o grupo escolhido vence o padrão', () => {
  assert.equal(groupOf(nb('nb1', 'estudo')), 'estudo');
  assert.equal(groupOf(nb('nbx', 'trabalho')), 'trabalho');
});
test('orderByGroup põe Estudo primeiro, mantém a ordem e não perde nenhum', () => {
  const l = orderByGroup([nb('nb1'), nb('a'), nb('w', 'trabalho'), nb('b')]);
  assert.deepEqual(l.map(n => n.id), ['a', 'b', 'nb1', 'w']);
  assert.deepEqual(l.map((_, i) => startsGroup(l, i)), [true, false, true, false]);
});
