'use strict';

const Ledger = (() => {
  const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  const maxCents = 100_000_000;
  const validCents = value => Number.isSafeInteger(value) && Math.abs(value) <= maxCents;
  const nonnegative = value => validCents(value) && value >= 0;
  const string = value => typeof value === 'string';
  const id = value => string(value) && /^[a-zA-Z0-9_-]{1,96}$/.test(value);
  const newId = () => crypto.randomUUID();
  const money = cents => euroFormat.format(cents / 100);
  const dateLabel = () => new Date().toLocaleDateString('de-DE', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  function parseMoney(value) {
    const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
    if (!match) return null;
    const cents = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    return nonnegative(cents) ? cents : null;
  }

  function initialSession(names = []) {
    return {
      sessionTitle: 'Dart Spieltag',
      date: dateLabel(),
      players: names.map((name, index) => emptyPlayer('p' + (index + 1), name)),
      history: []
    };
  }

  function emptyPlayer(id, name) {
    return { id, name, participating: true, fineCents: 0, paidCents: 0, penalties: [] };
  }

  function migrateLegacy(session) {
    const cents = amount => {
      if (!Number.isFinite(amount)) throw new Error('Ungültiger Altbetrag');
      return Math.round(amount * 100);
    };
    return {
      sessionTitle: session.sessionTitle,
      date: session.date,
      players: session.players.map(player => ({
        ...emptyPlayer(player.id, player.name),
        fineCents: cents(player.total),
        paidCents: player.paid ? cents(player.total) : 0,
        penalties: player.penalties.map(penalty => ({
          id: penalty.id,
          cents: cents(penalty.amount),
          reason: penalty.reason,
          timestamp: penalty.timestamp
        }))
      })),
      history: session.history.map(item => ({
        playerId: item.playerId,
        playerName: item.playerName,
        cents: cents(item.amount),
        reason: item.reason,
        time: item.time
      })),
      archive: []
    };
  }

  function validateSession(session) {
    if (!session || !string(session.sessionTitle) || !string(session.date) ||
        !Array.isArray(session.players) || !Array.isArray(session.history)) return false;

    const playerIds = new Set();
    const penaltyIds = new Set();
    return session.players.every(player => {
      if (!player || !id(player.id) || playerIds.has(player.id) || !string(player.name) ||
          !player.name.trim() || typeof player.participating !== 'boolean' ||
          !nonnegative(player.fineCents) || !nonnegative(player.paidCents) ||
          !Array.isArray(player.penalties) ||
          (!player.participating && (player.fineCents || player.penalties.length))) return false;
      playerIds.add(player.id);
      return player.penalties.every(penalty => {
        if (!penalty || !id(penalty.id) || penaltyIds.has(penalty.id) ||
            !nonnegative(penalty.cents) || !string(penalty.reason) ||
            (penalty.order !== undefined && !nonnegative(penalty.order)) ||
            !string(penalty.timestamp) || !Number.isFinite(Date.parse(penalty.timestamp)) ||
            (penalty.group !== undefined && (!id(penalty.group) || !id(penalty.scorerId)))) return false;
        penaltyIds.add(penalty.id);
        return true;
      });
    }) && session.history.every(item => item && id(item.playerId) && string(item.playerName) &&
      validCents(item.cents) && string(item.reason) && string(item.time));
  }

  function validate(data) {
    return validateSession(data) && Array.isArray(data.archive) && data.archive.every(validateSession);
  }

  const due = (player, average) => player.participating ? player.fineCents : average;
  const outstanding = (player, average) => Math.max(0, due(player, average) - player.paidCents);

  function stats(session) {
    const fined = session.players.filter(player => player.participating && player.fineCents > 0);
    const fineTotal = fined.reduce((sum, player) => sum + player.fineCents, 0);
    const average = fined.length ? Math.round(fineTotal / fined.length) : 0;
    const absentCount = session.players.filter(player => !player.participating).length;
    const highest = fined.reduce((highest, player) =>
      !highest || player.fineCents > highest.fineCents ? player : highest, null);
    return {
      fineTotal, average, absentCount, highest, finedCount: fined.length,
      total: fineTotal + absentCount * average,
      open: session.players.reduce((sum, player) => sum + outstanding(player, average), 0),
      paidCount: session.players.filter(player => due(player, average) > 0 && !outstanding(player, average)).length
    };
  }

  function log(session, player, cents, reason, time = new Date()) {
    session.history.push({
      playerId: player.id, playerName: player.name, cents, reason,
      time: time.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    });
  }

  function book(session, players, cents, reason, scorerId) {
    if (!nonnegative(cents) || cents === 0 || !players.length ||
        players.some(player => !player.participating || !nonnegative(player.fineCents + cents))) return false;

    const timestamp = new Date();
    const order = session.players.reduce((max, player) =>
      player.penalties.reduce((max, penalty) => Math.max(max, penalty.order || 0), max), 0) + 1;
    const group = scorerId ? newId() : undefined;
    for (const player of players) {
      player.penalties.push({
        id: newId(), cents, reason, order, timestamp: timestamp.toISOString(),
        ...(group ? { group, scorerId } : {})
      });
      player.fineCents += cents;
      log(session, player, cents, reason, timestamp);
    }
    return true;
  }

  function undo(session, playerId) {
    const candidates = session.players.flatMap(player => player.penalties.filter(penalty =>
      player.id === playerId || penalty.scorerId === playerId));
    const latest = candidates.reduce((current, penalty) => {
      if (!current) return penalty;
      if (penalty.order || current.order) {
        return (penalty.order || 0) >= (current.order || 0) ? penalty : current;
      }
      return penalty.timestamp >= current.timestamp ? penalty : current;
    }, null);
    if (!latest) return false;

    for (const player of session.players) {
      const previousLength = player.penalties.length;
      player.penalties = player.penalties.filter(penalty => {
        if (penalty.id !== latest.id && (!latest.group || penalty.group !== latest.group)) return true;
        const change = previousLength === 1 ? player.fineCents : Math.min(player.fineCents, penalty.cents);
        player.fineCents -= change;
        log(session, player, -change, 'Storno: ' + penalty.reason);
        return false;
      });
    }
    return true;
  }

  function breakdown(player) {
    const types = new Map();
    for (const penalty of player.penalties) {
      const legacyGroup = penalty.order === undefined &&
        (penalty.id.startsWith('pen_180_') || /^180er-Strafe \(.*traf Maximum!\)$/.test(penalty.reason));
      const reason = penalty.group || legacyGroup ? '180 / 171 / 162' : penalty.reason.trim();
      const key = reason.toLocaleLowerCase('de-DE');
      if (!types.has(key)) types.set(key, { reason, count: 0 });
      types.get(key).count++;
    }
    return [...types.values()].sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'de'));
  }

  function nextSession(data) {
    const { archive, ...session } = data;
    const hasActivity = session.history.length || session.players.length;
    return {
      ...initialSession(),
      sessionTitle: session.sessionTitle,
      players: session.players.map(player => emptyPlayer(player.id, player.name)),
      archive: hasActivity ? [...archive, session] : archive
    };
  }

  return { newId, money, parseMoney, validCents, initialSession, emptyPlayer, migrateLegacy, validate,
    due, outstanding, stats, log, book, undo, breakdown, nextSession };
})();

if (typeof module !== 'undefined') module.exports = Ledger;
