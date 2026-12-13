#!/usr/bin/env node
/**
 * Copy the question images into web/public/local-images so the site can serve them itself
 * (local testing only, instead of Cloudinary). The folder is git-ignored.
 *
 *   npm run images:local -- --source "C:\Users\Danish\Coding\Kuliah\UASMachineLearning\app\model"
 *
 * Then seed with: npm run seed -- --source "<same folder>" --image-base-url /local-images
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const index = argv.indexOf('--source');
const source = index >= 0 ? argv[index + 1] : null;
if (!source) {
  console.error('Wajib: --source "<folder UASMachineLearning>/app/model"');
  process.exit(1);
}

const target = fileURLToPath(new URL('../public/local-images', import.meta.url));
mkdirSync(target, { recursive: true });
const bank = JSON.parse(readFileSync(join(source, 'question_bank.json'), 'utf8'));
let copied = 0;
for (const row of bank) {
  const from = join(source, row.image);
  const to = join(target, `${row.question_id}.jpg`);
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
  copyFileSync(from, to);
  copied += 1;
}
console.log(`Gambar OK: ${bank.length} soal di public/local-images (${copied} baru disalin).`);
