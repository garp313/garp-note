# Login e armazenamento seguro no Supabase — design

Data: 2026-12-17 · Aprovado pelo Estevão no chat.

## Intenção
O Garp Note guarda tudo no `localStorage` de um único navegador e o site
(garp-note.vercel.app) é público. O Estevão quer abrir o caderno de qualquer
lugar, com e-mail + senha, e que só ele veja o que escreveu (consultas SQL e
notas de trabalho), com o máximo de proteção.

## Objetivos
- Tela de login (e-mail + senha) antes de qualquer conteúdo.
- Verificação em duas etapas (TOTP, app autenticador) obrigatória.
- Notas salvas só no Supabase (projeto `garp-note`, ref `jglsvtqpzvooehclahli`),
  trancadas por usuário via RLS e exigindo sessão AAL2 (senha + código).
- Só a conta dele existe: UI sem cadastro aberto + lista de usuários
  permitidos no banco + cadastros desligados no Supabase depois da conta criada.
- Rota `/api/import-pdf` (usa ANTHROPIC_API_KEY, hoje aberta) exige login AAL2.
- Salvamento automático com aviso visível de falha; histórico de versões no banco.
- Botão "Sair"; nada de notas guardadas no navegador.
- As 41 páginas já salvas em `garp_note_backup` passam a ser o estado inicial da conta dele.

## Não-objetivos
- Modo offline, várias contas, compartilhamento, reescrever o editor.

## Anti-objetivos
- Perder qualquer nota (migração ou conflito entre abas).
- Qualquer caminho em que a chave pública do app leia dados sem login AAL2.

## Abordagens consideradas
1. **Estado inteiro em uma linha JSONB por usuário** (escolhida): mantém o
   `useNoteFlow` quase igual (ele já manipula a árvore inteira), salva com
   debounce, controle de versão otimista contra sobrescrita entre abas,
   histórico por trigger. Menor risco de regressão.
2. Uma linha por caderno/seção/página: buscas no banco melhores, mas exige
   reescrever toda a lógica de estado e navegação. Fica para depois.
3. Proteção só no Vercel (senha de deploy): não resolve onde os dados ficam e é recurso pago.

## Como (decisões)
- `@supabase/supabase-js` + `@supabase/ssr` (cookies) e `middleware.ts` do
  Next que bloqueia `/api/*` sem sessão AAL2.
- Tabelas: `allowed_users(email)`, `note_state(user_id pk, data jsonb, version int, updated_at)`,
  `note_state_history(id, user_id, data, version, saved_at)` (trigger guarda a versão anterior; mantém as 100 mais recentes).
- RLS: dono = `auth.uid()`, `auth.jwt()->>'aal' = 'aal2'` e e-mail em `allowed_users`.
- Escrita via função `save_note_state(expected_version, data)` (security invoker) que falha em conflito de versão.
- Cabeçalhos de segurança no `next.config.js` (CSP, frame-ancestors none, HSTS, nosniff, Referrer-Policy, Permissions-Policy).
- Tema escuro continua no navegador (não é dado sensível).
