import type { AppData } from '../types';
import { htmlToText } from './simulado';

export interface Doubt { pageId: string; pageTitle: string; notebookName: string; notebookColor: string; text: string; }

function eachPage(data: AppData, fn: (nb: AppData['notebooks'][number], sec: AppData['notebooks'][number]['sections'][number], page: AppData['notebooks'][number]['sections'][number]['pages'][number]) => void) {
  for (const nb of data.notebooks) for (const sec of nb.sections) for (const page of sec.pages) fn(nb, sec, page);
}

/** Tudo o que foi marcado com "❓ Dúvida:" no editor. */
export function extractDoubts(data: AppData): Doubt[] {
  const out: Doubt[] = [];
  eachPage(data, (nb, _sec, page) => {
    const text = htmlToText(page.content);
    for (const line of text.split('\n')) {
      const i = line.indexOf('❓ Dúvida:');
      if (i < 0) continue;
      const t = line.slice(i + '❓ Dúvida:'.length).trim();
      if (t) out.push({ pageId: page.id, pageTitle: page.title, notebookName: nb.name, notebookColor: nb.color, text: t });
    }
  });
  return out;
}

export interface WeakTopic { pageId: string; pageTitle: string; notebookColor: string; wrong: number; total: number; errorRate: number; }

/** Páginas com mais erros nos simulados (mínimo de 2 tentativas). */
export function weakTopics(data: AppData, limit = 5): WeakTopic[] {
  const pages = new Map<string, { title: string; color: string }>();
  eachPage(data, (nb, _s, p) => pages.set(p.id, { title: p.title, color: nb.color }));
  const agg = new Map<string, { wrong: number; total: number }>();
  for (const a of data.quizHistory ?? []) {
    if (!pages.has(a.pageId)) continue;
    const g = agg.get(a.pageId) ?? { wrong: 0, total: 0 };
    g.total++; if (!a.correct) g.wrong++;
    agg.set(a.pageId, g);
  }
  return Array.from(agg.entries())
    .filter(([, g]) => g.total >= 2 && g.wrong > 0)
    .map(([pageId, g]) => ({ pageId, pageTitle: pages.get(pageId)!.title, notebookColor: pages.get(pageId)!.color, wrong: g.wrong, total: g.total, errorRate: g.wrong / g.total }))
    .sort((a, b) => b.errorRate - a.errorRate || b.total - a.total)
    .slice(0, limit);
}

export function parseBrDate(s: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s?.trim() ?? '');
  if (!m) return null;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return isNaN(d.getTime()) ? null : d;
}

export interface RecentPage { pageId: string; title: string; notebookName: string; sectionName: string; color: string; date: string; }

export function recentPages(data: AppData, limit = 4): RecentPage[] {
  const all: (RecentPage & { t: number; order: number })[] = [];
  let order = 0;
  eachPage(data, (nb, sec, p) => {
    all.push({ pageId: p.id, title: p.title, notebookName: nb.name, sectionName: sec.name, color: nb.color, date: p.date, t: parseBrDate(p.date)?.getTime() ?? 0, order: order++ });
  });
  return all.sort((a, b) => b.t - a.t || a.order - b.order).slice(0, limit).map(({ t, order, ...r }) => r);
}

/** Dia (aaaa-mm-dd) → quantidade de páginas editadas + questões respondidas. */
export function studyDays(data: AppData): Map<string, number> {
  const days = new Map<string, number>();
  const add = (k: string) => days.set(k, (days.get(k) ?? 0) + 1);
  eachPage(data, (_n, _s, p) => { const d = parseBrDate(p.date); if (d) add(d.toISOString().slice(0, 10)); });
  for (const a of data.quizHistory ?? []) add(a.at.slice(0, 10));
  return days;
}
