'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppData, SavedSimulado } from '@/types';
import { groupLabel, groupOf, orderByGroup, startsGroup } from '@/lib/groups';
import {
  buildClozeQuestions, normalizeAnswer, pagesToText, simuladoToHtml,
  type AnswerRecord, type Question, type SourcePage,
} from '@/lib/simulado';
import { createSimulado, finishSimulado, resumePoint } from '@/lib/simulados';

export interface SimuladoPreset {
  secIds?: string[];
  keywords?: string;
  count?: number;
  mode?: 'ia' | 'lacunas';
  useMultipla?: boolean;
  useCurta?: boolean;
}

interface Props {
  data: AppData;
  preset?: SimuladoPreset;
  autoStart?: boolean;
  variant?: 'modal' | 'drawer';
  /** Abre um simulado guardado, para fazer ou só rever as respostas. */
  resume?: { sim: SavedSimulado; view: 'fazer' | 'ver' };
  onSave: (sim: SavedSimulado) => void;
  onFinish?: (sim: SavedSimulado, answers: AnswerRecord[], at: string) => void;
  onClose: () => void;
  onGoToPage: (pageId: string) => void;
  onSaveAsPage: (notebookId: string, title: string, html: string) => void;
}

type Step = 'setup' | 'loading' | 'quiz' | 'result';
type Mode = 'ia' | 'lacunas';

export function SimuladoPanel({ data, preset, autoStart, resume, variant = 'modal', onSave, onFinish, onClose, onGoToPage, onSaveAsPage }: Props) {
  const [step, setStep] = useState<Step>('setup');
  const [selectedSecs, setSelectedSecs] = useState<Set<string>>(() => {
    if (preset?.secIds) return new Set(preset.secIds);
    const nb = data.notebooks.find(n => n.id === data.activeNb);
    return new Set(nb ? nb.sections.map(s => s.id) : []);
  });
  const [keywords, setKeywords] = useState(preset?.keywords ?? '');
  const [count, setCount] = useState(preset?.count ?? 10);
  const [mode, setMode] = useState<Mode>(preset?.mode ?? 'ia');
  const [useMultipla, setUseMultipla] = useState(preset?.useMultipla ?? true);
  const [useCurta, setUseCurta] = useState(preset?.useCurta ?? true);
  const [error, setError] = useState('');

  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [given, setGiven] = useState('');
  const [chosen, setChosen] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);

  const ordered = useMemo(() => orderByGroup(data.notebooks), [data]);

  const pageIndex = useMemo(() => {
    const m = new Map<string, { title: string; nbId: string }>();
    data.notebooks.forEach(nb => nb.sections.forEach(s => s.pages.forEach(p => m.set(p.id, { title: p.title, nbId: nb.id }))));
    return m;
  }, [data]);

  const selectedPages: SourcePage[] = useMemo(() => {
    const out: SourcePage[] = [];
    data.notebooks.forEach(nb => nb.sections.forEach(s => {
      if (selectedSecs.has(s.id)) s.pages.forEach(p => out.push({ id: p.id, title: p.title, content: p.content }));
    }));
    return out;
  }, [data, selectedSecs]);

  const firstSelectedNb = useMemo(
    () => data.notebooks.find(nb => nb.sections.some(s => selectedSecs.has(s.id)))?.id ?? data.activeNb ?? data.notebooks[0]?.id,
    [data, selectedSecs],
  );

  const toggleSec = (id: string) => setSelectedSecs(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
  });
  const toggleNb = (nbId: string) => {
    const nb = data.notebooks.find(n => n.id === nbId);
    if (!nb) return;
    const all = nb.sections.every(s => selectedSecs.has(s.id));
    setSelectedSecs(prev => {
      const n = new Set(prev);
      nb.sections.forEach(s => (all ? n.delete(s.id) : n.add(s.id)));
      return n;
    });
  };

  const start = async () => {
    setError('');
    if (!selectedPages.length) { setError('Escolha pelo menos uma seção com páginas.'); return; }
    const kws = keywords.split(',').map(k => k.trim()).filter(Boolean);

    if (mode === 'lacunas') {
      const qs = buildClozeQuestions(selectedPages, kws, count);
      if (!qs.length) {
        setError(kws.length
          ? 'Nenhum termo em negrito ou marca-texto aparece junto dessas palavras-chave.'
          : 'Nenhum termo em negrito ou marca-texto nas seções escolhidas. Marque os termos importantes e tente de novo.');
        return;
      }
      begin(qs);
      return;
    }

    const types = [useMultipla && 'multipla', useCurta && 'curta'].filter(Boolean);
    if (!types.length) { setError('Escolha pelo menos um tipo de questão.'); return; }
    setStep('loading');
    try {
      const res = await fetch('/api/simulado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: pagesToText(selectedPages), keywords: kws, count, types }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(body.questions)) {
        setError(body.error || (res.status === 401 ? 'Sua sessão expirou. Recarregue a página e entre de novo.' : 'Não foi possível gerar o simulado.'));
        setStep('setup');
        return;
      }
      begin(body.questions as Question[]);
    } catch {
      setError('Sem conexão com o servidor. Tente de novo.');
      setStep('setup');
    }
  };

  // Simulado aberto e as respostas que ainda não foram para o caderno
  const simRef = useRef<SavedSimulado | null>(resume?.sim ?? null);
  const pendingRef = useRef<AnswerRecord[] | null>(null);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const persist = (sim: SavedSimulado) => { simRef.current = sim; pendingRef.current = null; onSaveRef.current(sim); };

  // Fechou no meio: guarda até onde foi, para continuar depois
  useEffect(() => () => {
    if (simRef.current && pendingRef.current) persist({ ...simRef.current, progress: pendingRef.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = (sim: SavedSimulado) => {
    const from = resumePoint(sim);
    const last = from.revealed ? sim.progress![from.idx] : null;
    const opt = last ? sim.questions[from.idx].options?.indexOf(last.given) ?? -1 : -1;
    simRef.current = sim;
    setQuestions(sim.questions); setAnswers(sim.progress ?? []); setIdx(from.idx);
    setRevealed(from.revealed); setGiven(last?.given ?? ''); setChosen(opt >= 0 ? opt : null); setSaved(false);
    setStep('quiz');
  };

  const begin = (qs: Question[]) => {
    const sim = createSimulado(data, { mode, keywords, secIds: Array.from(selectedSecs), questions: qs });
    persist(sim);
    open(sim);
  };

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (resume?.view === 'ver' && resume.sim.answers) {
      setQuestions(resume.sim.questions); setAnswers(resume.sim.answers); setStep('result');
    } else if (resume) open(resume.sim);
    else if (autoStart) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = questions[idx];

  const record = (correct: boolean, value: string) => {
    const n = [...answers]; n[idx] = { correct, given: value };
    pendingRef.current = n;
    setAnswers(n);
    setRevealed(true);
  };

  const next = () => {
    if (idx + 1 >= questions.length) {
      setStep('result');
      if (simRef.current) {
        const at = new Date().toISOString();
        const done = finishSimulado(simRef.current, answers, at);
        persist(done);
        onFinish?.(done, answers, at);
      }
      return;
    }
    setIdx(idx + 1); setRevealed(false); setGiven(''); setChosen(null);
  };

  const score = answers.filter(a => a?.correct).length;
  const title = `Simulado ${new Date().toLocaleDateString('pt-BR')} — ${score}/${questions.length}`;

  return (
    <div className={variant === 'drawer' ? 'sim-drawer-wrap' : 'modal-backdrop'} style={variant === 'drawer' ? undefined : { display: 'flex' }} onClick={e => { if (variant !== 'drawer' && e.target === e.currentTarget && step !== 'loading') onClose(); }}>
      <div className={variant === 'drawer' ? 'sim-drawer' : 'modal sim-modal'} role="dialog" aria-label="Simulado">
        <div className="sim-head">
          <h3>Simulado</h3>
          <button className="sim-close" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        {step === 'setup' && (
          <div className="sim-body">
            <div className="sim-label">De onde tirar as questões</div>
            <div className="sim-sources">
              {data.notebooks.length === 0 && <p className="auth-muted">Você ainda não tem cadernos.</p>}
              {ordered.map((nb, i) => (
                <div key={nb.id} className="sim-nb">
                  {startsGroup(ordered, i) && <div className="sim-group">{groupLabel(groupOf(nb))}</div>}
                  <label className="sim-check sim-nb-name">
                    <input type="checkbox" checked={nb.sections.length > 0 && nb.sections.every(s => selectedSecs.has(s.id))} onChange={() => toggleNb(nb.id)} />
                    <span style={{ color: nb.color }}>●</span> {nb.name}
                  </label>
                  <div className="sim-secs">
                    {nb.sections.map(s => (
                      <label key={s.id} className="sim-check">
                        <input type="checkbox" checked={selectedSecs.has(s.id)} onChange={() => toggleSec(s.id)} />
                        {s.name} <span className="auth-muted">({s.pages.length})</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <label className="sim-label" htmlFor="sim-kw">Palavras-chave (opcional, separadas por vírgula)</label>
            <input id="sim-kw" className="sim-input" value={keywords} onChange={e => setKeywords(e.target.value)} placeholder="ex.: derivada, limite, regra da cadeia" />

            <div className="sim-row">
              <div>
                <div className="sim-label">Questões</div>
                <div className="sim-seg">
                  {[5, 10, 20].map(n => (
                    <button key={n} className={count === n ? 'active' : ''} onClick={() => setCount(n)}>{n}</button>
                  ))}
                </div>
              </div>
              <div>
                <div className="sim-label">Modo</div>
                <div className="sim-seg">
                  <button className={mode === 'ia' ? 'active' : ''} onClick={() => setMode('ia')}>IA (Gemini)</button>
                  <button className={mode === 'lacunas' ? 'active' : ''} onClick={() => setMode('lacunas')}>Lacunas</button>
                </div>
              </div>
            </div>

            {mode === 'ia' ? (
              <>
                <div className="sim-row">
                  <label className="sim-check"><input type="checkbox" checked={useMultipla} onChange={e => setUseMultipla(e.target.checked)} /> Múltipla escolha</label>
                  <label className="sim-check"><input type="checkbox" checked={useCurta} onChange={e => setUseCurta(e.target.checked)} /> Resposta curta</label>
                </div>
                <p className="sim-note">Só o texto das seções marcadas é enviado ao Gemini. No plano gratuito, o Google pode usar esse conteúdo para melhorar os produtos dele — não marque cadernos com dados sigilosos.</p>
              </>
            ) : (
              <p className="sim-note">Usa os termos que você deixou em <b>negrito</b> ou com marca-texto. Não usa IA nem internet.</p>
            )}

            <p className="auth-muted">{selectedPages.length} página(s) selecionada(s)</p>
            {error && <p className="auth-error">{error}</p>}
            <div className="modal-actions">
              <button className="btn-sec" onClick={onClose}>Cancelar</button>
              <button className="btn-primary" onClick={start} disabled={!selectedPages.length}>Gerar simulado</button>
            </div>
          </div>
        )}

        {step === 'loading' && (
          <div className="sim-body sim-center">
            <div className="sim-spinner" />
            <p className="auth-muted">Montando seu simulado… pode levar até 2 minutos.</p>
          </div>
        )}

        {step === 'quiz' && q && (
          <div className="sim-body">
            <div className="sim-progress"><div style={{ width: `${((idx + (revealed ? 1 : 0)) / questions.length) * 100}%` }} /></div>
            <p className="auth-muted">Questão {idx + 1} de {questions.length}</p>
            <p className="sim-prompt">{q.prompt}</p>

            {q.type === 'multipla' && q.options && (
              <div className="sim-options">
                {q.options.map((opt, i) => {
                  const cls = !revealed ? '' : i === q.correctIndex ? 'right' : i === chosen ? 'wrong' : 'dim';
                  return (
                    <button key={i} className={`sim-option ${cls}`} disabled={revealed}
                      onClick={() => { setChosen(i); record(i === q.correctIndex, opt); }}>
                      <span className="sim-letter">{String.fromCharCode(65 + i)}</span> {opt}
                    </button>
                  );
                })}
              </div>
            )}

            {q.type === 'lacuna' && (
              <form onSubmit={e => {
                e.preventDefault();
                if (revealed) { next(); return; }
                record(normalizeAnswer(given) === normalizeAnswer(q.answer), given);
              }}>
                <input className="sim-input" autoFocus value={given} onChange={e => setGiven(e.target.value)} disabled={revealed} placeholder="Complete a lacuna" />
                {!revealed && <div className="modal-actions"><button className="btn-primary" type="submit">Responder</button></div>}
              </form>
            )}

            {q.type === 'curta' && (
              <>
                <textarea className="sim-input" rows={3} value={given} onChange={e => setGiven(e.target.value)} disabled={revealed} placeholder="Escreva sua resposta" />
                {!revealed && (
                  <div className="modal-actions"><button className="btn-primary" onClick={() => setRevealed(true)}>Ver resposta</button></div>
                )}
              </>
            )}

            {revealed && (
              <div className="sim-feedback">
                {q.type !== 'curta' && (
                  <p className={answers[idx]?.correct ? 'sim-ok' : 'sim-bad'}>{answers[idx]?.correct ? 'Acertou!' : 'Errou.'}</p>
                )}
                {q.type !== 'multipla' && <p>Resposta: <b>{q.answer}</b></p>}
                {q.explanation && <p className="auth-muted">{q.explanation}</p>}
                {pageIndex.has(q.sourcePageId) && (
                  <button className="auth-link" onClick={() => { onGoToPage(q.sourcePageId); onClose(); }}>
                    Ver anotação: {pageIndex.get(q.sourcePageId)!.title}
                  </button>
                )}
                <div className="modal-actions">
                  {q.type === 'curta' && answers[idx] === undefined ? (
                    <>
                      <button className="btn-sec" onClick={() => record(false, given)}>Errei</button>
                      <button className="btn-primary" onClick={() => record(true, given)}>Acertei</button>
                    </>
                  ) : (
                    <button className="btn-primary" onClick={next}>{idx + 1 >= questions.length ? 'Ver resultado' : 'Próxima'}</button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 'result' && (
          <div className="sim-body">
            <div className="sim-score">{score} de {questions.length}</div>
            <div className="sim-review">
              {questions.map((qq, i) => (
                <div key={i} className="sim-review-item">
                  <span>{answers[i]?.correct ? '✅' : '❌'}</span>
                  <div>
                    <div>{qq.prompt}</div>
                    {!answers[i]?.correct && <div className="auth-muted">Sua resposta: {answers[i]?.given || '—'}</div>}
                    <div className="auth-muted">Resposta: {qq.answer}</div>
                    {pageIndex.has(qq.sourcePageId) && (
                      <button className="auth-link" onClick={() => { onGoToPage(qq.sourcePageId); onClose(); }}>
                        Ver anotação: {pageIndex.get(qq.sourcePageId)!.title}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="modal-actions">
              {!resume && <button className="btn-sec" onClick={() => setStep('setup')}>Novo simulado</button>}
              {simRef.current && <button className="btn-sec" onClick={() => open({ ...simRef.current!, progress: null })}>Refazer</button>}
              <button className="btn-primary" disabled={saved || !firstSelectedNb}
                onClick={() => { if (firstSelectedNb) { onSaveAsPage(firstSelectedNb, title, simuladoToHtml(questions, answers, title)); setSaved(true); } }}>
                {saved ? 'Salvo na seção "Simulados" ✓' : 'Salvar como página'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
