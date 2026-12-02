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

test('Sechs alte Kaderplätze bleiben in aktiven und archivierten Spielberichten erhalten', () => {
  const { data, report } = setup();
  report.home.roster = report.home.roster.slice(0, 6);
  report.away.roster = report.away.roster.slice(0, 6);
  report.away.roster[5] = { id: '', name: 'Gastreserve', pass: '123' };
  const archived = model.newDay('2026-11-24');
  archived.report = structuredClone(report);
  data.days.push(archived);
  const oldReport = structuredClone(report);

  assert.equal(model.validate(data, Ledger), true);
  model.upgrade(data);
  model.upgrade(data);
  assert.equal(model.validate(data, Ledger), true);
  for (const day of data.days) {
    for (const side of model.sides) {
      assert.deepEqual(day.report[side].roster.slice(0, 6), oldReport[side].roster);
      assert.deepEqual(day.report[side].roster.slice(6), Array.from({ length: 3 }, () =>
        ({ id: '', name: '', pass: '' })));
    }
    assert.deepEqual(day.report.changes, oldReport.changes);
  }
});

test('Platz 9 kann auf beiden Seiten eingewechselt werden und zählt in der Statistik', () => {
  const { data, report } = setup();
  assert.equal(report.home.roster.length, 9);
  assert.equal(report.away.roster.length, 9);
  report.home.roster[4].id = '';
  report.home.roster[8].id = 'reserve';
  report.away.roster[8].name = 'Gastreserve';
  report.changes[0].home[0] = [1, 9];
  report.changes[0].away[0] = [2, 9];
  report.scores[4] = [2, 1];

  assert.equal(model.validate(data, Ledger), true);
  assert.deepEqual(model.fixtures(report)[4], { home: 9, away: 9, score: [2, 1], complete: true });
  assert.deepEqual(model.statistics(data, { player: 'reserve' }), [
    { id: 'reserve', name: 'Reserve', days: 1, lineup: 0, reserve: 1, singles: 1 }
  ]);
  report.changes[0].away[0] = [2, 10];
  assert.equal(model.validate(data, Ledger), false);
});

test('Alte Wechsel und Vereinsnamen werden bei der Migration übernommen', () => {
  const { data, report } = setup();
  delete data.config;
  model.swapSides(report);
  report.away.name = 'Dartclub Test';
  report.league = 'Liga aus Bestand';
  report.discipline = '501 Double out';
  for (const change of report.changes) {
    for (const side of model.sides) change[side].splice(2);
  }
  assert.equal(model.validate(data, Ledger), true);
  model.upgrade(data);
  assert.equal(data.config.clubName, 'Dartclub Test');
  assert.equal(data.config.league, 'Liga aus Bestand');
  assert.equal(data.config.discipline, report.discipline);
  assert.equal(data.config.penalties.length, 6);
  assert.equal(data.config.penalties.find(penalty => penalty.name === '180/171/162').group, true);
  assert.equal(model.blankReport(data.config.clubName).home.name, 'Dartclub Test');
  assert.deepEqual(report.changes[0].away, [[1, 5], [0, 0], [0, 0], [0, 0]]);
  assert.ok(report.changes.every(change => model.sides.every(side => change[side].length === 4)));

  const restored = JSON.parse(JSON.stringify(data));
  assert.equal(model.validate(restored, Ledger), true);
  model.upgrade(restored);
  assert.deepEqual(restored, data);
  restored.config.clubName = 'x'.repeat(101);
  assert.equal(model.validate(restored, Ledger), false);
});

test('Vier Wechsel setzen auf beiden Seiten den gesamten nächsten Block neu auf', () => {
  const { data, report } = setup();
  for (let index = 0; index < 4; index++) {
    const id = 'reserve-' + index;
    data.members.push({ id, name: 'Reserve ' + index, fineRoster: false });
    report.home.roster[index + 5].id = id;
    report.away.roster[index + 5].name = 'Gastreserve ' + index;
    for (const side of model.sides) report.changes[0][side][index] = [index + 1, index + 6];
  }
  assert.equal(model.validate(data, Ledger), true);
  const games = model.fixtures(report);
  for (const side of model.sides) {
    assert.deepEqual(games.slice(0, 4).map(game => game[side]), [1, 2, 3, 4]);
    assert.deepEqual(games.slice(4, 8).map(game => game[side]).sort(), [6, 7, 8, 9]);
  }
});

test('Die Strafkasse ergänzt den gemeinsamen Kader ohne bestehende Spieltagsdaten zu ändern', () => {
  const { data, day } = setup();
  data.members[1].fineRoster = false;
  const [starter, reserve] = data.members;
  day.fine = {
    sessionTitle: day.title,
    date: model.dateLabel(day.date),
    players: [Ledger.emptyPlayer(starter.id, starter.name)],
    history: []
  };
  Ledger.book(day.fine, day.fine.players, 75, 'Test');
  const stored = structuredClone(day.fine);
  const fine = model.fineForDay(day, data.members, Ledger);
  assert.deepEqual(fine.players, [...stored.players, Ledger.emptyPlayer(reserve.id, reserve.name)]);
  assert.deepEqual(fine.history, stored.history);
  assert.deepEqual(day.fine, stored);
  assert.deepEqual(model.fineForDay({ ...day, fine }, data.members, Ledger), fine);
  const fresh = model.fineForDay(model.newDay(), data.members, Ledger);
  assert.deepEqual(fresh.players.map(player => [player.id, player.fineCents]), [
    [starter.id, 0], [reserve.id, 0]
  ]);
});

test('Ligaangaben und bis zu zehn Strafregeln werden mit der Konfig gesichert', () => {
  const data = model.initial();
  data.config.league = 'Gruppe A';
  data.config.discipline = '501 Double out';
  data.config.penalties = Array.from({ length: 10 }, (_, index) =>
    ({ name: `Strafe ${index + 1}`, cents: 125, group: index === 0 }));
  assert.equal(model.validate(data, Ledger), true);
  const report = model.blankReport('', data.config);
  assert.equal(report.league, 'Gruppe A');
  assert.equal(report.discipline, '501 Double out');
  data.config.penalties.push({ name: 'Strafe 11', cents: 100, group: false });
  assert.equal(model.validate(data, Ledger), false);
  data.config.penalties.pop();
  data.config.penalties[0].cents = 0;
  assert.equal(model.validate(data, Ledger), false);
});

test('Nach dem Statistikreset zählen neue Spielberichte auch am gleichen Datum', () => {
  const { data, day, report } = setup();
  report.scores[0] = [2, 0];
  const before = model.statistics(data, { player: 'starter' })[0];
  day.statsExcluded = true;
  const restored = model.upgrade(JSON.parse(JSON.stringify(data)));
  assert.equal(model.validate(restored, Ledger), true);
  assert.deepEqual(restored.days[0].report, report);
  assert.equal(model.statistics(restored, { player: 'starter', from: day.date })[0].days, 0);
  assert.equal(model.statistics(restored, { player: 'starter' })[0].singles, 0);

  const next = model.newDay(day.date);
  next.report = structuredClone(report);
  restored.days.push(next);
  assert.deepEqual(model.statistics(restored, { player: 'starter', to: day.date })[0], before);
});
