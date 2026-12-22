'use client';

import { useMemo } from 'react';
import type { AppData, NotebookGroup } from '@/types';
import { GROUPS, groupOf } from '@/lib/groups';
import { recentPages, studyDays } from '@/lib/study';

interface Props {
  data: AppData;
  onOpenNotebook: (nbId: string) => void;
  onGoToPage: (pageId: string) => void;
  onNewNotebook: (group: NotebookGroup) => void;
}

const WEEKS = 18;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export function ShelfView({ data, onOpenNotebook, onGoToPage, onNewNotebook }: Props) {
  const recent = useMemo(() => recentPages(data, 4), [data]);
  const days = useMemo(() => studyDays(data), [data]);

  const grid = useMemo(() => {
    const today = new Date();
    const end = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    const start = new Date(end);
    start.setUTCDate(end.getUTCDate() - (WEEKS * 7 - 1) - end.getUTCDay());
    const cols: { key: string; n: number; label: string }[][] = [];
    for (let w = 0; w < WEEKS + 1; w++) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        const day = new Date(start); day.setUTCDate(start.getUTCDate() + w * 7 + d);
        if (day > end) break;
        const key = day.toISOString().slice(0, 10);
        col.push({ key, n: days.get(key) ?? 0, label: day.toLocaleDateString('pt-BR', { timeZone: 'UTC' }) });
      }
      if (col.length) cols.push(col);
    }
    return cols;
  }, [days]);

  const activeDays = grid.flat().filter(c => c.n > 0).length;
  const level = (n: number) => (n === 0 ? 0 : n < 2 ? 1 : n < 5 ? 2 : 3);

  return (
    <div className="shelf">
      <div className="shelf-inner">
        <div className="shelf-head">
          <div>
            <p className="study-muted">{greeting()}, Estevão</p>
            <h1>Sua estante</h1>
          </div>
        </div>

        {GROUPS.map(g => {
          const items = data.notebooks.filter(nb => groupOf(nb) === g.id);
          return (
            <section key={g.id} aria-label={`Cadernos de ${g.label}`} className="shelf-books">
              <div className="shelf-group-head">
                <h2>{g.label}</h2>
                <span className="study-muted">{items.length} {items.length === 1 ? 'caderno' : 'cadernos'}</span>
                <button className="btn-sec" onClick={() => onNewNotebook(g.id)}>+ Novo caderno</button>
              </div>
              <div className="shelf-row">
                {items.length === 0 && <p className="study-muted">Nenhum caderno aqui ainda.</p>}
                {items.map((nb, i) => {
                  const total = nb.sections.reduce((a, s) => a + s.pages.length, 0);
                  const h = 170 + Math.min(60, total * 3) + (i % 3) * 8;
                  return (
                    <button key={nb.id} className="book" style={{ background: nb.color, height: h }} onClick={() => onOpenNotebook(nb.id)} aria-label={`Abrir ${nb.name}`} title={nb.name}>
                      <span className="book-title">{nb.name}</span>
                      <span className="book-count">{total}</span>
                    </button>
                  );
                })}
              </div>
              <div className="shelf-plank" />
            </section>
          );
        })}

        <div className="shelf-grid">
          <section className="bento-card shelf-recent">
            <h2>Continuar de onde parou</h2>
            {recent.length === 0 ? <p className="study-muted">Suas páginas aparecem aqui.</p> : recent.map(r => (
              <button key={r.pageId} className="recent-item" onClick={() => onGoToPage(r.pageId)}>
                <span className="recent-bar" style={{ background: r.color }} />
                <span className="recent-text"><b>{r.title || 'Sem título'}</b><small>{r.notebookName} · {r.sectionName} · {r.date}</small></span>
                <span className="recent-open">Abrir →</span>
              </button>
            ))}
          </section>
          <section className="bento-card">
            <h2>Dias de estudo</h2>
            <div className="heat" role="img" aria-label={`${activeDays} dias com estudo nas últimas ${WEEKS} semanas`}>
              {grid.map((col, i) => (
                <div key={i} className="heat-col">
                  {col.map(c => <span key={c.key} className={`heat-cell l${level(c.n)}`} title={`${c.label}: ${c.n}`} />)}
                </div>
              ))}
            </div>
            <p className="study-muted">{activeDays} dias com anotações ou simulados nas últimas {WEEKS} semanas.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
