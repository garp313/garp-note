import type { AnswerRecord, Question } from '@/lib/simulado';

export interface Page {
  id: string;
  title: string;
  content: string;
  date: string;
}

export interface Section {
  id: string;
  name: string;
  color: string;
  pages: Page[];
}

export type NotebookGroup = 'estudo' | 'trabalho';

export interface Notebook {
  id: string;
  name: string;
  color: string;
  group?: NotebookGroup;
  sections: Section[];
}

export interface QuizAttempt {
  at: string;        // ISO
  pageId: string;
  correct: boolean;
  simId?: string;    // simulado guardado de onde veio
}

export interface SavedSimulado {
  id: string;
  createdAt: string;            // ISO
  mode: 'ia' | 'lacunas';
  title: string;                // cadernos de onde saiu
  keywords: string;
  secIds: string[];
  questions: Question[];
  progress: AnswerRecord[] | null;   // tentativa em andamento
  answers: AnswerRecord[] | null;    // última tentativa concluída
  results: { at: string; score: number; total: number }[];
}

export interface AppData {
  notebooks: Notebook[];
  quizHistory?: QuizAttempt[];
  simulados?: SavedSimulado[];
  activeNb: string | null;
  activeSec: string | null;
  activePage: string | null;
}

export interface ContextTarget {
  type: 'nb' | 'sec' | 'page';
  id: string;
}
