'use client';

import { useEffect, useState } from 'react';
import type { Notebook, NotebookGroup } from '@/types';
import { GROUPS, groupOf } from '@/lib/groups';

interface SidebarProps {
  notebooks: Notebook[];
  activeNbId: string | null;
  onSelect: (id: string) => void;
  onAdd: (group: NotebookGroup) => void;
  onContextMenu: (e: React.MouseEvent, type: 'nb', id: string) => void;
}

const STORAGE_KEY = 'nf_groups_closed';

export function Sidebar({ notebooks, activeNbId, onSelect, onAdd, onContextMenu }: SidebarProps) {
  const [closed, setClosed] = useState<NotebookGroup[]>([]);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'); if (Array.isArray(v)) setClosed(v); } catch {}
  }, []);
  const toggle = (g: NotebookGroup) => {
    const next = closed.includes(g) ? closed.filter(x => x !== g) : [...closed, g];
    setClosed(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  };

  return (
    <aside className="sidebar">
      {GROUPS.map(g => {
        const items = notebooks.filter(nb => groupOf(nb) === g.id);
        const open = !closed.includes(g.id);
        return (
          <section key={g.id} className="nb-group" aria-label={`Cadernos de ${g.label}`}>
            <div className="sidebar-header">
              <button className="nb-group-toggle" onClick={() => toggle(g.id)} aria-expanded={open}>
                <svg className={open ? 'open' : ''} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
                <span className="sidebar-title">{g.label}</span>
                <span className="nb-group-count">{items.length}</span>
              </button>
              <button className="add-btn" onClick={() => onAdd(g.id)} title={`Novo caderno de ${g.label}`} aria-label={`Novo caderno de ${g.label}`}>
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              </button>
            </div>
            {open && (
              <div className="nb-list-container">
                {items.length === 0 && <p className="nb-group-empty">Nenhum caderno aqui ainda.</p>}
                {items.map(nb => {
                  const total = nb.sections.reduce((a, s) => a + s.pages.length, 0);
                  return (
                    <div
                      key={nb.id}
                      className={`nb-item${nb.id === activeNbId ? ' active' : ''}`}
                      onClick={() => onSelect(nb.id)}
                      onContextMenu={e => { e.preventDefault(); onContextMenu(e, 'nb', nb.id); }}
                      title={nb.name}
                    >
                      <div className="nb-dot" style={{ background: nb.color }} />
                      <span className="nb-name">{nb.name}</span>
                      <span className="nb-count">{total}</span>
                      <button className="item-more" aria-label={`Opções de ${nb.name}`} onClick={e => { e.stopPropagation(); onContextMenu(e, 'nb', nb.id); }}>⋯</button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </aside>
  );
}
