const { test } = require('node:test');
const assert = require('node:assert/strict');
const model = require('../model.js');
const Ledger = require('../ledger.js');

function setup() {
  const data = model.initial();
  const day = data.days[0];
  Object.assign(day, { date: '2026-11-25', report: model.blankReport() });
  data.members = [
    { id: 'starter', name: 'Start', fineRoster: true },
    { id: 'reserve', name: 'Reserve', fineRoster: true }
  ];
  day.report.home.roster[0].id = 'starter';
  day.report.home.roster[4].id = 'reserve';
  day.report.changes[0].home[0] = [1, 5];
  return { data, day, report: day.report };
}

test('Reserve bleibt in der Reservestatistik und erhält nur beendete Einzel', () => {
  const { data, report } = setup();
  report.scores[0] = [0, 2];
  report.scores[4] = [2, 1];
  report.scores[9] = [1, 0];
  const rows = model.statistics(data, { from: '2026-11-25', to: '2026-11-25' });
  assert.deepEqual(rows, [
    { id: 'reserve', name: 'Reserve', days: 1, lineup: 0, reserve: 1, singles: 1 },
    { id: 'starter', name: 'Start', days: 1, lineup: 1, reserve: 0, singles: 1 }
  ]);
  assert.equal(model.statistics(data, { player: 'reserve', from: '2026-11-26' })[0].days, 0);
  model.swapSides(report);
  assert.deepEqual(model.statistics(data), rows);
});

test('Sicherungsprüfung lehnt ungültige Datumswerte, Verweise und Satzstände ab', () => {
  const { data } = setup();
  assert.equal(model.validate(data, Ledger), true);
  for (const corrupt of [
    state => { state.days[0].date = '2026-02-31'; },
    state => { state.days[0].report.home.roster[1].id = 'missing'; },
    state => { state.days[0].report.home.roster[1].id = 'starter'; },
    state => { state.days[0].report.scores[0] = [2, 2]; },
    state => { state.days[0].id = 'another-day'; }
  ]) {
    const invalid = structuredClone(data);
    corrupt(invalid);
    assert.equal(model.validate(invalid, Ledger), false);
  }
});

test('Alte Strafkassen-Sicherung übernimmt beide Spieltage und verknüpft gleiche Spieler-IDs', () => {
  const { data } = setup();
  const archive = { ...Ledger.initialSession(['Start']), date: 'Samstag, 14. November 2026' };
  const current = { ...Ledger.initialSession(['Start']), date: 'Sonntag, 15. November 2026', archive: [archive] };
  Ledger.book(archive, archive.players, 75, 'Test');
  const imported = model.importFine(data, current, Ledger);
  assert.equal(model.validate(imported, Ledger), true);
  assert.equal(imported.days.length, 3);
  assert.equal(imported.days[1].date, '2026-11-14');
  assert.equal(imported.days[1].fine.players[0].id, 'starter');
  assert.equal(imported.days[2].fine.players[0].id, 'starter');
  assert.equal(imported.days[1].fine.history[0].playerId, 'starter');
  assert.equal(imported.days[1].fine.players[0].fineCents, 75);
});
