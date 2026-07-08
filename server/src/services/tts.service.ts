import { spawn } from 'child_process';
import { logger } from '../utils/logger';

/**
 * Voice mapping for podcast speakers.
 * ALEX = Host (Guy, male), MORGAN = Expert (Jenny, female)
 */
const VOICES: Record<string, string> = {
  ALEX:   'en-US-GuyNeural',
  MORGAN: 'en-US-JennyNeural',
  // Legacy support
  HOST:   'en-US-GuyNeural',
  EXPERT: 'en-US-JennyNeural',
};

export async function generateTTSSegment(
  text: string,
  speaker: string,
  outputPath: string
): Promise<void> {
  const voice = VOICES[speaker] ?? 'en-US-GuyNeural';

  return new Promise((resolve, reject) => {
    const args = [
      '-m', 'edge_tts',
      '--voice', voice,
      '--text', text,
      '--write-media', outputPath,
    ];

    const proc = spawn('python', args, { timeout: 60_000 });

    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });

    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`edge-tts exited ${code}: ${stderr.slice(0, 200)}`));
    });

    proc.on('error', (err) => {
      reject(new Error(`edge-tts spawn failed: ${err.message}. Run: pip install edge-tts`));
    });
  });
}

export async function checkEdgeTTSAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('python', ['-m', 'edge_tts', '--version'], { timeout: 10_000 });
    proc.on('close', (code) => resolve(code === 0));
    proc.on('error', () => resolve(false));
  });
}
