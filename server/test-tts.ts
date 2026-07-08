import { config } from 'dotenv';
import path from 'path';
config({ path: path.resolve(process.cwd(), '../.env') });

import { generateTTSSegment, checkEdgeTTSAvailable } from './src/services/tts.service.js';
import fs from 'fs';

async function main() {
  console.log('Checking edge-tts availability...');
  const available = await checkEdgeTTSAvailable();
  console.log(`edge-tts available: ${available}`);

  if (!available) {
    console.log('edge-tts not available. Run: pip install edge-tts');
    process.exit(1);
  }

  const outPath = path.join(process.cwd(), 'test-tts-output.mp3');
  console.log(`Generating test audio to: ${outPath}`);

  try {
    await generateTTSSegment(
      'This is a test of the SynthMind text to speech system. The audio generation is working correctly.',
      'ALEX',
      outPath
    );
    const stat = fs.statSync(outPath);
    console.log(`✓ Audio generated: ${outPath} (${stat.size} bytes)`);

    await generateTTSSegment(
      'And this is the second speaker, Morgan, confirming that voice switching also works.',
      'MORGAN',
      outPath.replace('.mp3', '-morgan.mp3')
    );
    const stat2 = fs.statSync(outPath.replace('.mp3', '-morgan.mp3'));
    console.log(`✓ MORGAN audio: ${stat2.size} bytes`);
  } catch (e: any) {
    console.error(`✗ TTS failed: ${e.message}`);
    process.exit(1);
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
