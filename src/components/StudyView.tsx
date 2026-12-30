'use client';

import { useMemo, useState } from 'react';
import type { AppData, SavedSimulado } from '@/types';
import { groupLabel, groupOf, orderByGroup, startsGroup } from '@/lib/groups';
import { listSimulados } from '@/lib/simulados';
import { extractDoubts, weakTopics } from '@/lib/study';
import { SimuladosList } from './SimuladosList';
import type { SimuladoPreset } from './SimuladoPanel';

interface Props {
  data: AppData;
  onStart: (preset: SimuladoPreset) => void;
  onGoToPage: (pageId: string) => void;
  onOpenSimulado: (sim: SavedSimulado, view: 'fazer' | 'ver') => void;
  onDeleteSimulado: (id: string) => void;
}

export function StudyView({ data, onStart, onGoToPage, onOpenSimulado, onDeleteSimulado }: Props) {
  const [tab, setTab] = useState<'estudar' | 'simulados'>('estudar');
  const simCount = useMemo(() => listSimulados(data).length, [data]);
  const [secIds, setSecIds] = useState<Set<string>>(() => {
    // no Estudo, começa por um caderno de estudo mesmo que o último aberto seja do trabalho
    const study = data.notebooks.filter(n => groupOf(n) === 'estudo');
    const nb = study.find(n => n.id === data.activeNb) ?? study[0];
    return new Set(nb ? nb.sections.map(s => s.id) : []);
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [keywords, setKeywords] = useState('');
  const [count, setCount] = useState(10);
  const [kind, setKind] = useState<'multipla' | 'curta' | 'misto'>('multipla');

  const ordered = useMemo(() => orderByGroup(data.notebooks), [data]);

  const chips = useMemo(() => data.notebooks
    .map(nb => ({ nb, secs: nb.sections.filter(s => secIds.has(s.id)) }))
    .filter(c => c.secs.length > 0), [data, secIds]);

  const pageCount = useMemo(() => data.notebooks.reduce((a, nb) =>
    a + nb.sections.filter(s => secIds.has(s.id)).reduce((b, s) => b + s.pages.length, 0), 0), [data, secIds]);

  const doubts = useMemo(() => extractDoubts(data), [data]);
  const weak = useMemo(() => weakTopics(data), [data]);

  const toggleSec = (id: string) => setSecIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleNb = (nbId: string) => {
    const nb = data.notebooks.find(n => n.id === nbId); if (!nb) return;
    const all = nb.sections.every(s => secIds.has(s.id));
    setSecIds(prev => { const n = new Set(prev); nb.sections.forEach(s => (all ? n.delete(s.id) : n.add(s.id))); return n; });
  };
  const removeNb = (nbId: string) => {
    const nb = data.notebooks.find(n => n.id === nbId); if (!nb) return;
    setSecIds(prev => { const n = new Set(prev); nb.sections.forEach(s => n.delete(s.id)); return n; });
  };

  const base = { secIds: Array.from(secIds), keywords };

  return (
    <div className="study">
      <div className="study-inner">
        <div className="study-tabs" role="tablist" aria-label="Estudo">
          <button role="tab" aria-selected={tab === 'estudar'} className={tab === 'estudar' ? 'active' : ''} onClick={() => setTab('estudar')}>Estudar</button>
          <button role="tab" aria-selected={tab === 'simulados'} className={tab === 'simulados' ? 'active' : ''} onClick={() => setTab('simulados')}>Meus simulados{simCount ? ` (${simCount})` : ''}</button>
        </div>
        {tab === 'simulados' ? (
          <SimuladosList data={data} onOpen={onOpenSimulado} onDelete={onDeleteSimulado} onNew={() => setTab('estudar')} />
        ) : <>
        <div className="study-head">
          <h1>O que vamos estudar hoje?</h1>
          <span className="study-muted">Fontes:</span>
          {chips.map(({ nb, secs }) => (
            <span key={nb.id} className="study-chip">
              <span className="dot" style={{ background: nb.color }} />
              {nb.name}{secs.length < nb.sections.length ? ` · ${secs.length} ${secs.length === 1 ? 'seção' : 'seções'}` : ''}
              <button aria-label={`Remover ${nb.name}`} onClick={() => removeNb(nb.id)}>✕</button>
            </span>
          ))}
          <div className="study-picker-wrap">
            <button className="study-chip add" onClick={() => setPickerOpen(o => !o)} aria-expanded={pickerOpen}>+ Escolher</button>
            {pickerOpen && (
              <div className="study-picker">
                {ordered.map((nb, i) => (
                  <div key={nb.id} className="sim-nb">
                    {startsGroup(ordered, i) && <div className="sim-group">{groupLabel(groupOf(nb))}</div>}
                    <label className="sim-check sim-nb-name">
                      <input type="checkbox" checked={nb.sections.length > 0 && nb.sections.every(s => secIds.has(s.id))} onChange={() => toggleNb(nb.id)} />
                      <span style={{ color: nb.color }}>●</span> {nb.name}
                    </label>
                    <div className="sim-secs">
                      {nb.sections.map(s => (
                        <label key={s.id} className="sim-check">
                          <input type="checkbox" checked={secIds.has(s.id)} onChange={() => toggleSec(s.id)} /> {s.name}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="modal-actions"><button className="btn-primary" onClick={() => setPickerOpen(false)}>Pronto</button></div>
              </div>
            )}
          </div>
        </div>

        <div className="bento">
          <section className="bento-card bento-hero">
            <div className="bento-title">
              <span className="bento-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              </span>
              <h2>Simulado</h2>
            </div>
            <p className="study-muted">Questões criadas a partir das suas anotações, com explicação e link para a página de origem.</p>
            <label className="sim-label" htmlFor="study-kw">Palavras-chave (opcional)</label>
            <input id="study-kw" className="sim-input" value={keywords} onChange={e => setKeywords(e.target.value)} placeholder="ex.: integração por partes, árvores AVL" />
            <div className="sim-row">
              <div>
                <div className="sim-label">Questões</div>
                <div className="sim-seg">
                  {[5, 10, 20].map(n => <button key={n} className={count === n ? 'active' : ''} onClick={() => setCount(n)}>{n}</button>)}
                </div>
              </div>
              <div>
                <div className="sim-label">Tipo</div>
                <div className="sim-seg">
                  <button className={kind === 'multipla' ? 'active' : ''} onClick={() => setKind('multipla')}>Múltipla escolha</button>
                  <button className={kind === 'curta' ? 'active' : ''} onClick={() => setKind('curta')}>Curta</button>
                  <button className={kind === 'misto' ? 'active' : ''} onClick={() => setKind('misto')}>Misto</button>
                </div>
              </div>
            </div>
            <p className="sim-note">Só o texto das fontes escolhidas é enviado ao Gemini. No plano gratuito, o Google pode usar esse conteúdo para melhorar os produtos dele.</p>
            <button className="btn-primary bento-cta" disabled={!pageCount}
              onClick={() => onStart({ ...base, count, mode: 'ia', useMultipla: kind !== 'curta', useCurta: kind !== 'multipla' })}>
              ✦ Gerar simulado {pageCount ? `(${pageCount} páginas)` : ''}
            </button>
          </section>

          <section className="bento-card">
            <h2>Lacunas rápidas</h2>
            <p className="study-muted">Do que você marcou em negrito ou marca-texto. Sem IA, sem internet.</p>
            <div className="bento-sample">Para escolher o u, use a regra <span className="blank" /> .</div>
            <button className="btn-sec" disabled={!pageCount} onClick={() => onStart({ ...base, count, mode: 'lacunas' })}>Começar</button>
          </section>

          <section className="bento-card">
            <h2>Suas dúvidas ❓</h2>
            <p className="study-muted">Tudo que você marcou como dúvida, para levar ao professor.</p>
            {doubts.length === 0 ? (
              <p className="study-muted">Nenhuma dúvida marcada. Use o botão ❓ do editor.</p>
            ) : (
              <ul className="doubt-list">
                {doubts.slice(0, 6).map((d, i) => (
                  <li key={i}>
                    <button onClick={() => onGoToPage(d.pageId)}>
                      <span className="dot" style={{ background: d.notebookColor }} />
                      <span>{d.text}<small>{d.pageTitle}</small></span>
                    </button>
                  </li>
                ))}
                {doubts.length > 6 && <li className="study-muted">+ {doubts.length - 6} outras</li>}
              </ul>
            )}
          </section>

          <section className="bento-card bento-wide">
            <div className="bento-wide-head">
              <h2>Onde você mais erra</h2>
              <p className="study-muted">Pelos simulados que você já fez</p>
            </div>
            {weak.length === 0 ? (
              <p className="study-muted">Faça alguns simulados e os assuntos com mais erros aparecem aqui.</p>
            ) : (
              <div className="weak-list">
                {weak.map(w => (
                  <div key={w.pageId} className="weak-row">
                    <span className="weak-name">{w.pageTitle}</span>
                    <div className="weak-bar" role="img" aria-label={`${w.wrong} erros em ${w.total} questões`}>
                      <div style={{ width: `${Math.round(w.errorRate * 100)}%`, background: w.errorRate > 0.5 ? '#e5678f' : w.errorRate > 0.25 ? '#f0a63c' : '#3fbf72' }} />
                    </div>
                    <span className="study-muted weak-num">{w.wrong}/{w.total}</span>
                    <button className="auth-link" onClick={() => onGoToPage(w.pageId)}>Revisar</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        </>}
      </div>
    </div>
  );
}
