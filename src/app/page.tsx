'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useNoteFlow } from '@/hooks/useNoteFlow';
import { Sidebar } from '@/components/Sidebar';
import { SectionsBar } from '@/components/SectionsBar';
import { PagesList } from '@/components/PagesList';
import { Editor } from '@/components/Editor';
import { Modal, ColorPicker } from '@/components/Modal';
import { ContextMenu } from '@/components/ContextMenu';
import { ImportPDF, ImportedNotebook } from '@/components/ImportPDF';
import { COLORS } from '@/lib/data';
import { exportPage, exportSection, exportNotebook } from '@/lib/exportPdf';
import { ContextTarget } from '@/types';
import { AuthGate, useAuth } from '@/components/AuthGate';
import { SimuladoPanel, type SimuladoPreset } from '@/components/SimuladoPanel';
import { StudyView } from '@/components/StudyView';
import { ShelfView } from '@/components/ShelfView';
import type { AnswerRecord } from '@/lib/simulado';
import { removeSimulado, upsertSimulado } from '@/lib/simulados';
import { mergeLocalData, readLocalData } from '@/lib/importLocal';
import { GROUPS, groupLabel, groupOf, otherGroup } from '@/lib/groups';
import type { AppData, NotebookGroup, Page, SavedSimulado } from '@/types';

export default function Home() {
  return (
    <AuthGate>
      <NoteFlowPage />
    </AuthGate>
  );
}

const SAVE_LABEL: Record<string, string> = {
  loading: 'Carregando…',
  saved: 'Salvo ✓',
  saving: 'Salvando…',
  error: 'Erro ao salvar — tentando de novo',
  conflict: 'Conflito de versão',
};

function NoteFlowPage() {
  const { signOut } = useAuth();
  const {
    data, editorRef, titleRef,
    getActivNb, getActivSec, getActivPage,
    flushEditor, selectNotebook, selectSection, selectPage,
    createNotebook, moveNotebook, createSection, createPage,
    renameItem, deleteItem, search, updateData,
    saveStatus, loadError, retrySave, forceSave,
  } = useNoteFlow();

  // Dark mode
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem('nf_dark');
    const isDark = saved === '1';
    if (isDark) {
      setDark(true);
      document.documentElement.classList.add('dark');
    }
  }, []);
  
  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    localStorage.setItem('nf_dark', next ? '1' : '0');
    document.documentElement.classList.toggle('dark', next);
  };

  // Modo: Caderno, Estudo ou Estante
  type View = 'caderno' | 'estudo' | 'estante';
  const [view, setViewState] = useState<View>('caderno');
  useEffect(() => {
    try { const v = localStorage.getItem('nf_view'); if (v === 'estudo' || v === 'estante') setViewState(v); } catch {}
  }, []);
  const setView = useCallback((v: View) => {
    setViewState(v);
    try { localStorage.setItem('nf_view', v); } catch {}
  }, []);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [simRun, setSimRun] = useState<{ preset: SimuladoPreset; k: number; resume?: { sim: SavedSimulado; view: 'fazer' | 'ver' } } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Celular: uma coisa por vez (lista de páginas ou a página aberta)
  const [pane, setPane] = useState<'lista' | 'pagina'>('lista');
  const [navOpen, setNavOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const paneRef = useRef(pane);
  paneRef.current = pane;
  const showPage = useCallback(() => {
    setNavOpen(false);
    if (paneRef.current === 'pagina') return;
    // o botão "voltar" do celular volta para a lista em vez de sair do app
    if (window.matchMedia('(max-width: 768px)').matches) window.history.pushState(null, '', window.location.href);
    setPane('pagina');
  }, []);
  useEffect(() => {
    const onPop = () => { flushEditor(); setPane('lista'); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [flushEditor]);

  // Toast
  const [toast, setToast] = useState({ msg: '', k: 0 });
  const showToast = useCallback((msg: string) => {
    setToast(prev => ({ msg, k: prev.k + 1 }));
    setTimeout(() => setToast(prev => ({ ...prev, msg: '' })), 2000);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        flushEditor();
        showToast('Alterações salvas! ✓');
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'j' || e.key === 'J')) {
        e.preventDefault();
        setView('caderno');
        setDrawerOpen(o => !o);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        e.preventDefault();
        editorRef.current?.focus();
        document.execCommand('bold', false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
        e.preventDefault();
        editorRef.current?.focus();
        document.execCommand('italic', false);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [editorRef, flushEditor, showToast]);

  // Context menu
  const [ctx, setCtx] = useState<{ x: number; y: number; target: ContextTarget | null }>({ x: 0, y: 0, target: null });
  const openCtx = useCallback((e: React.MouseEvent, type: ContextTarget['type'], id: string) => {
    e.preventDefault();
    setCtx({ x: e.clientX, y: e.clientY, target: { type, id } });
  }, []);
  const closeCtx = useCallback(() => setCtx(prev => ({ ...prev, target: null })), []);

  // Rename modal
  const [renameModal, setRenameModal] = useState(false);
  const [renameVal, setRenameVal] = useState('');
  const [renameTarget, setRenameTarget] = useState<ContextTarget | null>(null);

  const openRename = useCallback(() => {
    if (!ctx.target) return;
    const activNb = getActivNb();
    let cur = '';
    if (ctx.target.type === 'nb') cur = data.notebooks.find(n => n.id === ctx.target!.id)?.name ?? '';
    else if (ctx.target.type === 'sec') cur = activNb?.sections.find(s => s.id === ctx.target!.id)?.name ?? '';
    else cur = getActivSec()?.pages.find(p => p.id === ctx.target!.id)?.title ?? '';
    setRenameVal(cur);
    setRenameTarget(ctx.target);
    setRenameModal(true);
    closeCtx();
  }, [ctx.target, data, getActivNb, getActivSec, closeCtx]);

  const confirmRename = useCallback(() => {
    if (renameTarget && renameVal.trim()) renameItem(renameTarget, renameVal.trim());
    setRenameModal(false);
    setRenameTarget(null);
  }, [renameTarget, renameVal, renameItem]);

  // Export PDF
  const handleExport = useCallback(() => {
    if (!ctx.target) return;
    flushEditor();
    const nb = data.notebooks.find(n => n.id === (ctx.target?.type === 'nb' ? ctx.target.id : data.activeNb));
    if (ctx.target.type === 'nb' && nb) {
      exportNotebook(nb);
    } else if (ctx.target.type === 'sec') {
      const sec = nb?.sections.find(s => s.id === ctx.target?.id);
      if (sec) exportSection(sec);
    } else if (ctx.target.type === 'page') {
      const sec = nb?.sections.find(s => s.pages.some(p => p.id === ctx.target?.id));
      const page = sec?.pages.find(p => p.id === ctx.target?.id);
      if (page) exportPage(page);
    }
    showToast('Gerando documento PDF...');
  }, [ctx.target, data, flushEditor, showToast]);

  // Delete Confirmation Modal (Premium replacement for native confirm)
  const [deleteModal, setDeleteModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ContextTarget | null>(null);

  const openDeleteConfirm = useCallback(() => {
    if (!ctx.target) return;
    setDeleteTarget(ctx.target);
    setDeleteModal(true);
    closeCtx();
  }, [ctx.target, closeCtx]);

  const confirmDelete = useCallback(() => {
    if (deleteTarget) {
      deleteItem(deleteTarget);
      showToast('Item excluído.');
    }
    setDeleteModal(false);
    setDeleteTarget(null);
  }, [deleteTarget, deleteItem, showToast]);

  // Notebook modal
  const [nbModal, setNbModal] = useState(false);
  const [nbName, setNbName] = useState('');
  const [nbColor, setNbColor] = useState(COLORS[0]);
  const [nbGroup, setNbGroup] = useState<NotebookGroup>('estudo');
  const openNbModal = (group?: NotebookGroup) => {
    // sem grupo definido, usa o do caderno aberto
    const active = data.notebooks.find(n => n.id === data.activeNb);
    setNbGroup(group ?? (active ? groupOf(active) : 'estudo'));
    setNbModal(true);
  };
  const confirmNb = () => {
    if (!nbName.trim()) return;
    createNotebook(nbName.trim(), nbColor, nbGroup);
    setNbModal(false); setNbName('');
    showToast('Caderno criado!');
  };

  // Section modal
  const [secModal, setSecModal] = useState(false);
  const [secName, setSecName] = useState('');
  const [secColor, setSecColor] = useState(COLORS[0]);
  const confirmSec = () => {
    if (!secName.trim()) return;
    createSection(secName.trim(), secColor);
    setSecModal(false); setSecName('');
    showToast('Seção criada!');
  };

  // Math modal
  const [mathModal, setMathModal] = useState(false);
  const [mathVal, setMathVal] = useState('');
  const insertMath = () => {
    if (!mathVal.trim()) { setMathModal(false); return; }
    if (editorRef.current && (editorRef.current as any).restoreSelection) {
      (editorRef.current as any).restoreSelection();
    } else {
      editorRef.current?.focus();
    }
    document.execCommand('insertHTML', false, `<div class="math-block">${mathVal}</div>`);
    flushEditor();
    setMathModal(false); setMathVal('');
  };

  // Import PDF modal
  const [importModal, setImportModal] = useState(false);

  // Notas antigas guardadas neste navegador (antes do login)
  const [localImport, setLocalImport] = useState<{ data: AppData; added: number; names: string[]; key: string } | null>(null);
  useEffect(() => {
    if (saveStatus === 'loading') return;
    const local = readLocalData();
    if (!local) return;
    const key = 'nf_import_seen_' + JSON.stringify(local).length;
    try { if (localStorage.getItem(key)) return; } catch {}
    const { added, names } = mergeLocalData(data, local);
    if (added > 0) setLocalImport({ data: local, added, names, key });
    else { try { localStorage.setItem(key, '1'); } catch {} }
    // roda uma vez, logo depois de carregar as notas da conta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveStatus === 'loading']);

  const acceptLocalImport = () => {
    if (!localImport) return;
    flushEditor();
    updateData(prev => mergeLocalData(prev, localImport.data).merged);
    try { localStorage.setItem(localImport.key, '1'); } catch {}
    showToast(`${localImport.added} caderno(s) trazido(s) para a sua conta`);
    setLocalImport(null);
  };
  const dismissLocalImport = () => {
    if (localImport) { try { localStorage.setItem(localImport.key, '1'); } catch {} }
    setLocalImport(null);
  };

  const saveSimulado = (sim: SavedSimulado) => updateData(prev => upsertSimulado(prev, sim));

  const recordQuiz = (sim: SavedSimulado, answers: AnswerRecord[], at: string) => {
    const attempts = sim.questions
      .map((q, i) => ({ at, pageId: q.sourcePageId, correct: !!answers[i]?.correct, simId: sim.id }))
      .filter(a => a.pageId);
    if (!attempts.length) return;
    updateData(prev => ({ ...prev, quizHistory: [...(prev.quizHistory ?? []), ...attempts].slice(-1000) }));
  };

  const openNotebook = (nbId: string) => {
    setView('caderno');
    setPane('lista');
    selectNotebook(nbId);
  };

  const goToPage = (pageId: string) => {
    showPage();
    if (window.matchMedia('(max-width: 768px)').matches) setDrawerOpen(false);
    setView('caderno');
    flushEditor();
    updateData(prev => {
      for (const nb of prev.notebooks) for (const sec of nb.sections) {
        if (sec.pages.some(p => p.id === pageId)) return { ...prev, activeNb: nb.id, activeSec: sec.id, activePage: pageId };
      }
      return prev;
    });
  };

  const saveSimuladoAsPage = (notebookId: string, title: string, html: string) => {
    flushEditor();
    const pg: Page = { id: 'p' + Date.now(), title, content: html, date: new Date().toLocaleDateString('pt-BR') };
    updateData(prev => {
      const next = JSON.parse(JSON.stringify(prev)) as AppData;
      const nb = next.notebooks.find(n => n.id === notebookId);
      if (!nb) return prev;
      let sec = nb.sections.find(s => s.name === 'Simulados');
      if (!sec) { sec = { id: 's' + Date.now(), name: 'Simulados', color: '#737373', pages: [] }; nb.sections.push(sec); }
      sec.pages.push(pg);
      return next;
    });
    showToast('Simulado salvo na seção "Simulados"');
  };
  const handleImportPDF = useCallback((imported: ImportedNotebook) => {
    const now = new Date().toLocaleDateString('pt-BR');
    const ts = Date.now();
    const newNb = {
      id: 'nb' + ts,
      name: imported.notebookName,
      color: imported.notebookColor,
      sections: imported.sections.map((sec, si) => ({
        id: 's' + ts + si,
        name: sec.name,
        color: sec.color,
        pages: sec.pages.map((pg, pi) => ({
          id: 'p' + ts + si + pi,
          title: pg.title,
          content: pg.content,
          date: now,
        })),
      })),
    };
    updateData(prev => ({
      ...prev,
      notebooks: [...prev.notebooks, newNb],
      activeNb: newNb.id,
      activeSec: newNb.sections[0]?.id ?? null,
      activePage: newNb.sections[0]?.pages[0]?.id ?? null,
    }));
    showToast('📥 Caderno importado com sucesso!');
  }, [updateData, showToast]);

  // Search
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchResults = query.trim() ? search(query) : [];

  const goToResult = (nbId: string, secId: string, pgId: string) => {
    flushEditor();
    updateData(prev => ({ ...prev, activeNb: nbId, activeSec: secId, activePage: pgId }));
    setQuery(''); setSearchOpen(false); setMobileSearch(false);
    showPage();
  };

  // Close search results when clicking outside
  const searchContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const clickHandler = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setMobileSearch(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', clickHandler);
    return () => document.removeEventListener('mousedown', clickHandler);
  }, []);

  // Attachment
  const handleAttach = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = e => {
      if (editorRef.current && (editorRef.current as any).restoreSelection) {
        (editorRef.current as any).restoreSelection();
      } else {
        editorRef.current?.focus();
      }
      if (file.type.startsWith('image/')) {
        const editor = editorRef.current;
        let top = 20;
        if (editor) {
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            const editorRect = editor.getBoundingClientRect();
            if (rect.top !== 0 && rect.left !== 0) {
              top = rect.top - editorRect.top + editor.scrollTop;
            } else {
              top = editor.scrollTop + 50;
            }
          } else {
            top = editor.scrollTop + 50;
          }
        }
        const wrapperHTML = `
          <div class="resizable-image-wrapper" contenteditable="false" style="position: absolute; left: 10px; top: ${top}px; width: 300px; cursor: move; user-select: none; display: inline-block;">
            <img src="${e.target?.result}" alt="${file.name}" style="width: 100%; height: auto; display: block; border-radius: 4px; pointer-events: none;" />
            <button class="wrapper-delete-btn" title="Apagar imagem">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
            <div class="resize-handle top-left"></div>
            <div class="resize-handle top-right"></div>
            <div class="resize-handle bottom-left"></div>
            <div class="resize-handle bottom-right"></div>
          </div>
        `;
        document.execCommand('insertHTML', false, wrapperHTML);
      } else {
        document.execCommand('insertHTML', false, `<span class="attachment-icon">📄 ${file.name}</span>`);
      }
      flushEditor();
      showToast('Arquivo anexado!');
    };
    reader.readAsDataURL(file);
  }, [editorRef, flushEditor, showToast]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activNb = getActivNb();
  const activSec = getActivSec();
  const activPage = getActivPage();

  if (loadError) {
    return <div className="auth-screen"><div className="auth-card"><p className="auth-error">{loadError}</p><button className="btn-sec" onClick={() => location.reload()}>Recarregar</button></div></div>;
  }
  if (saveStatus === 'loading') {
    return <div className="auth-screen"><div className="auth-card"><p className="auth-muted">Carregando suas notas…</p></div></div>;
  }

  const ctxNb = ctx.target?.type === 'nb' ? data.notebooks.find(n => n.id === ctx.target!.id) : undefined;

  return (
    <div className={`app${dark ? ' dark' : ''}${view !== 'caderno' ? ' app-full' : ''}${view === 'caderno' && drawerOpen ? ' with-drawer' : ''} pane-${activPage ? pane : 'lista'}${navOpen ? ' nav-open' : ''}`}>
      {/* TOPBAR */}
      <header className="topbar">
        <button className={`logo${view === 'estante' ? ' active' : ''}`} onClick={() => { flushEditor(); setView('estante'); }} title="Estante (início)">
          <span className="logo-mark">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>
          </span>
          <span className="logo-text">Cadernin do Estevão</span>
        </button>

        <div className="mode-switch" role="tablist" aria-label="Modo">
          <button role="tab" aria-selected={view === 'caderno'} className={view === 'caderno' ? 'active' : ''} onClick={() => setView('caderno')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
            Caderno
          </button>
          <button role="tab" aria-selected={view === 'estudo'} className={view === 'estudo' ? 'active' : ''} onClick={() => { flushEditor(); setDrawerOpen(false); setView('estudo'); }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"/></svg>
            Estudo
          </button>
        </div>
        
        <div ref={searchContainerRef} className={`search-container${mobileSearch ? ' m-open' : ''}`}>
          <div className="search-icon-wrapper">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </div>
          <input
            ref={searchInputRef}
            className="search-bar"
            type="text"
            placeholder={mobileSearch ? 'Buscar nas anotações…' : 'Buscar em todos os cadernos…   Ctrl K'}
            aria-label="Buscar em todos os cadernos"
            value={query}
            onChange={e => { setQuery(e.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)}
            autoComplete="off"
          />
          {searchOpen && searchResults.length > 0 && (
            <div className="search-results">
              {searchResults.map(r => {
                const q = query.toLowerCase();
                const hiSnippet = r.snippet.replace(new RegExp(q, 'gi'), m => `<mark>${m}</mark>`);
                return (
                  <div key={r.pg.id} className="sr-item" onClick={() => { setView('caderno'); goToResult(r.nb.id, r.sec.id, r.pg.id); }}>
                    <div className="sr-path">{r.nb.name} › {r.sec.name}</div>
                    <div className="sr-title">{r.pg.title}</div>
                    <div className="sr-snippet" dangerouslySetInnerHTML={{ __html: hiSnippet }} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button className="top-btn round m-only m-search-btn" aria-label="Buscar" onClick={() => { flushSync(() => setMobileSearch(true)); searchInputRef.current?.focus(); }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
        </button>
        <button className="top-btn round m-only m-more-btn" aria-label="Mais ações" aria-expanded={actionsOpen} onClick={() => setActionsOpen(o => !o)}>⋯</button>
        {actionsOpen && <div className="m-scrim clear m-only" onClick={() => setActionsOpen(false)} />}
        <div className={`top-actions${actionsOpen ? ' m-open' : ''}`} onClick={() => setActionsOpen(false)}>
        {view === 'caderno' && (
          <button className={`top-btn${drawerOpen ? ' on' : ''}`} onClick={() => setDrawerOpen(o => !o)} title="Utilitários de estudo desta seção (Ctrl J)" aria-pressed={drawerOpen}>
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>
            <span className="top-btn-label">Utilitários</span><kbd>Ctrl J</kbd>
          </button>
        )}
        <button className="top-btn" onClick={() => setImportModal(true)} title="Importar PDF" aria-label="Importar PDF">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span className="top-btn-label">Importar PDF</span>
        </button>
        <button className="top-btn accent" onClick={() => openNbModal()} title="Novo caderno" aria-label="Novo caderno">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span className="top-btn-label">Novo Caderno</span>
        </button>
        {view === 'caderno' && <button className="top-btn" onClick={() => (editorRef.current as any)?.insertTextBox?.()} title="Inserir caixa de texto flutuante">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><path d="M9 17V7h6M9 7h6M12 7v10"/></svg>
          <span className="top-btn-label">Texto Flutuante</span>
        </button>}
        {view === 'caderno' && <button className="top-btn" onClick={() => fileInputRef.current?.click()} title="Anexar arquivos">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
          <span className="top-btn-label">Anexar</span>
        </button>}
        
        <input ref={fileInputRef} type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) handleAttach(f); e.target.value = ''; }} />
        
        <button className="top-btn round" onClick={toggleDark} title="Alternar modo escuro" aria-label="Alternar modo escuro">
          {dark ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
          )}
          <span className="m-label">{dark ? 'Modo claro' : 'Modo escuro'}</span>
        </button>
        <button className="top-btn top-logout" onClick={async () => { flushEditor(); await new Promise(r => setTimeout(r, 300)); await retrySave(); await signOut(); }} title="Sair da conta">
          Sair
        </button>
        </div>
        <span className={`save-status ${saveStatus}`} title={saveStatus === 'error' ? 'Clique para tentar agora' : undefined} onClick={saveStatus === 'error' ? () => retrySave() : undefined} role="status">
          <span className="save-label">{SAVE_LABEL[saveStatus]}</span>
        </span>
      </header>

      {view === 'estudo' && (
        <StudyView data={data} onGoToPage={goToPage} onStart={preset => setSimRun({ preset, k: Date.now() })}
          onOpenSimulado={(sim, view) => setSimRun({ preset: { secIds: sim.secIds, keywords: sim.keywords, mode: sim.mode }, k: Date.now(), resume: { sim, view } })}
          onDeleteSimulado={id => { updateData(prev => removeSimulado(prev, id)); showToast('Simulado excluído'); }} />
      )}
      {view === 'estante' && (
        <ShelfView data={data} onOpenNotebook={openNotebook} onGoToPage={goToPage} onNewNotebook={openNbModal} />
      )}

      {view === 'caderno' && <>
      {navOpen && <div className="m-scrim m-only" onClick={() => setNavOpen(false)} />}
      {/* SIDEBAR */}
      <Sidebar
        notebooks={data.notebooks}
        activeNbId={data.activeNb}
        onSelect={id => { selectNotebook(id); setPane('lista'); setNavOpen(false); }}
        onAdd={openNbModal}
        onContextMenu={openCtx}
      />

      {/* MAIN */}
      <main className="main">
        <div className="m-crumb m-only">
          <button className="m-crumb-nb" onClick={() => setNavOpen(true)} aria-label="Escolher caderno">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
            {activNb && <span className="nb-dot" style={{ background: activNb.color }} />}
            <span className="m-crumb-name">{activNb?.name ?? 'Escolher caderno'}</span>
          </button>
          <button className="m-crumb-back" onClick={() => window.history.back()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>
            <span className="m-crumb-name">{activSec?.name ?? 'Páginas'}</span>
          </button>
        </div>
        {/* SECTIONS BAR */}
        {activNb && (
          <SectionsBar
            sections={activNb.sections}
            activeSecId={data.activeSec}
            onSelect={selectSection}
            onAdd={() => setSecModal(true)}
            onContextMenu={openCtx}
          />
        )}

        {/* PAGES + EDITOR */}
        <div className="pages-panel">
          <PagesList
            pages={activSec?.pages ?? []}
            activePageId={data.activePage}
            onSelect={id => { selectPage(id); showPage(); }}
            onAdd={() => { createPage(); showPage(); }}
            onContextMenu={openCtx}
          />
          <div className="editor-wrap">
            <Editor
              page={activPage}
              editorRef={editorRef}
              titleRef={titleRef}
              onFlush={flushEditor}
              onSave={() => { flushEditor(); showToast('Alterações salvas! ✓'); }}
              onAttach={handleAttach}
              onMathOpen={() => setMathModal(true)}
            />
          </div>
        </div>
      </main>
      </>}

      {view === 'caderno' && drawerOpen && (
        <aside className="util-drawer" aria-label="Utilitários de estudo">
          <SimuladoPanel
            key={data.activeSec ?? 'none'}
            variant="drawer"
            data={data}
            preset={{ secIds: data.activeSec ? [data.activeSec] : [], count: 5 }}
            onSave={saveSimulado}
            onFinish={recordQuiz}
            onClose={() => setDrawerOpen(false)}
            onGoToPage={goToPage}
            onSaveAsPage={saveSimuladoAsPage}
          />
        </aside>
      )}

      {saveStatus === 'conflict' && (
        <div className="modal-backdrop" style={{ display: 'flex' }}>
          <div className="modal" role="alertdialog" aria-label="Conflito ao salvar">
            <h3>O caderno mudou em outro lugar</h3>
            <p style={{ fontSize: '13.5px', color: 'var(--muted)', lineHeight: 1.5 }}>
              Suas notas foram alteradas em outra aba ou dispositivo. Recarregar mostra a versão mais recente (o que você mudou aqui depois disso se perde).
              Salvar mesmo assim grava esta versão; a outra fica guardada no histórico.
            </p>
            <div className="modal-actions">
              <button className="btn-sec" onClick={() => location.reload()}>Recarregar</button>
              <button className="btn-primary" onClick={() => forceSave()}>Salvar esta versão</button>
            </div>
          </div>
        </div>
      )}

      {simRun && (
        <SimuladoPanel key={simRun.k} data={data} preset={simRun.preset} autoStart resume={simRun.resume} onSave={saveSimulado} onFinish={recordQuiz}
          onClose={() => setSimRun(null)} onGoToPage={goToPage} onSaveAsPage={saveSimuladoAsPage} />
      )}

      {localImport && (
        <div className="import-banner" role="status">
          <span>Encontramos anotações salvas só neste navegador em {localImport.added} caderno(s): {localImport.names.join(', ')}.</span>
          <button className="btn-primary" onClick={acceptLocalImport}>Trazer para a minha conta</button>
          <button className="btn-sec" onClick={dismissLocalImport}>Agora não</button>
        </div>
      )}

      {/* CONTEXT MENU */}
      {ctx.target && (
        <ContextMenu
          x={ctx.x} y={ctx.y}
          target={ctx.target}
          onClose={closeCtx}
          onRename={openRename}
          onDelete={openDeleteConfirm}
          onExport={handleExport}
          moveLabel={ctxNb ? `Mover para ${groupLabel(otherGroup(groupOf(ctxNb)))}` : undefined}
          onMove={ctxNb ? () => {
            const to = otherGroup(groupOf(ctxNb));
            moveNotebook(ctxNb.id, to);
            showToast(`"${ctxNb.name}" agora está em ${groupLabel(to)}`);
            closeCtx();
          } : undefined}
        />
      )}

      {/* MODAL: Novo Caderno */}
      <Modal
        open={nbModal}
        title="Criar Novo Caderno"
        onClose={() => setNbModal(false)}
        actions={<>
          <button className="btn-sec" onClick={() => setNbModal(false)}>Cancelar</button>
          <button className="btn-primary" onClick={confirmNb}>Criar</button>
        </>}
      >
        <label className="modal-label">Nome do Caderno</label>
        <input
          type="text"
          placeholder="Ex: 1º Semestre, Projetos..."
          value={nbName}
          onChange={e => setNbName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && confirmNb()}
          autoFocus
        />
        <span className="modal-label">Grupo</span>
        <div className="sim-seg nb-group-pick" role="group" aria-label="Grupo do caderno">
          {GROUPS.map(g => (
            <button key={g.id} type="button" className={nbGroup === g.id ? 'active' : ''} aria-pressed={nbGroup === g.id} onClick={() => setNbGroup(g.id)}>{g.label}</button>
          ))}
        </div>
        <label className="modal-label">Cor de Identificação</label>
        <ColorPicker selected={nbColor} onChange={setNbColor} />
      </Modal>

      {/* MODAL: Nova Seção */}
      <Modal
        open={secModal}
        title="Criar Nova Seção"
        onClose={() => setSecModal(false)}
        actions={<>
          <button className="btn-sec" onClick={() => setSecModal(false)}>Cancelar</button>
          <button className="btn-primary" onClick={confirmSec}>Criar</button>
        </>}
      >
        <label className="modal-label">Nome da Seção</label>
        <input
          type="text"
          placeholder="Ex: Cálculo I, Anotações Gerais..."
          value={secName}
          onChange={e => setSecName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && confirmSec()}
          autoFocus
        />
        <label className="modal-label">Cor de Identificação</label>
        <ColorPicker selected={secColor} onChange={setSecColor} />
      </Modal>

      {/* MODAL: Renomear */}
      <Modal
        open={renameModal}
        title="Renomear Item"
        onClose={() => setRenameModal(false)}
        actions={<>
          <button className="btn-sec" onClick={() => setRenameModal(false)}>Cancelar</button>
          <button className="btn-primary" onClick={confirmRename}>Salvar</button>
        </>}
      >
        <label className="modal-label">Novo Nome</label>
        <input
          type="text"
          value={renameVal}
          onChange={e => setRenameVal(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && confirmRename()}
          autoFocus
        />
      </Modal>

      {/* MODAL: Fórmula */}
      <Modal
        open={mathModal}
        title="Inserir Fórmula Matemática"
        onClose={() => setMathModal(false)}
        actions={<>
          <button className="btn-sec" onClick={() => setMathModal(false)}>Cancelar</button>
          <button className="btn-primary" onClick={insertMath}>Inserir Fórmula</button>
        </>}
      >
        <label className="modal-label">Expressão (LaTeX / Unicode)</label>
        <textarea
          rows={3}
          placeholder="Ex: f(x) = \int_a^b x^2 dx ou E = mc²"
          value={mathVal}
          onChange={e => setMathVal(e.target.value)}
          autoFocus
        />
        <span className="modal-label">Pré-visualização:</span>
        <div className="math-preview">{mathVal || 'Escreva a fórmula acima...'}</div>
      </Modal>

      {/* MODAL: Confirmação de Exclusão (Premium) */}
      <Modal
        open={deleteModal}
        title="Excluir Item?"
        onClose={() => setDeleteModal(false)}
        actions={<>
          <button className="btn-sec" onClick={() => setDeleteModal(false)}>Cancelar</button>
          <button className="btn-primary" style={{ background: '#ef4444', borderColor: '#ef4444', boxShadow: 'none' }} onClick={confirmDelete}>Excluir</button>
        </>}
      >
        <p style={{ fontSize: '13.5px', color: 'var(--muted)', lineHeight: '1.5' }}>
          Esta ação é irreversível. O item selecionado e todo o seu conteúdo associado serão permanentemente apagados.
        </p>
      </Modal>

      {/* MODAL: Importar PDF */}
      {importModal && (
        <ImportPDF
          onImport={handleImportPDF}
          onClose={() => setImportModal(false)}
        />
      )}

      {/* TOAST */}
      {toast.msg && (
        <div key={toast.k} className="toast">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
