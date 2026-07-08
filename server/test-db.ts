/**
 * DB inspection — find any ready PDFs for testing
 */
import { config } from 'dotenv';
import path from 'path';
config({ path: path.resolve(process.cwd(), '../.env') });

import mongoose from 'mongoose';

async function main() {
  const uri = process.env.MONGODB_URI!;
  await mongoose.connect(uri);

  const PDF = mongoose.model('PDF', new mongoose.Schema({}, { strict: false }));
  const User = mongoose.model('User', new mongoose.Schema({ email: String, name: String }, { strict: false }));

  const users = await User.find({}).select('email name').limit(10).lean();
  console.log('Users:');
  users.forEach((u: any) => console.log(`  ${u._id} — ${u.email}`));

  const pdfs = await PDF.find({ status: 'ready' }).select('userId originalName status embeddingsReady').limit(5).lean();
  console.log('\nReady PDFs:');
  pdfs.forEach((p: any) => console.log(`  ${p._id} [user:${p.userId}] "${p.originalName}" embeds=${p.embeddingsReady}`));

  const allPdfs = await PDF.find({}).select('userId originalName status').limit(10).lean();
  console.log('\nAll PDFs:');
  allPdfs.forEach((p: any) => console.log(`  ${p._id} [${p.status}] "${p.originalName}"`));

  await mongoose.disconnect();
}

main().then(() => process.exit(0)).catch(e => { console.error(e.message); process.exit(1); });
