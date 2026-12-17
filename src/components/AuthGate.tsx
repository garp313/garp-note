'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getSupabase } from '@/lib/supabase';

type Stage = 'loading' | 'signedOut' | 'enroll' | 'challenge' | 'notAllowed' | 'ready' | 'misconfigured';

interface AuthCtx { userId: string; email: string; signOut: () => Promise<void>; }
const AuthContext = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthGate');
  return ctx;
};

const ALLOW_SIGNUP = process.env.NEXT_PUBLIC_ALLOW_SIGNUP === 'true';

export function AuthGate({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<Stage>('loading');
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<{ svg: string; secret: string } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const evaluate = useCallback(async () => {
    let supabase;
    try { supabase = getSupabase(); } catch { setStage('misconfigured'); return; }
    const { data: { user: u } } = await supabase.auth.getUser();
    if (!u) { setUser(null); setStage('signedOut'); return; }
    setUser({ id: u.id, email: u.email ?? '' });

    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== 'aal2') {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verified = factors?.totp?.find(f => f.status === 'verified');
      if (verified) { setFactorId(verified.id); setStage('challenge'); }
      else { setStage('enroll'); }
      return;
    }
    const { data: allowed } = await supabase.rpc('is_allowed');
    setStage(allowed === true ? 'ready' : 'notAllowed');
  }, []);

  useEffect(() => {
    try { if (localStorage.getItem('nf_dark') === '1') document.documentElement.classList.add('dark'); } catch {}
    evaluate();
    let sub: { unsubscribe: () => void } | undefined;
    try {
      sub = getSupabase().auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT' || event === 'MFA_CHALLENGE_VERIFIED') evaluate();
      }).data.subscription;
    } catch {}
    return () => sub?.unsubscribe();
  }, [evaluate]);

  // Prepara o cadastro do app autenticador (remove tentativas antigas não concluídas)
  useEffect(() => {
    if (stage !== 'enroll' || qr) return;
    (async () => {
      const supabase = getSupabase();
      const { data: factors } = await supabase.auth.mfa.listFactors();
      for (const f of factors?.all ?? []) {
        if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Garp Note' });
      if (err || !data) { setError('Não foi possível iniciar a verificação em duas etapas. Recarregue a página.'); return; }
      setFactorId(data.id);
      setQr({ svg: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, [stage, qr]);

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setInfo(''); setBusy(true);
    const supabase = getSupabase();
    try {
      if (mode === 'signup') {
        if (password.length < 12) { setError('Use uma senha com pelo menos 12 caracteres.'); return; }
        const { data, error: err } = await supabase.auth.signUp({ email, password });
        if (err) { setError('Não foi possível criar a conta.'); return; }
        if (!data.session) { setInfo('Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.'); setMode('login'); return; }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) { setError('E-mail ou senha incorretos.'); return; }
      }
      setPassword('');
      await evaluate();
    } finally { setBusy(false); }
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    setError(''); setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
      if (err) { setError('Código inválido ou expirado. Tente o código atual do app.'); return; }
      setCode(''); setQr(null);
      await evaluate();
    } finally { setBusy(false); }
  };

  const signOut = useCallback(async () => {
    await getSupabase().auth.signOut({ scope: 'local' });
    setQr(null); setFactorId(null); setCode(''); setPassword('');
    setStage('signedOut');
  }, []);

  if (stage === 'ready' && user) {
    return <AuthContext.Provider value={{ userId: user.id, email: user.email, signOut }}>{children}</AuthContext.Provider>;
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-logo">Cadernin do Estevão</div>

        {stage === 'loading' && <p className="auth-muted">Verificando acesso…</p>}

        {stage === 'misconfigured' && <p className="auth-error">O app não está configurado para login. Verifique as variáveis do Supabase no Vercel.</p>}

        {stage === 'signedOut' && (
          <form onSubmit={submitPassword} className="auth-form">
            <h2>{mode === 'login' ? 'Entrar' : 'Criar conta'}</h2>
            <label className="modal-label" htmlFor="auth-email">E-mail</label>
            <input id="auth-email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
            <label className="modal-label" htmlFor="auth-pass">Senha</label>
            <input id="auth-pass" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required value={password} onChange={e => setPassword(e.target.value)} />
            <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
            {ALLOW_SIGNUP && (
              <button type="button" className="auth-link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); }}>
                {mode === 'login' ? 'Primeiro acesso? Criar conta' : 'Já tenho conta'}
              </button>
            )}
          </form>
        )}

        {stage === 'enroll' && (
          <form onSubmit={submitCode} className="auth-form">
            <h2>Ativar verificação em duas etapas</h2>
            <p className="auth-muted">Escaneie o QR code com um app autenticador (Google Authenticator, Microsoft Authenticator, Authy…) e digite o código de 6 dígitos.</p>
            {qr ? (
              <>
                <img className="auth-qr" src={qr.svg} alt="QR code para o app autenticador" />
                <p className="auth-muted auth-secret">Ou digite a chave: <code>{qr.secret}</code></p>
              </>
            ) : <p className="auth-muted">Gerando QR code…</p>}
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" required value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
            <button className="btn-primary" type="submit" disabled={busy || !qr}>{busy ? 'Verificando…' : 'Ativar'}</button>
            <button type="button" className="auth-link" onClick={signOut}>Sair</button>
          </form>
        )}

        {stage === 'challenge' && (
          <form onSubmit={submitCode} className="auth-form">
            <h2>Código de verificação</h2>
            <p className="auth-muted">Digite o código de 6 dígitos do seu app autenticador.</p>
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" required autoFocus value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
            <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Verificando…' : 'Confirmar'}</button>
            <button type="button" className="auth-link" onClick={signOut}>Sair</button>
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
