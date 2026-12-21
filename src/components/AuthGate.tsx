'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getSupabase } from '@/lib/supabase';

type Stage = 'loading' | 'signedOut' | 'recover' | 'notAllowed' | 'ready' | 'misconfigured';

interface AuthCtx { userId: string; signOut: () => Promise<void>; }
const AuthContext = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthGate');
  return ctx;
};

// Conta única do dono: o e-mail fica fixo e a tela pede só a palavra-chave.
const OWNER_EMAIL = process.env.NEXT_PUBLIC_OWNER_EMAIL ?? '';

export function AuthGate({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<Stage>('loading');
  const [userId, setUserId] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newPass2, setNewPass2] = useState('');

  const evaluate = useCallback(async () => {
    let supabase;
    try { supabase = getSupabase(); } catch { setStage('misconfigured'); return; }
    if (!OWNER_EMAIL) { setStage('misconfigured'); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setUserId(null); setStage('signedOut'); return; }
    setUserId(user.id);
    if (new URLSearchParams(window.location.search).get('recuperar') === '1') { setStage('recover'); return; }
    const { data: allowed } = await supabase.rpc('is_allowed');
    setStage(allowed === true ? 'ready' : 'notAllowed');
  }, []);

  useEffect(() => {
    try { if (localStorage.getItem('nf_dark') === '1') document.documentElement.classList.add('dark'); } catch {}
    evaluate();
    let sub: { unsubscribe: () => void } | undefined;
    try {
      sub = getSupabase().auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') { setUserId(null); setStage('signedOut'); }
      }).data.subscription;
    } catch {}
    return () => sub?.unsubscribe();
  }, [evaluate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.signInWithPassword({ email: OWNER_EMAIL, password: passphrase });
      if (err) {
        setError(err.status === 429 ? 'Muitas tentativas. Espere alguns minutos e tente de novo.' : 'Palavra-chave incorreta.');
        return;
      }
      setPassphrase('');
      await evaluate();
    } finally { setBusy(false); }
  };

  const forgot = async () => {
    setError(''); setInfo(''); setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.resetPasswordForEmail(OWNER_EMAIL, {
        redirectTo: `${window.location.origin}/?recuperar=1`,
      });
      if (err) { setError(err.status === 429 ? 'Muitas tentativas. Espere alguns minutos.' : 'Não foi possível enviar o e-mail de recuperação.'); return; }
      setInfo('Enviamos um link para o seu e-mail. Abra o link neste mesmo navegador e defina a nova palavra-chave.');
    } finally { setBusy(false); }
  };

  const saveNewPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPass.length < 12) { setError('Use pelo menos 12 caracteres (de preferência uma frase com 4 ou mais palavras).'); return; }
    if (newPass !== newPass2) { setError('As duas palavras-chave não são iguais.'); return; }
    setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.updateUser({ password: newPass });
      if (err) { setError('Não foi possível salvar. Peça um novo link de recuperação.'); return; }
      setNewPass(''); setNewPass2('');
      window.history.replaceState(null, '', '/');
      setInfo('Palavra-chave alterada.');
      await evaluate();
    } finally { setBusy(false); }
  };

  const signOut = useCallback(async () => {
    await getSupabase().auth.signOut({ scope: 'local' });
    setPassphrase('');
    setStage('signedOut');
  }, []);

  if (stage === 'ready' && userId) {
    return <AuthContext.Provider value={{ userId, signOut }}>{children}</AuthContext.Provider>;
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-logo">Cadernin do Estevão</div>

        {stage === 'loading' && <p className="auth-muted">Verificando acesso…</p>}

        {stage === 'misconfigured' && <p className="auth-error">O app não está configurado para login. Verifique as variáveis do Supabase no Vercel.</p>}

        {stage === 'signedOut' && (
          <form onSubmit={submit} className="auth-form">
            <h2>Entrar</h2>
            {/* campo de usuário oculto ajuda o gerenciador de senhas a salvar a palavra-chave */}
            <input type="text" name="username" autoComplete="username" value={OWNER_EMAIL} readOnly hidden />
            <label className="modal-label" htmlFor="auth-pass">Palavra-chave</label>
            <input id="auth-pass" type={show ? 'text' : 'password'} autoComplete="current-password" required autoFocus value={passphrase} onChange={e => setPassphrase(e.target.value)} />
            <label className="auth-muted" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} style={{ width: 'auto' }} /> Mostrar
            </label>
            <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Aguarde…' : 'Entrar'}</button>
            <button type="button" className="btn-sec" onClick={forgot} disabled={busy}>Definir nova palavra-chave</button>
          </form>
        )}

        {stage === 'recover' && (
          <form onSubmit={saveNewPass} className="auth-form">
            <h2>Nova palavra-chave</h2>
            <input type="text" name="username" autoComplete="username" value={OWNER_EMAIL} readOnly hidden />
            <label className="modal-label" htmlFor="np1">Nova palavra-chave</label>
            <input id="np1" type="password" autoComplete="new-password" required autoFocus value={newPass} onChange={e => setNewPass(e.target.value)} />
            <label className="modal-label" htmlFor="np2">Repita</label>
            <input id="np2" type="password" autoComplete="new-password" required value={newPass2} onChange={e => setNewPass2(e.target.value)} />
            <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
          </form>
        )}

        {stage === 'notAllowed' && (
          <div className="auth-form">
            <h2>Acesso não liberado</h2>
            <p className="auth-muted">Esta conta não tem permissão para abrir o caderno.</p>
            <button className="btn-sec" onClick={signOut}>Sair</button>
          </div>
        )}

        {error && <p className="auth-error" role="alert">{error}</p>}
        {info && <p className="auth-info">{info}</p>}
      </div>
    </div>
  );
}
