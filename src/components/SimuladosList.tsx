'use client';

import { useMemo, useState } from 'react';
import type { AppData, SavedSimulado } from '@/types';
import { listSimulados, type SimuladoItem } from '@/lib/simulados';

interface Props {
  data: AppData;
  onOpen: (sim: SavedSimulado, view: 'fazer' | 'ver') => void;
  onDelete: (id: string) => void;
  onNew: () => void;
}

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function situation(i: SimuladoItem): string {
  if (i.status === 'novo') return 'Ainda não respondido';
  if (i.status === 'andamento') return `Em andamento: ${i.answered} de ${i.total} respondidas`;
  if (i.attempts > 1) return `${i.attempts} tentativas, melhor nota ${i.best!.score}/${i.best!.total}`;
  return i.status === 'antigo' ? 'Só a nota: as questões não eram guardadas' : 'Concluído';
}

export function SimuladosList({ data, onOpen, onDelete, onNew }: Props) {
  const items = useMemo(() => listSimulados(data), [data]);
  const [confirming, setConfirming] = useState<string | null>(null);

  if (!items.length) {
    return (
      <div className="bento-card simlist-empty">
        <h2>Nenhum simulado ainda</h2>
        <p className="study-muted">Cada simulado que você gerar fica guardado aqui para continuar, refazer ou rever as respostas.</p>
        <div><button className="btn-primary" onClick={onNew}>Criar um simulado</button></div>
      </div>
    );
  }

  return (
    <ul className="simlist">
      {items.map(i => (
        <li key={i.id} className="simlist-item">
          <div className={`simlist-score${i.last ? '' : ' none'}`} aria-label={i.last ? `Última nota: ${i.last.score} de ${i.last.total}` : 'Sem nota'}>
            {i.last ? <>{i.last.score}<small>/{i.last.total}</small></> : '–'}
          </div>
          <div className="simlist-info">
            <h3>{i.title}</h3>
            {i.keywords && <p className="simlist-kw">{i.keywords}</p>}
            <p className="study-muted">
              {when(i.date)} · {plural(i.total, 'questão', 'questões')}{i.sim?.mode === 'lacunas' ? ' · Lacunas' : ''}
            </p>
            <p className="study-muted">{situation(i)}</p>
          </div>
          {i.sim && (
            <div className="simlist-actions">
              {confirming === i.id ? (
                <>
                  <span className="study-muted">Excluir este simulado?</span>
                  <button className="btn-sec" onClick={() => setConfirming(null)}>Cancelar</button>
                  <button className="btn-primary" onClick={() => { setConfirming(null); onDelete(i.id); }}>Excluir</button>
                </>
              ) : (
                <>
                  <button className="auth-link" onClick={() => setConfirming(i.id)} aria-label={`Excluir simulado de ${when(i.date)}`}>Excluir</button>
                  {i.sim.answers && <button className="btn-sec" onClick={() => onOpen(i.sim!, 'ver')}>Ver respostas</button>}
                  <button className="btn-primary" onClick={() => onOpen(i.sim!, 'fazer')}>
                    {i.status === 'andamento' ? 'Continuar' : i.status === 'feito' ? 'Refazer' : 'Fazer'}
                  </button>
                </>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
