import type { AppData, Notebook, Page } from '../types';
import { parseBrDate } from './study';

let seq = 0;
const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function withFreshIds(nb: Notebook): Notebook {
  return {
    ...nb,
    id: newId('nb'),
    sections: nb.sections.map(s => ({
      ...s,
      id: newId('s'),
      pages: s.pages.map(p => ({ ...p, id: newId('p') })),
    })),
  };
}

function collectIds(nbs: Notebook[]): Set<string> {
  const ids = new Set<string>();
  for (const nb of nbs) {
    ids.add(nb.id);
    for (const s of nb.sections) { ids.add(s.id); for (const p of s.pages) ids.add(p.id); }
  }
  return ids;
}

const COPY_SUFFIX = ' (deste navegador)';
const bare = (title: string) => (title.endsWith(COPY_SUFFIX) ? title.slice(0, -COPY_SUFFIX.length) : title);
const pagePrint = (p: Page) => JSON.stringify([bare(p.title), p.content]);
const nbPrint = (nb: Notebook) => JSON.stringify([nb.name, nb.sections.map(s => [s.name, s.pages.map(pagePrint)])]);
const time = (p: Page) => parseBrDate(p.date)?.getTime() ?? 0;

/** Ids com timestamp são únicos; os curtos (nb1…) vêm dos dados de exemplo e se repetem entre navegadores. */
const sameNotebook = (a: Notebook, b: Notebook) => a.id === b.id && (/^nb\d{10,}$/.test(a.id) || a.name === b.name);

/** Leva para `target` as páginas de `local` que a conta não tem. Devolve quantas entraram. */
function mergePages(target: Notebook, local: Notebook): number {
  const known = new Map<string, Page>();
  const prints = new Set<string>();
  for (const s of target.sections) for (const p of s.pages) { known.set(p.id, p); prints.add(pagePrint(p)); }
  let added = 0;
  for (const s of local.sections) for (const p of s.pages) {
    if (prints.has(pagePrint(p))) continue;
    const current = known.get(p.id);
    // a versão da conta é mais nova: a do navegador é só uma versão antiga dela
    if (current && time(p) < time(current)) continue;
    let sec = target.sections.find(x => x.id === s.id);
    if (!sec) { sec = { ...s, pages: [] }; target.sections.push(sec); }
    sec.pages.push(current ? { ...p, id: newId('p'), title: p.title + COPY_SUFFIX } : { ...p });
    prints.add(pagePrint(p));
    added++;
  }
  return added;
}

/**
 * Junta os cadernos guardados no navegador (localStorage antigo) aos da conta
 * sem sobrescrever nada. Caderno que já está na conta recebe só as páginas que
 * faltam; caderno novo entra inteiro; conflito de id vira cópia com ids novos.
 */
export function mergeLocalData(account: AppData, local: AppData): { merged: AppData; added: number; names: string[] } {
  const merged: AppData = JSON.parse(JSON.stringify(account));
  const prints = new Set(merged.notebooks.map(nbPrint));
  const names: string[] = [];

  for (const nb of local.notebooks ?? []) {
    if (prints.has(nbPrint(nb))) continue;
    const same = merged.notebooks.find(n => sameNotebook(n, nb));
    if (same) {
      if (mergePages(same, nb) > 0) names.push(nb.name);
      continue;
    }
    const ids = collectIds(merged.notebooks);
    const hasClash = Array.from(collectIds([nb])).some(id => ids.has(id));
    merged.notebooks.push(hasClash ? withFreshIds(nb) : JSON.parse(JSON.stringify(nb)));
    prints.add(nbPrint(nb));
    names.push(nb.name);
  }

  if (!merged.activeNb && merged.notebooks.length) merged.activeNb = merged.notebooks[0].id;
  return { merged, added: names.length, names };
}

/** Conteúdo antigo deste navegador, se houver. */
export function readLocalData(): AppData | null {
  try {
    const raw = localStorage.getItem('noteflow_v2');
    if (!raw) return null;
    const d = JSON.parse(raw) as AppData;
    return Array.isArray(d?.notebooks) ? d : null;
  } catch { return null; }
}
