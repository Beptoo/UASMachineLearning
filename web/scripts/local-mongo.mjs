#!/usr/bin/env node
/**
 * Local MongoDB for development, no install or Docker needed.
 *
 *   npm run db:local
 *
 * Downloads a real mongod binary once (mongodb-memory-server), then runs it on 127.0.0.1:27017.
 * Data is kept in web/.local/mongo-data, so answers and seeded questions survive restarts.
 * Stop with Ctrl+C. Delete web/.local/mongo-data to start from an empty database.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const PORT = Number(process.env.LOCAL_MONGO_PORT || 27017);
const dbPath = fileURLToPath(new URL('../.local/mongo-data', import.meta.url));
mkdirSync(dbPath, { recursive: true });

let server;
try {
  server = await MongoMemoryServer.create({
    // The default 10 s is too short when mongod first has to recover after an unclean stop
    // (window closed instead of Ctrl+C) while the model and website are starting at the same time.
    instance: { port: PORT, dbPath, storageEngine: 'wiredTiger', launchTimeout: 120_000 },
  });
} catch (error) {
  console.error(`\nMongoDB lokal gagal menyala: ${error?.message ?? error}`);
  console.error(`- Port ${PORT} dipakai program lain? Cek: Get-NetTCPConnection -LocalPort ${PORT}`);
  console.error('- Detail: jalankan ulang dengan $env:MONGOMS_DEBUG=1; npm run db:local');
  console.error(`- Upaya terakhir (riwayat jawaban hilang): hapus ${dbPath}, lalu jalankan setup-local.ps1 lagi`);
  process.exit(1);
}
console.log(`MongoDB lokal jalan di ${server.getUri()}`);
console.log(`Data disimpan di ${dbPath}. Tekan Ctrl+C untuk berhenti.`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await server.stop({ doCleanup: false });
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
