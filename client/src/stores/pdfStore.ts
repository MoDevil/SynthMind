import { create } from 'zustand';
import { PDF } from '../types';

interface QuizState {
  selectedAnswers: Record<string, string>;
  showResults: boolean;
  questionCount: number;
}

interface PDFState {
  pdfs: PDF[];
  currentPDF: PDF | null;
  isLoading: boolean;
  uploadProgress: number;
  searchQuery: string;
  quizState: Record<string, QuizState>;
  setPDFs: (pdfs: PDF[]) => void;
  setCurrentPDF: (pdf: PDF | null) => void;
  addPDF: (pdf: PDF) => void;
  removePDF: (id: string) => void;
  updatePDF: (id: string, updates: Partial<PDF>) => void;
  setLoading: (loading: boolean) => void;
  setUploadProgress: (progress: number) => void;
  setSearchQuery: (query: string) => void;
  setQuizState: (pdfId: string, state: QuizState) => void;
  clearQuizState: (pdfId: string) => void;
}

export const usePDFStore = create<PDFState>((set) => ({
  pdfs: [],
  currentPDF: null,
  isLoading: false,
  uploadProgress: 0,
  searchQuery: '',
  quizState: {},

  setPDFs: (pdfs) => set({ pdfs }),
  setCurrentPDF: (pdf) => set({ currentPDF: pdf }),
  addPDF: (pdf) => set((state) => ({ pdfs: [pdf, ...state.pdfs] })),
  removePDF: (id) => set((state) => ({ pdfs: state.pdfs.filter((p) => p._id !== id) })),
  updatePDF: (id, updates) =>
    set((state) => ({
      pdfs: state.pdfs.map((p) => (p._id === id ? { ...p, ...updates } : p)),
      currentPDF: state.currentPDF?._id === id ? { ...state.currentPDF, ...updates } : state.currentPDF,
    })),
  setLoading: (isLoading) => set({ isLoading }),
  setUploadProgress: (uploadProgress) => set({ uploadProgress }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setQuizState: (pdfId, state) =>
    set((prev) => ({ quizState: { ...prev.quizState, [pdfId]: state } })),
  clearQuizState: (pdfId) =>
    set((prev) => {
      const { [pdfId]: _, ...rest } = prev.quizState;
      return { quizState: rest };
    }),
}));
