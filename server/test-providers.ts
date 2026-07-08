/**
 * Live provider integration test.
 * Run: npx tsx test-providers.ts
 */
import { ProviderChain } from './src/ai/ProviderChain.js';
import { HuggingFaceProvider } from './src/ai/providers/HuggingFaceProvider.js';
import { CerebrasProvider } from './src/ai/providers/CerebrasProvider.js';
import { SambaNovaProvider } from './src/ai/providers/SambaNovaProvider.js';
import { GeminiProvider } from './src/ai/providers/GeminiProvider.js';
import { GrokProvider } from './src/ai/providers/GrokProvider.js';
import { OpenRouterProvider } from './src/ai/providers/OpenRouterProvider.js';

const TEST_MSG = [
  { role: 'user' as const, content: 'Reply with exactly: PROVIDER_OK' }
];

async function main() {
  const providers = [
    new HuggingFaceProvider(),
    new CerebrasProvider(),
    new SambaNovaProvider(),
    new GeminiProvider(),
    new GrokProvider(),
    new OpenRouterProvider(),
  ];

  console.log('\n=== Provider Integration Test ===\n');

  for (const p of providers) {
    if (!p.isAvailable()) {
      console.log(`  SKIP  ${p.name} — no API key`);
      continue;
    }
    try {
      const t = Date.now();
      const r = await p.chat(TEST_MSG, { temperature: 0, maxTokens: 20 });
      console.log(`  ✓  ${p.name} (${r.modelUsed}) — ${Date.now() - t}ms — "${r.content.slice(0, 40)}"`);
    } catch (e: any) {
      console.log(`  ✗  ${p.name} — ${e.message.slice(0, 100)}`);
    }
  }

  console.log('\n=== ProviderChain failover test ===\n');
  const chain = new ProviderChain();
  try {
    const t = Date.now();
    const r = await chain.chat(TEST_MSG, { temperature: 0, maxTokens: 20 });
    console.log(`  ✓  Chain → ${r.providerUsed} (${r.modelUsed}) — ${Date.now()-t}ms`);
  } catch (e: any) {
    console.log(`  ✗  Chain failed: ${e.message}`);
  }

  console.log('\nDone.\n');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });

