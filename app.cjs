'use strict';
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const scenario = require('./scenario.json');

function initialize(db) {
  db.exec('BEGIN');
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS acceptance_marker (id INTEGER PRIMARY KEY, label TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, title TEXT NOT NULL, state TEXT NOT NULL);`);
    db.prepare('INSERT OR IGNORE INTO acceptance_marker VALUES (1, ?)').run(scenario.marker);
    const insert = db.prepare('INSERT OR IGNORE INTO items (id, title, state) VALUES (?, ?, ?)');
    scenario.items.forEach(([title, state], index) => insert.run(index + 1, title, state));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function listing(db, phase) {
  const fields = phase === 'expand' ? 'id, title, state, detail' : 'id, title, state';
  const items = db.prepare(`SELECT ${fields} FROM items ORDER BY id`).all();
  const result = { title: scenario.title, items };
  if (phase !== 'launch') {
    result.counts = {};
    for (const { state } of items) result.counts[state] = (result.counts[state] ?? 0) + 1;
  }
  return result;
}

function response(db, phase, commit, method, url) {
  if (method !== 'GET') return [405, { error: 'method not allowed' }];
  if (url === '/healthz') return [200, { ok: true }];
  if (url === '/version') return [200, { version: commit }];
  if (url === '/') return [200, listing(db, phase)];
  return [404, { error: 'not found' }];
}

if (require.main === module) {
  process.umask(0o027);
  const commit = process.env.K12_COMMIT;
  if (!/^[0-9a-f]{40}$/.test(commit ?? '')) throw new Error('K12_COMMIT is required');
  const phase = scenario.phase;
  const db = new DatabaseSync('/data/db.sqlite', { readOnly: phase !== 'launch' });
  if (phase === 'launch') initialize(db);
  listing(db, phase);
  http.createServer((req, res) => {
    const [status, body] = response(db, phase, commit, req.method, req.url);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }).listen(8080, '0.0.0.0');
}

module.exports = { initialize, listing, response };
