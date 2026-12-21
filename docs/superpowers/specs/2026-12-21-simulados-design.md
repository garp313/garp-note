# Simulados + importação de notas locais — design

Data: 2026-12-21 · Aprovado pelo Estevão no chat.

## Intenção
O Estevão usa o Garp Note em casa para estudar (faculdade) e quer gerar
simulados a partir do que escreveu, focando em palavras-chave. Não quer
pagar tokens: usar o nível gratuito da API do Gemini (Google AI Studio).
As notas de casa estão no localStorage do navegador de casa e não podem
sumir quando o login for publicado.

## Objetivos
1. **Importar notas do navegador**: depois do login, se o navegador tiver
   `noteflow_v2` com cadernos que não estão na conta, mostrar um aviso
   "Trazer N cadernos deste navegador para a sua conta". Mesclar sem perder
   nada (ids repetidos com conteúdo diferente viram cópias com ids novos).
   O localStorage não é apagado (fica como backup).
2. **Simulado**: botão "Simulado" na barra de cima → tela com:
   seleção de cadernos/seções, palavras-chave (opcional), quantidade
   (5/10/20), modo **IA (Gemini)** ou **Lacunas (sem IA)**.
   - IA: múltipla escolha (4 alternativas) e respostas curtas, cada uma com
     explicação e página de origem.
   - Lacunas: frases com termos em negrito ou marca-texto viram questões de
     completar; correção sem diferenciar maiúsculas/acentos.
   - Uma questão por vez; no fim nota, revisão com link para a página de
     origem e "Salvar como página" (seção "Simulados" do caderno escolhido).
   - Resposta curta: mostra a resposta esperada e o próprio Estevão marca
     se acertou.

## Não-objetivos
Histórico/estatísticas de erros ao longo do tempo (fica para depois);
chat livre com os cadernos.

## Restrições
- Só o texto dos cadernos marcados vai para o Gemini (notas de trabalho
  não saem sem ser escolhidas). No plano gratuito o Google pode usar o
  conteúdo para melhorar produtos — aviso visível na tela.
- `GEMINI_API_KEY` só no servidor (rota `/api/simulado`, protegida pelo
  middleware de login). Modelo configurável por `GEMINI_MODEL`
  (padrão `gemini-2.5-flash`).

## Abordagens
- A (IA) + B (lacunas) — escolhida: IA sem custo no nível gratuito, lacunas
  como modo offline.
- Só lacunas: grátis, mas só gera perguntas de completar.
- Anthropic: rejeitada por custo (exige créditos pagos).
