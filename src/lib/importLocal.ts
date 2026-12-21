import type { AppData, Notebook } from '../types';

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

/**
 * Junta os cadernos guardados no navegador (localStorage antigo) aos da conta
 * sem sobrescrever nada: cadernos idênticos são ignorados; cadernos novos entram;
 * qualquer conflito de id vira uma cópia com ids novos.
 */
export function mergeLocalData(account: AppData, local: AppData): { merged: AppData; added: number } {
  const merged: AppData = JSON.parse(JSON.stringify(account));
  const existing = new Map(merged.notebooks.map(n => [n.id, JSON.stringify(n)]));
  const existingSerialized = new Set(existing.values());
  let added = 0;

  for (const nb of local.notebooks ?? []) {
    const ser = JSON.stringify(nb);
    if (existingSerialized.has(ser)) continue;
    const ids = collectIds(merged.notebooks);
    const clash = collectIds([nb]);
    const hasClash = Array.from(clash).some(id => ids.has(id));
    const toAdd: Notebook = hasClash ? withFreshIds(nb) : JSON.parse(ser);
    merged.notebooks.push(toAdd);
    existingSerialized.add(ser);
    added++;
  }

  if (!merged.activeNb && merged.notebooks.length) merged.activeNb = merged.notebooks[0].id;
  return { merged, added };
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
