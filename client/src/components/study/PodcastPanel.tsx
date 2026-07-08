import { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, Loader2, Play, Pause, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { aiApi, default as api } from '../../services/api';
import { useToast } from '../Toast';
import { PodcastLine, PDF } from '../../types';

interface PodcastPanelProps {
  pdfId: string;
  pdf: PDF;
  onCacheUpdate: (key: string, value: string) => void;
}

function ScriptLine({ line, isActive }: { line: PodcastLine; isActive: boolean }) {
  const isHost = line.speaker === 'HOST';
  return (
    <div className={`flex gap-3 transition-all duration-300 ${isActive ? 'opacity-100' : 'opacity-60'}`}>
      <div className={`shrink-0 px-2 py-1 rounded-md text-xs font-bold mt-0.5
        ${isHost ? 'bg-blue-900/50 text-blue-300' : 'bg-purple-900/50 text-purple-300'}`}>
        {line.speaker}
      </div>
      <p className={`text-sm leading-relaxed ${isActive ? 'text-white' : 'text-surface-300'}`}>
        {line.text}
      </p>
    </div>
  );
}

export function PodcastPanel({ pdfId, pdf, onCacheUpdate }: PodcastPanelProps) {
  const [script, setScript] = useState<PodcastLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioAvailable, setAudioAvailable] = useState(false);
  const [audioBlobUrl, setAudioBlobUrl] = useState<string | null>(null);
  const scriptRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const { toast } = useToast();

  // Auto-load cached podcast script + fetch audio blob
  useEffect(() => {
    if (pdf.cachedPodcastScript) {
      try {
        const lines = JSON.parse(pdf.cachedPodcastScript) as PodcastLine[];
        if (lines.length > 0) {
          setScript(lines);
          setGenerated(true);
          setAudioAvailable(true);

          // Try to fetch pre-generated merged audio
          const audioUrl = `/ai/podcast-audio/${pdfId}/stream`;
          api.get(audioUrl, { responseType: 'blob' })
            .then((audioRes) => {
              const blob = audioRes.data as Blob;
              const url = URL.createObjectURL(blob);
              setAudioBlobUrl(url);
            })
            .catch(() => {
              // Audio not available for this cached script
            });
        }
      } catch {
        // Invalid cache, ignore
      }
    }
  }, [pdf.cachedPodcastScript, pdfId]);

  const generate = async () => {
    setLoading(true);
    setScript([]);
    setGenerated(false);
    setActiveLineIndex(0);
    setAudioBlobUrl(null);
    try {
      const res = await aiApi.generatePodcast(pdfId);
      const { script: lines, audioAvailable: hasAudio, audioUrl } = res.data.data;
      setScript(lines);
      onCacheUpdate('cachedPodcastScript', JSON.stringify(lines));
      setAudioAvailable(hasAudio);
      setGenerated(true);

      // Pre-fetch merged audio with auth token, create blob URL
      if (hasAudio && audioUrl) {
        try {
          const audioRes = await api.get(audioUrl, { responseType: 'blob' });
          const blob = audioRes.data as Blob;
          const url = URL.createObjectURL(blob);
          setAudioBlobUrl(url);
        } catch {
          setAudioBlobUrl(null);
        }
      }

      if (!hasAudio) {
        toast('Script generated. Install edge-tts for audio: pip install edge-tts', 'info');
      }
    } catch (err: any) {
      toast(err.response?.data?.message || 'Podcast generation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Clean up blob URL on unmount
  useEffect(() => {
    return () => {
      if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
    };
  }, [audioBlobUrl]);

  // Auto-scroll to active line
  useEffect(() => {
    if (scriptRef.current) {
      const activeEl = scriptRef.current.querySelector(`[data-line="${activeLineIndex}"]`);
      activeEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIndex]);

  // Audio playback via blob URL
  const handleAudioEnded = useCallback(() => {
    setIsPlaying(false);
    setActiveLineIndex(0);
  }, []);

  const handleAudioTimeUpdate = useCallback(() => {
    if (!audioRef.current || !audioBlobUrl) return;
    // Sync highlight with audio progress (each segment ~= dialogue line)
    const duration = audioRef.current.duration;
    const currentTime = audioRef.current.currentTime;
    if (duration > 0) {
      const lineIndex = Math.min(
        Math.floor((currentTime / duration) * script.length),
        script.length - 1
      );
      setActiveLineIndex(lineIndex);
    }
  }, [audioBlobUrl, script.length]);

  // Text-based playback (highlight line by line when no audio)
  useEffect(() => {
    if (audioBlobUrl) return; // Audio handles timing
    if (!isPlaying || !generated || script.length === 0) return;
    if (activeLineIndex >= script.length) {
      setIsPlaying(false);
      setActiveLineIndex(0);
      return;
    }
    const wordsPerMinute = 150;
    const words = script[activeLineIndex].text.split(' ').length;
    const duration = (words / wordsPerMinute) * 60 * 1000;
    const timer = setTimeout(() => {
      setActiveLineIndex((i) => i + 1);
    }, Math.max(1500, duration));
    return () => clearTimeout(timer);
  }, [isPlaying, activeLineIndex, generated, script, audioBlobUrl]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-surface-800">
        <Mic className="w-4 h-4 text-orange-400" />
        <span className="text-sm font-medium text-white">Podcast</span>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {!generated && !loading && (
          <div className="flex flex-col items-center justify-center h-full py-10 text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-orange-900/30 border border-orange-800/50 flex items-center justify-center mb-4">
              <Mic className="w-7 h-7 text-orange-400" />
            </div>
            <p className="text-white font-medium text-sm mb-1">Listen & learn</p>
            <p className="text-surface-400 text-xs mb-6 leading-relaxed">
              Transform this PDF into an engaging Host × Expert podcast conversation
            </p>
            <button onClick={generate} className="btn-primary">
              <Mic className="w-4 h-4" />
              Generate Podcast
            </button>
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <Loader2 className="w-8 h-8 text-orange-400 animate-spin" />
            <p className="text-surface-400 text-sm">Writing podcast script...</p>
            <p className="text-surface-500 text-xs">This may take a moment</p>
          </div>
        )}

        {generated && script.length > 0 && (
          <div ref={scriptRef} className="space-y-4">
            {script.map((line, i) => (
              <div key={i} data-line={i} onClick={() => setActiveLineIndex(i)} className="cursor-pointer">
                <ScriptLine line={line} isActive={i === activeLineIndex} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Hidden audio element for playback */}
      {audioBlobUrl && (
        <audio
          ref={audioRef}
          src={audioBlobUrl}
          onEnded={handleAudioEnded}
          onTimeUpdate={handleAudioTimeUpdate}
          preload="auto"
        />
      )}

      {/* Player controls */}
      {generated && script.length > 0 && (
        <div className="p-4 border-t border-surface-800 space-y-3">
          {audioBlobUrl ? (
            <div className="flex items-center gap-2 text-xs text-green-400 bg-green-900/20 rounded-lg px-3 py-2">
              <Volume2 className="w-3.5 h-3.5" />
              Audio ready — {script.length} segments
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-surface-500 bg-surface-800/50 rounded-lg px-3 py-2">
              <Volume2 className="w-3.5 h-3.5" />
              Text-only mode
            </div>
          )}
          <div className="flex items-center justify-center gap-4">
            <button onClick={() => setActiveLineIndex((i) => Math.max(0, i - 1))} className="btn-ghost p-2">
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                const playing = !isPlaying;
                setIsPlaying(playing);
                if (audioRef.current && audioBlobUrl) {
                  if (playing) {
                    audioRef.current.currentTime = (activeLineIndex / script.length) * audioRef.current.duration;
                    audioRef.current.play().catch(() => {});
                  } else {
                    audioRef.current.pause();
                  }
                }
                if (playing && activeLineIndex >= script.length) {
                  setActiveLineIndex(0);
                }
              }}
              className="w-10 h-10 rounded-full bg-brand-600 hover:bg-brand-500 flex items-center justify-center transition-colors"
            >
              {isPlaying ? <Pause className="w-5 h-5 text-white" /> : <Play className="w-5 h-5 text-white ml-0.5" />}
            </button>
            <button onClick={() => setActiveLineIndex((i) => Math.min(script.length - 1, i + 1))} className="btn-ghost p-2">
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
          <div className="text-center text-xs text-surface-500">
            Line {activeLineIndex + 1} of {script.length}
          </div>
          <div className="h-1 bg-surface-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-orange-500 rounded-full transition-all duration-500"
              style={{ width: `${((activeLineIndex + 1) / script.length) * 100}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
