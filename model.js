'use strict';

/* EDLO-Spielplan aus dem Spielberichtsbogen von Marcus Hörnemann (CC BY-NC-SA 4.0). */
const ClubModel = (() => {
  const pairings = [
    [1, 1], [2, 2], [3, 3], [4, 4],
    [1, 2], [3, 4], [2, 1], [4, 3],
    [3, 2], [1, 4], [2, 3], [4, 1],
    [1, 3], [2, 4], [3, 1], [4, 2]
  ];
  const lineupSize = 4;
  const legacyChangesPerSide = 2;
  const blankMove = () => [0, 0];
  const reserveSlots = [5, 6, 7, 8, 9];
  const rosterSize = reserveSlots.at(-1);
  const legacyRosterSize = 6;
  const sides = ['home', 'away'];
  const disciplines = ['301 Single out', '301 Master out', '501 Master out', '501 Double out'];
  const penaltyLimit = 10;
  const defaultPenalties = [
    { name: 'Unter 36 Punkte geworfen', cents: 50, group: false },
    { name: 'Unter 11 Punkte geworfen', cents: 100, group: false },
    { name: 'Lakritz werfen', cents: 100, group: false },
    { name: 'Mit Bull-off ausgemacht', cents: 200, group: false },
    { name: 'Ohne Trikot spielen', cents: 250, group: false },
    { name: '180/171/162', cents: 100, group: true }
  ];
  const reportFields = ['league', 'number', 'highScore', 'highFinish', 'shortGame', 'bullEye', 'notes'];
  const dateOnly = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
  const today = () => dateOnly(new Date());
  const dateLabel = date => new Intl.DateTimeFormat('de-DE', { dateStyle: 'long' })
    .format(new Date(date + 'T12:00:00'));
  const validDate = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const newDay = (date = today(), title = 'Dart Spieltag') =>
    ({ id: crypto.randomUUID(), date, title, fine: null, report: null });
  const initial = () => {
    const day = newDay();
    return { activeId: day.id, config: { clubName: '', league: '', discipline: disciplines[0], penalties: structuredClone(defaultPenalties) }, members: [], days: [day] };
  };
  const blankSlot = () => ({ id: '', name: '', pass: '' });
  const blankTeam = () => ({
    name: '', captain: '', roster: Array.from({ length: rosterSize }, blankSlot)
  });
  const blankReport = (clubName = '', { league = '', discipline = disciplines[0] } = {}) => ({
    role: 'home',
    ...Object.fromEntries(reportFields.map(key => [key, ''])),
    league, discipline,
    home: { ...blankTeam(), name: clubName }, away: blankTeam(),
    scores: pairings.map(() => [0, 0]),
    changes: Array.from({ length: 3 }, () => Object.fromEntries(
      sides.map(side => [side, Array.from({ length: lineupSize }, blankMove)])
    ))
  });
  function fineForDay(day, members, Ledger) {
    const fine = day.fine || { sessionTitle: day.title, date: dateLabel(day.date), players: [], history: [] };
    const existing = new Set(fine.players.map(player => player.id));
    return {
      ...fine,
      players: [...fine.players, ...members.filter(member => !existing.has(member.id))
        .map(member => Ledger.emptyPlayer(member.id, member.name))]
    };
  }
  const memberName = (members, id) => members.find(member => member.id === id)?.name || '';
  const inRange = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
  const exactArray = (value, length, check) => Array.isArray(value) && value.length === length && value.every(check);
  const string = value => typeof value === 'string';
  const name = value => string(value) && Boolean(value.trim());
  const id = value => string(value) && /^[\w-]{1,96}$/.test(value);
  const uniqueIds = values => new Set(values.map(item => item.id)).size === values.length;

  function validateReport(report, memberIds) {
    if (!report || !sides.includes(report.role) || !disciplines.includes(report.discipline) ||
        !reportFields.every(key => string(report[key]))) return false;
    const teamsValid = sides.every(side => {
      const team = report[side];
      const club = side === report.role;
      if (!team || !string(team.name) || !string(team.captain) ||
          (club && team.captain && !memberIds.has(team.captain))) return false;
      const size = team.roster?.length;
      return (size === rosterSize || size === legacyRosterSize) &&
        exactArray(team.roster, size, slot => slot && string(slot.name) && string(slot.pass) &&
          (club ? slot.id === '' || memberIds.has(slot.id) : slot.id === '') &&
          (club ? slot.name === '' : true)) &&
        uniqueIds(team.roster.filter(slot => slot.id));
    });
    return teamsValid && exactArray(report.scores, 16, score =>
      exactArray(score, 2, value => inRange(value, 2)) && score[0] + score[1] <= 3) &&
      exactArray(report.changes, 3, change => change && sides.every(side => {
        const size = change[side]?.length;
        return (size === lineupSize || size === legacyChangesPerSide) &&
          exactArray(change[side], size, move => exactArray(move, 2, Number.isInteger) &&
            inRange(move[0], lineupSize) && (move[1] === 0 ||
              (reserveSlots.includes(move[1]) && move[1] <= report[side].roster.length)));
      }));
  }

  const validClubName = value => string(value) && value.length <= 100 && value === value.trim() && !/[\r\n]/.test(value);

  function validConfig(config, Ledger) {
    return validClubName(config?.clubName) &&
      (config.league === undefined || validClubName(config.league)) &&
      (config.discipline === undefined || disciplines.includes(config.discipline)) &&
      (config.penalties === undefined || (Array.isArray(config.penalties) &&
        config.penalties.length <= penaltyLimit && config.penalties.every(penalty =>
          penalty && validClubName(penalty.name) && penalty.name &&
          Ledger.validCents(penalty.cents) && penalty.cents > 0 && typeof penalty.group === 'boolean')));
  }

  function validate(data, Ledger) {
    if (!data || (data.config !== undefined && !validConfig(data.config, Ledger)) ||
        !Array.isArray(data.members) || !data.members.every(member =>
        member && id(member.id) && name(member.name) && typeof member.fineRoster === 'boolean') ||
        !uniqueIds(data.members) || !Array.isArray(data.days) || !data.days.length) return false;
    const memberIds = new Set(data.members.map(member => member.id));
    return data.days.every(day => day && id(day.id) && validDate(day.date) && name(day.title) &&
      (day.statsExcluded === undefined || typeof day.statsExcluded === 'boolean') &&
      (day.fine === null || (day.fine.sessionTitle === day.title && day.fine.date === dateLabel(day.date) &&
        Ledger.validate({ ...day.fine, archive: [] }) &&
        day.fine.players.every(player => memberIds.has(player.id)) &&
        day.fine.history.every(item => memberIds.has(item.playerId)))) &&
      (day.report === null || validateReport(day.report, memberIds))) &&
      uniqueIds(data.days) && data.days.some(day => day.id === data.activeId);
  }

  function upgrade(data) {
    const reports = [...data.days].reverse().sort((a, b) => b.date.localeCompare(a.date))
      .map(day => day.report).filter(Boolean);
    if (data.config === undefined) {
      const latest = reports.find(report => report[report.role].name.trim());
      const clubName = latest?.[latest.role].name.trim() || '';
      data.config = { clubName: validClubName(clubName) ? clubName : '' };
    }
    const league = reports.find(report => validClubName(report.league.trim()) && report.league.trim())?.league;
    data.config.league ??= league?.trim() || '';
    data.config.discipline ??= reports[0]?.discipline || disciplines[0];
    data.config.penalties ??= structuredClone(defaultPenalties);
    for (const { report } of data.days) {
      if (!report) continue;
      for (const side of sides) {
        const roster = report[side].roster;
        while (roster.length < rosterSize) roster.push(blankSlot());
        for (const change of report.changes) {
          while (change[side].length < lineupSize) change[side].push(blankMove());
        }
      }
    }
    return data;
  }

  function renameFinePlayers(data, names) {
    if (!names.size) return;
    for (const { fine } of data.days) {
      if (!fine) continue;
      for (const player of fine.players) player.name = names.get(player.id) ?? player.name;
      for (const item of fine.history) item.playerName = names.get(item.playerId) ?? item.playerName;
    }
  }

  function fixtures(report) {
    const slots = { home: [1, 2, 3, 4], away: [1, 2, 3, 4] };
    return pairings.map(([home, away], index) => {
      if (index && index % 4 === 0) {
        const change = report.changes[index / 4 - 1];
        for (const side of sides) {
          for (const [out, incoming] of change[side]) {
            if (out && incoming && !slots[side].includes(incoming) &&
                (report[side].roster[incoming - 1].id || report[side].roster[incoming - 1].name.trim())) {
              slots[side][out - 1] = incoming;
            }
          }
        }
      }
      return { home: slots.home[home - 1], away: slots.away[away - 1],
        score: report.scores[index], complete: report.scores[index].includes(2) };
    });
  }

  function swapSides(report) {
    [report.home, report.away] = [report.away, report.home];
    report.scores = pairings.map(([home, away], index) => {
      const start = Math.floor(index / 4) * 4;
      const reverse = pairings.slice(start, start + 4)
        .findIndex(([h, a]) => h === away && a === home);
      return [...report.scores[start + reverse]].reverse();
    });
    report.changes = report.changes.map(({ home, away }) => ({ home: away, away: home }));
    report.role = report.role === 'home' ? 'away' : 'home';
  }

  function legacyDate(label) {
    if (validDate(label)) return label;
    const months = Array.from({ length: 12 }, (_, index) =>
      new Date(2020, index, 1).toLocaleDateString('de-DE', { month: 'long' }));
    const match = /(?:^|, )([0-9]{1,2})\. ([\p{L}]+) ([0-9]{4})$/u.exec(label);
    if (match) {
      const month = months.indexOf(match[2]) + 1;
      const date = match[3] + '-' + String(month).padStart(2, '0') + '-' + match[1].padStart(2, '0');
      if (validDate(date)) return date;
    }
    throw new Error('Unbekanntes Datum der Strafkasse');
  }

  function importFine(data, backup, Ledger) {
    if (!Ledger.validate(backup)) throw new Error('Ungültige Strafkassen-Sicherung');
    const next = structuredClone(data);
    const { archive, ...current } = structuredClone(backup);
    const externalIds = new Map();
    const key = name => name.trim().toLocaleLowerCase('de-DE');
    for (const session of [...archive, current]) {
      const day = newDay(legacyDate(session.date), session.sessionTitle.trim() || 'Dart Spieltag');
      const ids = new Map();
      const used = new Set();
      function resolve(oldId, name, present) {
        if (ids.has(oldId)) return ids.get(oldId);
        const externalKey = oldId + ':' + key(name);
        let member = externalIds.get(externalKey) ||
          next.members.find(member => key(member.name) === key(name) && !used.has(member.id));
        if (!member || used.has(member.id)) {
          member = { id: crypto.randomUUID(), name: name.trim() || 'Ehemaliger Spieler', fineRoster: false };
          next.members.push(member);
        }
        if (session === current && present) member.fineRoster = true;
        externalIds.set(externalKey, member);
        ids.set(oldId, member.id);
        used.add(member.id);
        return member.id;
      }
      for (const player of session.players) resolve(player.id, player.name, true);
      for (const item of session.history) resolve(item.playerId, item.playerName, false);
      for (const player of session.players) {
        player.id = ids.get(player.id);
        for (const penalty of player.penalties) {
          if (penalty.scorerId) penalty.scorerId = resolve(penalty.scorerId, '', false);
        }
      }
      for (const item of session.history) item.playerId = ids.get(item.playerId);
      day.fine = { ...session, sessionTitle: day.title, date: dateLabel(day.date) };
      next.days.push(day);
      next.activeId = day.id;
    }
    return next;
  }

  function totals(report) {
    const totals = { games: [0, 0], sets: [0, 0] };
    for (const score of report.scores) {
      for (const i of [0, 1]) {
        totals.sets[i] += score[i];
        if (score[i] === 2) totals.games[i]++;
      }
    }
    return totals;
  }

  function statistics(data, { from = '', to = '', player = '' } = {}) {
    const rows = new Map(data.members.filter(member => !player || member.id === player)
      .map(member => [member.id, { id: member.id, name: member.name, days: 0, lineup: 0, reserve: 0, singles: 0 }]));
    for (const day of data.days) {
      const { report, date } = day;
      if (!report || day.statsExcluded || (from && date < from) || (to && date > to)) continue;
      const roster = report[report.role].roster;
      const lineup = new Set(roster.slice(0, 4).map(slot => slot.id));
      const reserves = new Set(roster.slice(4).map(slot => slot.id));
      for (const memberId of new Set([...lineup, ...reserves])) {
        const row = rows.get(memberId);
        if (!row) continue;
        row.days++;
        row.lineup += Number(lineup.has(memberId));
        row.reserve += Number(reserves.has(memberId));
      }
      for (const fixture of fixtures(report)) {
        if (!fixture.complete) continue;
        const row = rows.get(roster[fixture[report.role] - 1].id);
        if (row) row.singles++;
      }
    }
    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  return { sides, reserveSlots, disciplines, penaltyLimit, reportFields, today, dateLabel, validDate, newDay, initial, blankReport,
    fineForDay, memberName, validate, validClubName, upgrade, renameFinePlayers, fixtures, swapSides, importFine, totals, statistics };
})();

if (typeof module !== 'undefined') module.exports = ClubModel;
