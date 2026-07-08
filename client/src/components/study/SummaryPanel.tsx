import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { FileText, Loader2, RefreshCw, Maximize2, Minimize2 } from 'lucide-react';
import { aiApi } from '../../services/api';
import { useToast } from '../Toast';
import { SummaryType, PDF } from '../../types';

interface SummaryPanelProps {
  pdfId: string;
  pdf: PDF;
  onCacheUpdate: (key: string, value: string) => void;
}

const SUMMARY_TYPES: { type: SummaryType; label: string; desc: string }[] = [
  { type: 'short', label: 'Short', desc: '3-5 sentences' },
  { type: 'detailed', label: 'Detailed', desc: 'In-depth analysis' },
  { type: 'bullet', label: 'Bullet Points', desc: 'Structured list' },
];

const cacheKey: Record<SummaryType, keyof PDF> = {
  short: 'cachedSummaryShort',
  detailed: 'cachedSummaryDetailed',
  bullet: 'cachedSummaryBullet',
};

export function SummaryPanel({ pdfId, pdf, onCacheUpdate }: SummaryPanelProps) {
  const [summaryType, setSummaryType] = useState<SummaryType>('detailed');
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const { toast } = useToast();

  // Load cached summary on mount and type change
  useEffect(() => {
    const cached = pdf[cacheKey[summaryType]] as string | undefined;
    if (cached) {
      setSummary(cached);
    } else {
      setSummary('');
    }
  }, [summaryType, pdf]);

  const generate = async () => {
    setLoading(true);
    setSummary('');
    try {
      const res = await aiApi.summarize(pdfId, summaryType);
      const content = res.data.data.summary;
      setSummary(content);
      onCacheUpdate(cacheKey[summaryType] as string, content);
    } catch (err: any) {
      toast(err.response?.data?.message || 'Summary generation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const renderSummary = (text: string) => (
    <div className="prose prose-sm prose-invert max-w-none">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {text}
      </ReactMarkdown>
    </div>
  );

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-800">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-purple-400" />
          <span className="text-sm font-medium text-white">Summary</span>
        </div>
        {summary && !loading && (
          <button
            onClick={() => setFullscreen(true)}
            className="btn-ghost py-1 px-2"
            title="Open fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-4 flex-1 overflow-y-auto">
        {/* Type selector */}
        <div className="grid grid-cols-3 gap-2">
          {SUMMARY_TYPES.map(({ type, label, desc }) => (
            <button
              key={type}
              onClick={() => setSummaryType(type)}
              className={`p-3 rounded-xl border text-left transition-all duration-200
                ${summaryType === type
                  ? 'border-brand-500 bg-brand-900/30 text-white'
                  : 'border-surface-700 bg-surface-800/50 text-surface-300 hover:border-surface-600'
                }`}
            >
              <div className="text-sm font-medium">{label}</div>
              <div className="text-xs text-surface-400 mt-0.5">{desc}</div>
            </button>
          ))}
        </div>

        <button onClick={generate} disabled={loading} className="btn-primary w-full justify-center">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {loading ? 'Generating...' : summary ? 'Regenerate' : 'Generate Summary'}
        </button>

        {loading && (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
            <p className="text-surface-400 text-sm">Analyzing document...</p>
          </div>
        )}

        {summary && !loading && (
          <div className="card p-5 animate-fade-in">
            {renderSummary(summary)}
          </div>
        )}

        {!summary && !loading && (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <FileText className="w-10 h-10 text-surface-600 mb-3" />
            <p className="text-surface-400 text-sm">Select a summary type and generate</p>
          </div>
        )}
      </div>

      {/* Fullscreen overlay */}
      {fullscreen && summary && (
        <div className="fixed inset-0 z-50 bg-surface-950 flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-surface-800 bg-surface-950/90 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-purple-400" />
              <span className="text-sm font-medium text-white">Summary — Fullscreen</span>
            </div>
            <button onClick={() => setFullscreen(false)} className="btn-ghost py-1.5 px-3">
              <Minimize2 className="w-4 h-4" />
              Exit
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-8 max-w-3xl mx-auto w-full">
            <div className="prose prose-lg prose-invert max-w-none">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {summary}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
