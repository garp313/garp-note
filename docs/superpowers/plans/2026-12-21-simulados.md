# Simulados + importação local — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gerar simulados (IA Gemini ou lacunas) a partir dos cadernos e trazer notas antigas do navegador para a conta.
**Architecture:** Funções puras em `src/lib/` (mescla, extração de texto, lacunas, correção) testadas com `node --test`; rota `/api/simulado` chama o Gemini com saída JSON; componente `SimuladoPanel`.
**Tech Stack:** Next.js 14, Gemini REST `generateContent` (responseSchema), node:test via tsx.
**Spec:** `docs/superpowers/specs/2026-12-21-simulados-design.md`

## Global Constraints
- Textos em português. `GEMINI_API_KEY` só no servidor. Modelo padrão `gemini-2.5-flash`.
- Máx. 200.000 caracteres de conteúdo por simulado; máx. 20 questões.

## Review Focus
- Cadernos de casa com ids iguais aos do trabalho (dados de exemplo `nb1`, `p1`) mas conteúdo diferente: viram cópias, nada é sobrescrito.
- Navegador do trabalho (conteúdo idêntico ao da conta): nenhum aviso de importação.
- Gemini devolve JSON inválido / sem chave / 429: mensagem clara, sem travar a tela.
- Seção sem negrito/marca-texto no modo lacunas: aviso "nenhum termo marcado".
- Resposta de lacuna com acento/maiúscula diferente conta como certa.

### Task 1: `src/lib/importLocal.ts` — `mergeLocalData(account: AppData, local: AppData): { merged: AppData; added: number }` + testes
### Task 2: `src/lib/simulado.ts` — `pagesToText`, `buildClozeQuestions(pages, keywords, count)`, `normalizeAnswer`, `simuladoToHtml` + testes
### Task 3: `src/app/api/simulado/route.ts` — POST `{ content, keywords, count, types }` → `{ questions }`
### Task 4: `src/components/SimuladoPanel.tsx` + botão na topbar + banner de importação em `page.tsx`/`useNoteFlow`
### Task 5: build, push, preview, verificação manual no navegador
