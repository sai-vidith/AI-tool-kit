// Backup: every collection to one gzipped JSON-lines file on THIS machine (Atlas free clusters have
// no backups). Run it on your own computer; never upload the file anywhere public: it holds user data.
//   MONGODB_URI=... node scripts/backup.js [out-dir]
// Each line is {"_c": "<collection>", "doc": {...}} in Extended JSON.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const mongoose = require('mongoose');

(async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('Set MONGODB_URI'); process.exit(1); }
  const dir = process.argv[2] || 'backups';
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl.gz`);
  const gz = zlib.createGzip();
  const done = new Promise((resolve, reject) => gz.pipe(fs.createWriteStream(file)).on('finish', resolve).on('error', reject));
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const { EJSON } = mongoose.mongo.BSON;
  let n = 0;
  for (const { name } of await db.listCollections().toArray()) {
    for await (const doc of db.collection(name).find()) { gz.write(EJSON.stringify({ _c: name, doc }, { relaxed: false }) + '\n'); n++; }
  }
  gz.end();
  await done;
  await mongoose.disconnect();
  console.log(`${n} documents -> ${file}`);
})().catch(e => { console.error(e.message); process.exit(1); });
