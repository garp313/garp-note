import type { Notebook, NotebookGroup } from '../types';

export const GROUPS: { id: NotebookGroup; label: string }[] = [
  { id: 'estudo', label: 'Estudo' },
  { id: 'trabalho', label: 'Trabalho' },
];

// Cadernos do trabalho criados antes de existir a separação por grupo.
const LEGACY_WORK_IDS = new Set([
  'nb1', 'nb1781703591169', 'nb1781714683738', 'nb1782390978002',
  'nb1788265992210', 'nb1788443055584', 'nb1788447766873', 'nb1790773117614',
]);

export function groupOf(nb: Pick<Notebook, 'id' | 'group'>): NotebookGroup {
  return nb.group ?? (LEGACY_WORK_IDS.has(nb.id) ? 'trabalho' : 'estudo');
}

export const otherGroup = (g: NotebookGroup): NotebookGroup => (g === 'estudo' ? 'trabalho' : 'estudo');
export const groupLabel = (g: NotebookGroup) => GROUPS.find(x => x.id === g)!.label;

/** Mesmos cadernos, com os de Estudo antes dos de Trabalho (ordem interna mantida). */
export function orderByGroup(notebooks: Notebook[]): Notebook[] {
  return GROUPS.flatMap(g => notebooks.filter(nb => groupOf(nb) === g.id));
}

/** true no primeiro caderno de cada grupo de uma lista já ordenada por orderByGroup. */
export const startsGroup = (list: Notebook[], i: number) => i === 0 || groupOf(list[i - 1]) !== groupOf(list[i]);
