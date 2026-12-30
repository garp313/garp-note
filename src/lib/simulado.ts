export interface SourcePage { id: string; title: string; content: string; }

export type QuestionType = 'multipla' | 'curta' | 'lacuna';

export interface Question {
  type: QuestionType;
  prompt: string;
  options?: string[];
  correctIndex?: number;
  answer: string;
  explanation: string;
  sourcePageId: string;
}

export interface AnswerRecord { correct: boolean; given: string; }

const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = (s: string) => s.replace(/&(nbsp|amp|lt|gt|quot|#39);/g, m => ENTITIES[m] ?? m);
const BLOCK = /<\/(p|div|li|h[1-6]|tr|pre|blockquote)>|<br\s*\/?>/gi;

export function htmlToText(html: string): string {
  return decode(html.replace(BLOCK, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function normalizeAnswer(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Texto das páginas, cada uma marcada com [[pagina:ID]] para a IA citar a origem. */
export function pagesToText(pages: SourcePage[], maxChars = 200_000): string {
  let out = '';
  for (const p of pages) {
    const block = `[[pagina:${p.id}]] ${p.title}\n${htmlToText(p.content)}\n\n`;
    if (out.length + block.length > maxChars) break;
    out += block;
  }
  return out.trim();
}

// termos marcados: <b>, <strong> ou trechos com cor de fundo (marca-texto)
const MARKED = /<(b|strong)\b[^>]*>([\s\S]*?)<\/\1>|<span\b[^>]*background-color[^>]*>([\s\S]*?)<\/span>/gi;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Perguntas de completar a partir do que está em negrito ou marca-texto. */
export function buildClozeQuestions(pages: SourcePage[], keywords: string[], count: number): Question[] {
  const kws = keywords.map(normalizeAnswer).filter(Boolean);
  const all: Question[] = [];
  const seen = new Set<string>();

  for (const page of pages) {
    const blocks = page.content.split(BLOCK);
    for (const block of blocks) {
      if (!block) continue;
      const sentenceText = htmlToText(block);
      if (sentenceText.length < 15) continue;
      MARKED.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = MARKED.exec(block))) {
        const term = htmlToText(m[2] ?? m[3] ?? '');
        if (term.length < 2 || term.length > 60 || term.length > sentenceText.length * 0.7) continue;
        const idx = sentenceText.indexOf(term);
        if (idx < 0) continue;
        const key = normalizeAnswer(term) + '|' + page.id;
        if (seen.has(key)) continue;
        if (kws.length && !kws.some(k => normalizeAnswer(sentenceText).includes(k))) continue;
        seen.add(key);
        const blank = '_'.repeat(Math.max(5, Math.min(term.length, 14)));
        all.push({
          type: 'lacuna',
          prompt: sentenceText.slice(0, idx) + blank + sentenceText.slice(idx + term.length),
          answer: term,
          explanation: `Trecho original: "${sentenceText}"`,
          sourcePageId: page.id,
        });
      }
    }
  }
  return shuffle(all).slice(0, Math.max(0, count));
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Página de revisão do simulado, para salvar no caderno. */
export function simuladoToHtml(questions: Question[], answers: AnswerRecord[], title: string): string {
  const score = answers.filter(a => a.correct).length;
  const items = questions.map((q, i) => {
    const a = answers[i];
    const mark = a?.correct ? '✅' : '❌';
    const opts = q.options?.length
      ? `<ul>${q.options.map((o, j) => `<li>${j === q.correctIndex ? '<b>' + esc(o) + '</b>' : esc(o)}</li>`).join('')}</ul>`
      : '';
    return `<p><b>${i + 1}. ${esc(q.prompt)}</b></p>${opts}` +
      `<p>${mark} Sua resposta: ${esc(a?.given || '—')}</p>` +
      `<p>Resposta: <b>${esc(q.answer)}</b></p>` +
      (q.explanation ? `<p><i>${esc(q.explanation)}</i></p>` : '') + '<hr>';
  }).join('');
  return `<h2>${esc(title)}</h2><p>Nota: <b>${score} de ${questions.length}</b></p><hr>${items}`;
}

const unesc = (s: string) => decode(s.replace(/<[^>]+>/g, '')).trim();

/** Caminho de volta de simuladoToHtml. A página de origem de cada questão não fica no HTML. */
export function parseSimuladoHtml(html: string): { date: string; questions: Question[]; answers: AnswerRecord[] } | null {
  const head = /^\s*<h2[^>]*>Simulado (\d{2}\/\d{2}\/\d{4})\b/.exec(html);
  if (!head) return null;
  const questions: Question[] = [];
  const answers: AnswerRecord[] = [];
  for (const part of html.split(/<hr[^>]*>/i).slice(1)) {
    const prompt = /<p[^>]*><b>\s*\d+\.\s*([\s\S]*?)<\/b><\/p>/.exec(part);
    const given = /<p[^>]*>\s*(✅|❌) Sua resposta: ([\s\S]*?)<\/p>/.exec(part);
    const answer = /<p[^>]*>Resposta: <b>([\s\S]*?)<\/b><\/p>/.exec(part);
    if (!prompt || !given || !answer) { if (unesc(part)) return null; continue; }
    const lis = Array.from(part.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g), m => m[1]);
    const correctIndex = lis.findIndex(li => /^\s*<b>/.test(li));
    const text = unesc(prompt[1]);
    const expl = /<p[^>]*><i>([\s\S]*?)<\/i><\/p>/.exec(part);
    questions.push({
      type: correctIndex >= 0 ? 'multipla' : /_{5,}/.test(text) ? 'lacuna' : 'curta',
      prompt: text,
      ...(correctIndex >= 0 ? { options: lis.map(unesc), correctIndex } : {}),
      answer: unesc(answer[1]),
      explanation: expl ? unesc(expl[1]) : '',
      sourcePageId: '',
    });
    const g = unesc(given[2]);
    answers.push({ correct: given[1] === '✅', given: g === '—' ? '' : g });
  }
  return questions.length ? { date: head[1], questions, answers } : null;
}
