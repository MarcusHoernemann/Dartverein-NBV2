const { test } = require('node:test');
const assert = require('node:assert/strict');
const Ledger = require('../ledger.js');

function setup() {
  return { ...Ledger.initialSession(['A', 'B', 'C', 'D']), archive: [] };
}

test('Nur Mitspieler mit Strafen zählen für den Durchschnitt', () => {
  const session = setup();
  const [a, b, c, d] = session.players;
  d.participating = false;
  assert.equal(Ledger.stats(session).average, 0);
  Ledger.book(session, [a], 200, 'Strafe');
  Ledger.book(session, [b], 301, 'Strafe');
  const { average, total, finedCount } = Ledger.stats(session);
  assert.equal(average, 251);
  assert.equal(finedCount, 2);
  assert.equal(total, 752);
  assert.equal(Ledger.due(c, average), 0);
  assert.equal(Ledger.due(d, average), 251);
  assert.equal(Ledger.book(session, [d], 100, 'Ungültig'), false);
});

test('Gruppenbuchung ist beim Werfer komplett stornierbar, auch nach Leeren des Protokolls', () => {
  const session = setup();
  const [a, b, c, d] = session.players;
  d.participating = false;
  Ledger.book(session, [a], 50, 'Einzelstrafe');
  Ledger.book(session, [b, c], 100, '180', a.id);
  session.history = [];
  assert.equal(Ledger.stats(session).fineTotal, 250);
  assert.equal(Ledger.undo(session, a.id), true);
  assert.deepEqual(session.players.map(player => player.fineCents), [50, 0, 0, 0]);
  assert.equal(session.history.length, 2);
  assert.equal(Ledger.undo(session, a.id), true);
  assert.equal(Ledger.stats(session).total, 0);
});

test('Teilzahlung bleibt erhalten, wenn neue Strafen gebucht werden', () => {
  const session = setup();
  const [a] = session.players;
  Ledger.book(session, [a], 200, 'Erste Strafe');
  a.paidCents = 150;
  Ledger.book(session, [a], 100, 'Zweite Strafe');
  assert.equal(Ledger.stats(session).open, 150);
  Ledger.undo(session, a.id);
  assert.equal(Ledger.stats(session).open, 50);
});

test('Ein neuer Spieltag archiviert den vorherigen Stand und übernimmt den Kader', () => {
  const session = setup();
  session.date = 'Voriger Spieltag';
  const [a, b] = session.players;
  Ledger.book(session, [a], 200, 'Strafe');
  b.participating = false;
  const next = Ledger.nextSession(session);
  assert.notEqual(next.date, session.date);
  assert.equal(next.archive[0].date, session.date);
  assert.equal(Ledger.stats(next.archive[0]).total, 400);
  assert.equal(Ledger.stats(next).total, 0);
  assert.equal(next.players[1].participating, true);
  assert.equal(Ledger.validate(JSON.parse(JSON.stringify(next))), true);
});

test('Altdaten übernehmen Strafen, Bezahlstatus und leere Spielerlisten', () => {
  const session = { sessionTitle: 'Alt', date: 'Datum', history: [], players: [] };
  assert.equal(Ledger.migrateLegacy(session).players.length, 0);
  session.players.push({
    id: 'p1', name: 'A', paid: true, total: 1.25,
    penalties: [{ id: 'pen_123', amount: 1.25, reason: 'Strafe', timestamp: '2026-01-01T12:00:00Z' }]
  });
  const migrated = Ledger.migrateLegacy(session);
  assert.equal(Ledger.validate(migrated), true);
  assert.equal(migrated.players[0].penalties[0].cents, 125);
  assert.equal(migrated.players[0].paidCents, 125);
  assert.equal(Ledger.stats(migrated).open, 0);
});

test('Importvalidierung lehnt ungültige IDs, Beträge und Archivzeilen ab', () => {
  const session = setup();
  const [player] = session.players;
  player.id = "p1'";
  assert.equal(Ledger.validate(session), false);
  player.id = 'p1';
  player.paidCents = 1.25;
  assert.equal(Ledger.validate(session), false);
  player.paidCents = 0;
  session.archive.push(null);
  assert.equal(Ledger.validate(session), false);
});

test('Euroeingaben sind centgenau und erlauben Komma und Punkt', () => {
  assert.equal(Ledger.parseMoney(' 2,05 '), 205);
  assert.equal(Ledger.parseMoney('1.2'), 120);
  assert.equal(Ledger.parseMoney('0,005'), null);
  assert.equal(Ledger.parseMoney('2e3'), null);
  assert.equal(Ledger.parseMoney('-1'), null);
});

test('Aufschlüsselung zählt nach Strafart und fasst Gruppenstrafen zusammen', () => {
  const session = setup();
  const [a, b, c] = session.players;
  Ledger.book(session, [a], 50, 'Unter 36 Punkte');
  Ledger.book(session, [a], 50, 'unter 36 Punkte');
  Ledger.book(session, [a], 100, 'Lakritz');
  Ledger.book(session, [a], 100, '180/171/162 durch B', b.id);
  Ledger.book(session, [a], 100, '180/171/162 durch C', c.id);
  assert.deepEqual(Ledger.breakdown(a), [
    { reason: '180 / 171 / 162', count: 2 },
    { reason: 'Unter 36 Punkte', count: 2 },
    { reason: 'Lakritz', count: 1 }
  ]);
  Ledger.undo(session, c.id);
  assert.equal(Ledger.breakdown(a).find(type => type.reason.startsWith('180')).count, 1);
  assert.deepEqual(Ledger.breakdown(b), []);
  assert.deepEqual(Ledger.breakdown({ penalties: [
    { id: 'pen_180_123', reason: '180er-Strafe (B traf Maximum!)' }
  ] }), [{ reason: '180 / 171 / 162', count: 1 }]);
});
