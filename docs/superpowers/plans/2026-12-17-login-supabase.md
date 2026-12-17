# Login + Supabase Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Garp Note exige e-mail + senha + código TOTP e guarda as notas só no Supabase, trancadas por usuário.

**Architecture:** Estado inteiro do app (`AppData`) em uma linha JSONB por usuário; escrita por RPC com versão otimista; RLS exige dono + AAL2 + e-mail permitido. Next middleware protege `/api/*`.

**Tech Stack:** Next.js 14, React 18, `@supabase/supabase-js`, `@supabase/ssr`, Postgres/RLS.

**Spec:** `docs/superpowers/specs/2026-12-17-login-supabase-design.md`

## Global Constraints
- Projeto Supabase: `jglsvtqpzvooehclahli` (nunca o projeto `anotion`).
- Env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key).
- Textos da interface em português.
- Nenhuma nota em `localStorage`; só `nf_dark` continua lá.

## Review Focus
- Sessão só com senha (AAL1) tentando ler/escrever: banco deve negar.
- Usuário cadastrado que não está em `allowed_users`: banco deve negar tudo.
- Duas abas salvando: a segunda recebe conflito e o app avisa, sem sobrescrever.
- Falha de rede ao salvar: aviso visível e nova tentativa; nada some.
- Conta nova sem `note_state`: app começa vazio (não com os dados de exemplo).

---

### Task 1: Banco (tabelas, RLS, RPC, histórico)
**Files:** migração aplicada via MCP; cópia em `supabase/migrations/20261217_note_state.sql`
**Produces:** tabela `note_state(user_id uuid pk, data jsonb, version int, updated_at timestamptz)`; RPC `save_note_state(p_expected_version int, p_data jsonb) returns int` (nova versão; erro `version_conflict` se diferente); função `is_allowed()`.
- [ ] Aplicar migração.
- [ ] Testar com `set local role authenticated` + `request.jwt.claims`: AAL1 → 0 linhas / insert negado; AAL2 permitido → ok; e-mail fora da lista → negado; versão errada → `version_conflict`.

### Task 2: Cliente Supabase + middleware + headers
**Files:** Create `src/lib/supabase.ts` (`createClient()` browser), `src/middleware.ts`; Modify `next.config.js`, `package.json`.
- [ ] `/api/*` sem sessão AAL2 → 401 JSON.
- [ ] Headers: CSP, X-Frame-Options DENY, HSTS, nosniff, Referrer-Policy, Permissions-Policy.

### Task 3: Tela de login + MFA
**Files:** Create `src/components/AuthGate.tsx` (login, cadastro inicial do TOTP com QR, desafio do código, botão sair via contexto).
- [ ] Sem sessão → login; AAL1 sem fator → cadastrar TOTP; AAL1 com fator → pedir código; AAL2 → renderiza filhos.

### Task 4: `useNoteFlow` no Supabase
**Files:** Modify `src/hooks/useNoteFlow.ts`, `src/app/page.tsx`.
- [ ] Carrega `note_state`; sem linha → estado vazio.
- [ ] `saveData` vira salvamento com debounce (1,2 s) via RPC; status `saving|saved|error|conflict` exposto e mostrado na topbar; retry em erro; aviso em conflito.
- [ ] Salvar ao fechar a aba (`beforeunload`/`visibilitychange`).

### Task 5: Verificação e deploy
- [ ] `npm run build` sem erros.
- [ ] Push do branch `feat/login-supabase` → preview Vercel; env vars configuradas.
- [ ] Estevão cria conta no preview; vincular backup à conta; desligar cadastros; merge.
