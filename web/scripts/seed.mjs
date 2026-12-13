#!/usr/bin/env node
/**
 * Upload the 944 Eedi question images to Cloudinary and fill MongoDB's `questions` collection.
 *
 *   npm run seed -- --source "C:\Users\Danish\Coding\Kuliah\UASMachineLearning\app\model"
 *
 * Options:
 *   --source <dir>          the original app/model folder (question_bank.json, subject_names.json, images/)
 *   --dry-run               only check the files, do not upload or write anything
 *   --image-base-url <url>  skip Cloudinary and use <url>/<id>.jpg (local testing only)
 *
 * Safe to run again: images already on Cloudinary are not uploaded twice, questions are upserted.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MongoClient } from 'mongodb';

const FIELD_IDS = { 32: 'Number', 49: 'Algebra', 71: 'Geometry and Measure' };
const FOLDER = 'eedi-maths';

function args() {
  const result = { source: null, dryRun: false, imageBaseUrl: null };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--source') result.source = argv[++i];
    else if (argv[i] === '--dry-run') result.dryRun = true;
    else if (argv[i] === '--image-base-url') result.imageBaseUrl = argv[++i]?.replace(/\/+$/, '');
    else throw new Error(`Opsi tidak dikenal: ${argv[i]}`);
  }
  if (!result.source) throw new Error('Wajib: --source "<folder UASMachineLearning>/app/model"');
  return result;
}

function loadBank(source) {
  const bank = JSON.parse(readFileSync(join(source, 'question_bank.json'), 'utf8'));
  const subjects = JSON.parse(readFileSync(join(source, 'subject_names.json'), 'utf8'));
  const rows = bank.map((row) => {
    const fields = row.subject_ids.filter((id) => subjects[String(id)]?.level === 1);
    if (fields.length !== 1 || !FIELD_IDS[fields[0]]) throw new Error(`Soal ${row.question_id}: bidang level 1 tidak dikenal (${fields}).`);
    if (![1, 2, 3, 4].includes(row.correct_answer)) throw new Error(`Soal ${row.question_id}: kunci jawaban tidak valid.`);
    const file = join(source, row.image);
    if (!existsSync(file)) throw new Error(`Gambar tidak ada: ${file}`);
    return { id: row.question_id, file, correct_answer: row.correct_answer, subject_ids: row.subject_ids, field_id: fields[0] };
  });
  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error('Ada ID soal ganda.');
  return rows;
}

async function uploadAll(rows) {
  const { v2: cloudinary } = await import('cloudinary');
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!process.env.CLOUDINARY_URL && !(CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET)) {
    throw new Error('Isi CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, dan CLOUDINARY_API_SECRET di .env.local.');
  }
  if (!process.env.CLOUDINARY_URL) {
    cloudinary.config({ cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET, secure: true });
  }
  const urls = new Map();
  let done = 0;
  const queue = [...rows];
  async function worker() {
    for (let row = queue.shift(); row; row = queue.shift()) {
      for (let attempt = 1; ; attempt++) {
        try {
          const result = await cloudinary.uploader.upload(row.file, {
            public_id: `${FOLDER}/q${row.id}`, overwrite: false, unique_filename: false, resource_type: 'image',
          });
          urls.set(row.id, cloudinary.url(result.public_id, {
            secure: true, version: result.version, fetch_format: 'auto', quality: 'auto',
          }));
          break;
        } catch (error) {
          if (attempt >= 3) throw new Error(`Upload soal ${row.id} gagal: ${error?.message ?? error}`);
          await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
        }
      }
      done += 1;
      if (done % 50 === 0 || done === rows.length) console.log(`  gambar ${done}/${rows.length}`);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  return urls;
}

async function main() {
  const options = args();
  const rows = loadBank(options.source);
  const perField = rows.reduce((acc, row) => ({ ...acc, [FIELD_IDS[row.field_id]]: (acc[FIELD_IDS[row.field_id]] ?? 0) + 1 }), {});
  console.log(`Bank soal OK: ${rows.length} soal`, perField);
  if (options.dryRun) return console.log('Dry run: tidak ada yang diunggah atau ditulis.');

  if (!process.env.MONGODB_URI) throw new Error('Isi MONGODB_URI di .env.local.');
  let urls;
  if (options.imageBaseUrl) {
    urls = new Map(rows.map((row) => [row.id, `${options.imageBaseUrl}/${row.id}.jpg`]));
  } else {
    console.log('Mengunggah gambar ke Cloudinary…');
    urls = await uploadAll(rows);
  }

  const client = await new MongoClient(process.env.MONGODB_URI).connect();
  try {
    const database = client.db(process.env.MONGODB_DB || 'eedi_quiz');
    await database.collection('questions').bulkWrite(rows.map((row) => ({
      replaceOne: {
        filter: { _id: row.id }, upsert: true,
        replacement: {
          correct_answer: row.correct_answer, image_url: urls.get(row.id), subject_ids: row.subject_ids,
          field_id: row.field_id, field_name: FIELD_IDS[row.field_id],
        },
      },
    })));
    await database.collection('attempts').createIndexes([
      { key: { uid: 1, answered_at: -1 } }, { key: { uid: 1, question_id: 1 } },
    ]);
    await database.collection('quizzes').createIndex({ uid: 1, created_at: -1 });
    const count = await database.collection('questions').countDocuments();
    console.log(`MongoDB OK: ${count} soal di koleksi "questions", index dibuat.`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(`\nGagal: ${error.message}`);
  process.exit(1);
});
