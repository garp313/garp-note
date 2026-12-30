import type { AppData, QuizAttempt, SavedSimulado } from '../types';
import { parseSimuladoHtml, type AnswerRecord, type Question } from './simulado';

let seq = 0;
const OLD_PREFIX = 'antigo-';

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
  const ats = new Set((data.simulados ?? []).filter(s => s.id === id).flatMap(s => s.results.map(r => r.at)));
  if (id.startsWith(OLD_PREFIX)) ats.add(id.slice(OLD_PREFIX.length));
  return {
    ...data,
    simulados: (data.simulados ?? []).filter(s => s.id !== id),
    // marcadas com o id, não voltam para a lista como simulado antigo
    ...(data.quizHistory ? { quizHistory: data.quizHistory.map(a => (!a.simId && ats.has(a.at) ? { ...a, simId: id } : a)) } : {}),
  };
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
  sim: SavedSimulado | null;   // null: antigo, sem as questões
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
  const old = new Map<string, QuizAttempt[]>();
  for (const a of data.quizHistory ?? []) {
    if (a.simId || saved.has(a.at)) continue;
    old.set(a.at, [...(old.get(a.at) ?? []), a]);
  }
  if (old.size) {
    const home = new Map<string, { nb: string; sec: string }>();
    const pages: NonNullable<ReturnType<typeof parseSimuladoHtml>>[] = [];
    for (const nb of data.notebooks) for (const s of nb.sections) for (const p of s.pages) {
      home.set(p.id, { nb: nb.name, sec: s.id });
      const parsed = parseSimuladoHtml(p.content);
      if (parsed) pages.push(parsed);
    }
    old.forEach((attempts, at) => {
      const id = OLD_PREFIX + at;
      const homes = attempts.map(a => home.get(a.pageId)).filter((h): h is { nb: string; sec: string } => !!h);
      const title = Array.from(new Set(homes.map(h => h.nb))).join(', ') || 'Simulado';
      const last = { score: attempts.filter(a => a.correct).length, total: attempts.length };
      // Se foi salvo como página (mesmo dia, mesma sequência de acertos), as questões voltam de lá.
      const day = new Date(at).toLocaleDateString('pt-BR');
      const page = pages.find(p => p.date === day && p.answers.length === attempts.length && p.answers.every((r, i) => r.correct === attempts[i].correct));
      const sim: SavedSimulado | null = page ? {
        id, createdAt: at, title, keywords: '',
        mode: page.questions.every(q => q.type === 'lacuna') ? 'lacunas' : 'ia',
        secIds: Array.from(new Set(homes.map(h => h.sec))),
        questions: page.questions.map((q, i) => ({ ...q, sourcePageId: attempts[i].pageId })),
        progress: null, answers: page.answers, results: [{ at, ...last }],
      } : null;
      items.push({ id, date: at, title, keywords: '', status: sim ? 'feito' : 'antigo', total: last.total, answered: 0, attempts: 1, last, best: last, sim });
    });
  }

  return items.sort((a, b) => b.date.localeCompare(a.date));
}
