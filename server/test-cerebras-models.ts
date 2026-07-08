import { config } from 'dotenv';
import path from 'path';
config({ path: path.resolve(process.cwd(), '../.env') });
import axios from 'axios';

async function main() {
  const key = process.env.CEREBRAS_API_KEY!;
  for (const model of ['gpt-oss-120b', 'zai-glm-4.7']) {
    try {
      const r = await axios.post('https://api.cerebras.ai/v1/chat/completions', {
        model,
        messages: [{ role: 'user', content: 'Say: OK' }],
        max_tokens: 50,
        temperature: 0,
      }, {
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        timeout: 15000,
      });
      console.log(`\n=== ${model} RAW ===`);
      console.log(JSON.stringify(r.data, null, 2).slice(0, 800));
    } catch (e: any) {
      console.log(`${model} ERROR ${e?.response?.status}: ${JSON.stringify(e?.response?.data).slice(0,300)}`);
    }
  }
}
main().then(() => process.exit(0)).catch(e => { console.error(e.message); process.exit(1); });
