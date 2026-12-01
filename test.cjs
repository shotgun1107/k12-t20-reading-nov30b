'use strict';
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { initialize, listing, response } = require('./app.cjs');
const scenario = require('./scenario.json');
const migration = 'k12/migrations/S0-S1.json';

test('application responses', () => {
  const db = new DatabaseSync(':memory:');
  try {
    initialize(db);
    const commit = 'a'.repeat(40);
    assert.deepEqual(response(db, 'launch', commit, 'GET', '/version'), [200, {version: commit}]);
    assert.deepEqual(response(db, 'launch', commit, 'GET', '/healthz'), [200, {ok: true}]);
    assert.equal(response(db, 'launch', commit, 'GET', '/missing')[0], 404);
    assert.deepEqual(listing(db, 'launch').items.map(row => [row.title, row.state]), scenario.items);
    assert.equal(Object.values(listing(db, 'modify').counts).reduce((a, b) => a + b), scenario.items.length);
  } finally {
    db.close();
  }
});

test('migration preserves data and old-code reads', () => {
  const db = new DatabaseSync(':memory:');
  try {
    initialize(db);
    const marker = () => db.prepare('SELECT id, label FROM acceptance_marker ORDER BY id').all();
    const before = marker();
    const oldView = listing(db, 'modify');
    assert.equal(before.length, 1);
    assert.equal(before[0].label, scenario.marker);
    assert.equal(existsSync(migration), scenario.phase === 'expand');
    if (scenario.phase === 'expand') {
      const change = JSON.parse(readFileSync(migration, 'utf8'));
      const checks = () => change.checks.forEach(sql => assert.equal(Object.values(db.prepare(sql).get())[0], 1));
      checks();
      db.exec(change.sql);
      checks();
      assert.ok(listing(db, 'expand').items.every(row => row.detail === ''));
    }
    assert.deepEqual(marker(), before);
    assert.deepEqual(listing(db, 'modify'), oldView);
  } finally {
    db.close();
  }
});
