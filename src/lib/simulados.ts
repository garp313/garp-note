import type { AppData, SavedSimulado } from '../types';
import type { AnswerRecord, Question } from './simulado';

let seq = 0;

export function createSimulado(
  data: AppData,
  o: { mode: 'ia' | 'lacunas'; keywords: string; secIds: string[]; questions: Question[] },
  at = new Date().toISOString(),
): SavedSimulado {
  const secs = new Set(o.secIds);
  const names = data.notebooks.filter(nb => nb.sections.some(s => secs.has(s.id))).map(nb => nb.name);
  return {
    id: `sim${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    createdAt: at,
    mode: o.mode,
    title: names.join(', ') || 'Simulado',
    keywords: o.keywords.trim(),
    secIds: o.secIds,
    questions: o.questions,
    progress: null,
    answers: null,
    results: [],
  };
}

export function finishSimulado(sim: SavedSimulado, answers: AnswerRecord[], at: string): SavedSimulado {
  const score = answers.filter(a => a?.correct).length;
  return { ...sim, progress: null, answers, results: [...sim.results, { at, score, total: sim.questions.length }] };
}

export function upsertSimulado(data: AppData, sim: SavedSimulado): AppData {
  const list = data.simulados ?? [];
  return { ...data, simulados: list.some(s => s.id === sim.id) ? list.map(s => (s.id === sim.id ? sim : s)) : [...list, sim] };
}

/** Tira da lista; as respostas continuam contando em "Onde você mais erra". */
export function removeSimulado(data: AppData, id: string): AppData {
  return { ...data, simulados: (data.simulados ?? []).filter(s => s.id !== id) };
}

/** Onde continuar: a primeira questão sem resposta, ou a última já corrigida. */
export function resumePoint(sim: SavedSimulado): { idx: number; revealed: boolean } {
  const done = sim.progress?.length ?? 0;
  return done >= sim.questions.length ? { idx: sim.questions.length - 1, revealed: true } : { idx: done, revealed: false };
}

export type SimuladoStatus = 'novo' | 'andamento' | 'feito' | 'antigo';
type Score = { score: number; total: number };

export interface SimuladoItem {
  id: string;
  date: string;
  title: string;
  keywords: string;
  status: SimuladoStatus;
  total: number;
  answered: number;
  attempts: number;
  last: Score | null;
  best: Score | null;
  sim: SavedSimulado | null;   // null: de antes de os simulados serem guardados
}

const pick = (r: Score): Score => ({ score: r.score, total: r.total });

export function listSimulados(data: AppData): SimuladoItem[] {
  const sims = data.simulados ?? [];
  const items: SimuladoItem[] = sims.map(sim => {
    const best = sim.results.reduce<Score | null>((b, r) => (!b || r.score > b.score ? r : b), null);
    return {
      id: sim.id, date: sim.createdAt, title: sim.title, keywords: sim.keywords,
      status: sim.progress?.length ? 'andamento' : sim.results.length ? 'feito' : 'novo',
      total: sim.questions.length, answered: sim.progress?.length ?? 0, attempts: sim.results.length,
      last: sim.results.length ? pick(sim.results[sim.results.length - 1]) : null,
      best: best && pick(best), sim,
    };
  });

  // Antes desta aba só ficava o acerto de cada questão: agrupa pelo horário em que o simulado terminou.
  const saved = new Set(sims.flatMap(s => s.results.map(r => r.at)));
  const nbOf = new Map<string, string>();
  for (const nb of data.notebooks) for (const s of nb.sections) for (const p of s.pages) nbOf.set(p.id, nb.name);
  const old = new Map<string, { score: number; total: number; names: Set<string> }>();
  for (const a of data.quizHistory ?? []) {
    if (a.simId || saved.has(a.at)) continue;
    const g = old.get(a.at) ?? { score: 0, total: 0, names: new Set<string>() };
    g.total++; if (a.correct) g.score++;
    const name = nbOf.get(a.pageId); if (name) g.names.add(name);
    old.set(a.at, g);
  }
  old.forEach((g, at) => items.push({
    id: 'antigo-' + at, date: at, title: Array.from(g.names).join(', ') || 'Simulado', keywords: '', status: 'antigo',
    total: g.total, answered: 0, attempts: 1, last: pick(g), best: pick(g), sim: null,
  }));

  return items.sort((a, b) => b.date.localeCompare(a.date));
}
