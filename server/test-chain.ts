import { providerChain } from './src/ai/ProviderChain.js';
const stats = providerChain.getStats();
stats.forEach(p => {
  const avail = p.available ? 'AVAILABLE' : 'UNAVAILABLE';
  console.log(`  ${p.provider}: ${avail}`);
});
process.exit(0);
