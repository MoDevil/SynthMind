import { useState, useEffect } from 'react';
import { Brain, Loader2, RefreshCw, CheckCircle, XCircle, HelpCircle } from 'lucide-react';
import { aiApi } from '../../services/api';
import { useToast } from '../Toast';
import { QuizQuestion, PDF } from '../../types';
import { usePDFStore } from '../../stores/pdfStore';

const QUESTION_COUNTS = [5, 10, 15, 20];

interface QuizPanelProps {
  pdfId: string;
  pdf: PDF;
  onCacheUpdate: (key: string, value: string) => void;
}

export function QuizPanel({ pdfId, pdf, onCacheUpdate }: QuizPanelProps) {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);

  const quizState = usePDFStore((s) => s.quizState[pdfId]);
  const setQuizState = usePDFStore((s) => s.setQuizState);

  const selectedAnswers = quizState?.selectedAnswers ?? {};
  const showResults = quizState?.showResults ?? false;
  const questionCount = quizState?.questionCount ?? 5;

  const { toast } = useToast();

  const persist = (overrides: Partial<typeof quizState>) => {
    setQuizState(pdfId, {
      selectedAnswers,
      showResults,
      questionCount,
      ...overrides,
    });
  };

  // Auto-load cached quiz
  useEffect(() => {
    if (pdf.cachedQuizQuestions && !generated) {
      try {
        const parsed = JSON.parse(pdf.cachedQuizQuestions) as QuizQuestion[];
        if (parsed.length > 0) {
          setQuestions(parsed);
          setGenerated(true);
        }
      } catch {
        // Invalid cache
      }
    }
  }, [pdf.cachedQuizQuestions, generated]);

  const generate = async () => {
    setLoading(true);
    setQuestions([]);
    persist({ selectedAnswers: {}, showResults: false });
    try {
      const res = await aiApi.generateQuiz(pdfId, questionCount);
      setQuestions(res.data.data.questions);
      onCacheUpdate('cachedQuizQuestions', JSON.stringify(res.data.data.questions));
      setGenerated(true);
    } catch (err: any) {
      toast(err.response?.data?.message || 'Quiz generation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const selectAnswer = (questionId: string, option: string) => {
    if (showResults) return;
    persist({ selectedAnswers: { ...selectedAnswers, [questionId]: option } });
  };

  const score = showResults
    ? questions.filter((q) => selectedAnswers[q.id] === q.correctAnswer).length
    : 0;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-800">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-pink-400" />
          <span className="text-sm font-medium text-white">Practice Quiz</span>
        </div>
        {generated && (
          <button onClick={generate} disabled={loading} className="btn-ghost py-1 px-2 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Regenerate
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!generated && !loading && (
          <div className="flex flex-col items-center justify-center h-full py-10 text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-pink-900/30 border border-pink-800/50 flex items-center justify-center mb-4">
              <Brain className="w-7 h-7 text-pink-400" />
            </div>
            <p className="text-white font-medium text-sm mb-1">Test your knowledge</p>
            <p className="text-surface-400 text-xs mb-4 leading-relaxed">
              Generate practice questions from this PDF to check your understanding
            </p>
            <div className="flex items-center gap-2 mb-5">
              <span className="text-xs text-surface-400">Questions:</span>
              {QUESTION_COUNTS.map((n) => (
                <button
                  key={n}
                  onClick={() => persist({ questionCount: n })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all
                    ${questionCount === n
                      ? 'bg-pink-600 text-white'
                      : 'bg-surface-800 text-surface-300 hover:bg-surface-700 border border-surface-700'
                    }`}
                >
                  {n}
                </button>
              ))}
            </div>
            <button onClick={generate} className="btn-primary">
              <Brain className="w-4 h-4" />
              Generate {questionCount} Questions
            </button>
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <Loader2 className="w-8 h-8 text-pink-400 animate-spin" />
            <p className="text-surface-400 text-sm">Creating practice questions...</p>
          </div>
        )}

        {generated && questions.length > 0 && (
          <>
            {showResults && (
              <div className={`card p-4 text-center ${score === questions.length ? 'border-green-500/50' : score >= questions.length / 2 ? 'border-yellow-500/50' : 'border-red-500/50'}`}>
                <p className="text-2xl font-bold text-white">{score}/{questions.length}</p>
                <p className="text-surface-400 text-sm mt-1">
                  {score === questions.length ? 'Perfect score!' : score >= questions.length / 2 ? 'Good effort!' : 'Keep studying!'}
                </p>
              </div>
            )}

            {questions.map((q, i) => {
              const selected = selectedAnswers[q.id];
              const isCorrect = selected === q.correctAnswer;
              const answered = selected !== undefined;

              return (
                <div key={q.id} className="card p-4 space-y-3">
                  <p className="text-sm font-medium text-white">
                    {i + 1}. {q.question}
                  </p>
                  <div className="space-y-1.5">
                    {q.options.map((opt) => {
                      const letter = opt.charAt(0);
                      const isSelected = selected === letter;
                      const isRightAnswer = showResults && letter === q.correctAnswer;
                      const isWrongAnswer = showResults && isSelected && !isCorrect;

                      return (
                        <button
                          key={opt}
                          onClick={() => selectAnswer(q.id, letter)}
                          className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-all duration-200
                            ${isSelected && !showResults ? 'bg-brand-600/30 border border-brand-500/50 text-white' : ''}
                            ${!isSelected && !showResults ? 'bg-surface-800/50 border border-surface-700 text-surface-300 hover:border-surface-500' : ''}
                            ${isRightAnswer ? 'bg-green-900/30 border border-green-500/50 text-green-300' : ''}
                            ${isWrongAnswer ? 'bg-red-900/30 border border-red-500/50 text-red-300' : ''}
                            ${showResults && !isSelected && !isRightAnswer ? 'opacity-60' : ''}
                          `}
                        >
                          <span className="flex items-center gap-2">
                            {showResults && isRightAnswer && <CheckCircle className="w-4 h-4 text-green-400 shrink-0" />}
                            {showResults && isWrongAnswer && <XCircle className="w-4 h-4 text-red-400 shrink-0" />}
                            {!showResults && <HelpCircle className="w-4 h-4 text-surface-500 shrink-0" />}
                            {opt}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {showResults && answered && (
                    <div className={`text-xs p-3 rounded-lg ${isCorrect ? 'bg-green-900/20 text-green-300' : 'bg-surface-800/50 text-surface-300'}`}>
                      {isCorrect ? '✓ ' : '✗ '}
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}

            {!showResults && Object.keys(selectedAnswers).length === questions.length && (
              <button onClick={() => persist({ showResults: true })} className="btn-primary w-full justify-center">
                <CheckCircle className="w-4 h-4" />
                Show Results
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
