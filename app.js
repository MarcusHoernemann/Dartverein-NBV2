'use strict';

(() => {
  const model = ClubModel;
  const $ = id => document.getElementById(id);
  const storageKey = 'dartverein-nbv2-v1';
  const frame = $('fine-frame');
  let raw = null;
  let data = model.initial();
  let readable = true;
  let editingDay = false;
  let view = 'fine';

  function status(message, error = false, element = $('status')) {
    element.textContent = message;
    element.hidden = !message;
    element.classList.toggle('error', error);
  }

  try {
    raw = localStorage.getItem(storageKey);
    if (raw !== null) {
      const stored = JSON.parse(raw);
      if (!model.validate(stored, Ledger)) throw new Error('Ungültiger Datenstand');
      data = model.upgrade(stored);
    }
  } catch {
    readable = false;
    status('Die lokalen Daten konnten nicht gelesen werden. Eine gültige Sicherung kann sie wiederherstellen.', true);
  }

  function save(next, restoring = false) {
    try {
      if (!readable && !restoring) throw new Error('Wiederherstellung erforderlich');
      if (localStorage.getItem(storageKey) !== raw) {
        status('Ein anderes Fenster hat Änderungen gespeichert. Lade die App neu und wiederhole die Eingabe.', true);
        return false;
      }
      if (!model.validate(next, Ledger)) throw new Error('Ungültiger Datenstand');
      const serialized = JSON.stringify(next);
      localStorage.setItem(storageKey, serialized);
      raw = serialized;
      data = next;
      readable = true;
      return true;
    } catch {
      status('Speichern fehlgeschlagen. Der bisherige Stand bleibt erhalten.', true);
      return false;
    }
  }

  const activeDay = (state = data) => state.days.find(day => day.id === state.activeId);
  const nameKey = name => name.trim().toLocaleLowerCase('de-DE');
  const clubName = () => data.config.clubName;
  const reportDefaults = () => ({ league: data.config.league, discipline: data.config.discipline });
  const fineView = () => frame.contentWindow?.FineView;
  const pdfLabel = day => `${model.dateLabel(day.date)} · ${day.title}`;

  function getFine() {
    const day = activeDay();
    return structuredClone({
      ...model.fineForDay(day, data.members, Ledger),
      archive: data.days.filter(other => other.id !== day.id && other.fine).map(other => other.fine)
    });
  }

  function saveFine(session) {
    const next = structuredClone(data);
    const day = activeDay(next);
    day.title = session.sessionTitle;
    day.fine = structuredClone({
      sessionTitle: day.title, date: model.dateLabel(day.date),
      players: session.players, history: session.history
    });
    if (!save(next)) return false;
    renderDayPicker();
    renderReport();
    return true;
  }

  function saveReport(report) {
    const next = structuredClone(data);
    activeDay(next).report = report;
    const saved = save(next);
    if (saved) refreshExports();
    return saved;
  }

  function changeDate(date) {
    if (!model.validDate(date)) return false;
    const next = structuredClone(data);
    const day = activeDay(next);
    day.date = date;
    if (day.fine) day.fine.date = model.dateLabel(date);
    if (!save(next)) return false;
    renderDayPicker();
    fineView()?.syncHeader();
    return true;
  }

  function createDay(date, title) {
    const next = structuredClone(data);
    const day = model.newDay(date, title);
    next.activeId = day.id;
    next.days.push(day);
    if (!save(next)) return false;
    renderAll();
    return true;
  }

  function renderDayPicker() {
    const days = [...data.days].reverse().sort((a, b) => b.date.localeCompare(a.date));
    const options = days.map(day => new Option(pdfLabel(day), day.id));
    options.push(new Option('+ Neuer Spieltag', ''));
    $('day-picker').replaceChildren(...options);
    $('day-picker').value = data.activeId;
  }

  function renderClub() {
    $('club-label').textContent = clubName();
    $('club-label').hidden = !clubName();
  }

  function renderReport() {
    ReportView.render(activeDay(), data.members, clubName(), reportDefaults());
  }

  function refreshExports() {
    $('fine-pdf').disabled = !fineView();
    $('report-pdf').disabled = !activeDay().report;
    $('combined-pdf').disabled = !fineView() || !activeDay().report;
  }

  function renderAll() {
    renderClub();
    renderDayPicker();
    renderReport();
    fineView()?.loadData();
    refreshExports();
    if (view === 'stats') renderStats();
  }

  function changeView(next) {
    view = next;
    $('fine-pane').hidden = view !== 'fine' && view !== 'both';
    $('report-pane').hidden = view !== 'report' && view !== 'both';
    $('stats-pane').hidden = view !== 'stats';
    $('day-exports').hidden = view === 'stats';
    $('workspace').classList.toggle('both', view === 'both');
    document.querySelectorAll('[data-view]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    if (view === 'stats') renderStats();
  }

  function openDayDialog(edit) {
    editingDay = edit;
    const day = activeDay();
    $('day-title').textContent = edit ? 'Spieltag bearbeiten' : 'Neuer Spieltag';
    $('day-edit-hint').hidden = !edit;
    $('day-start-hint').hidden = edit;
    $('day-start-from-edit').hidden = !edit;
    $('day-submit').textContent = edit ? 'Speichern' : 'Spieltag starten';
    $('day-name').value = edit ? day.title : 'Dart Spieltag';
    $('day-date').value = edit ? day.date : model.today();
    $('day-dialog').showModal();
  }

  function addMemberField(member) {
    const list = $('member-list');
    const label = document.createElement('label');
    label.textContent = `Spieler ${list.children.length + 1}`;
    const field = document.createElement('input');
    field.maxLength = 100;
    field.value = member?.name || '';
    field.dataset.memberId = member?.id || '';
    label.append(field);
    list.append(label);
    return field;
  }

  function statsFilter() {
    return { from: $('stats-from').value, to: $('stats-to').value, player: $('stats-player').value };
  }

  const statsHeaders = ['Spieler', 'Ligaspieltage', 'Aufstellungen', 'Reserve', 'Einzel'];
  function statRows() {
    const filters = statsFilter();
    if (filters.from && filters.to && filters.from > filters.to) return null;
    return model.statistics(data, filters).map(row => [row.name, row.days, row.lineup, row.reserve, row.singles]);
  }

  function renderStats() {
    const player = $('stats-player').value;
    const names = [...data.members].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    $('stats-player').replaceChildren(new Option('Alle Spieler', ''),
      ...names.map(member => new Option(member.name, member.id)));
    $('stats-player').value = names.some(member => member.id === player) ? player : '';
    const rows = statRows();
    const message = rows === null ? 'Das Bis-Datum muss am oder nach dem Von-Datum liegen.'
      : rows.length ? '' : 'Im Spielerkader sind noch keine Spieler eingetragen.';
    status(message, rows === null, $('stats-empty'));
    $('stats-pdf').disabled = !rows?.length;
    $('stats-reset').disabled = !readable || !data.days.some(day => day.report && !day.statsExcluded);
    $('stats-table').hidden = !rows?.length;
    $('stats-table').tBodies[0].replaceChildren(...(rows || []).map(values => {
      const row = document.createElement('tr');
      values.forEach(value => { row.insertCell().textContent = value; });
      return row;
    }));
  }

  function exportPdf(kind) {
    try {
      const day = activeDay();
      const doc = new window.jspdf.jsPDF();
      if (kind === 'fine' || kind === 'both') fineView().writePdf(doc);
      if (kind === 'both') doc.addPage();
      if (kind === 'report' || kind === 'both') ReportView.writePdf(doc, day, data.members);
      if (kind === 'stats') {
        const filters = statsFilter();
        doc.setFontSize(18);
        doc.text('Ligaeinsätze', 14, 18);
        doc.setFontSize(10);
        const clubLines = clubName() ? doc.splitTextToSize(clubName(), 182) : [];
        if (clubLines.length) doc.text(clubLines, 14, 26);
        const dateY = 26 + clubLines.length * 5;
        doc.text([`Von ${filters.from ? model.dateLabel(filters.from) : 'Beginn'}`,
          `bis ${filters.to ? model.dateLabel(filters.to) : 'Ende des erfassten Zeitraums'}`].join(' '), 14, dateY);
        doc.autoTable({ startY: dateY + 6, head: [statsHeaders], body: statRows() });
      }
      const fileNames = { fine: 'Strafkasse', report: 'Spielbericht', both: 'Spieltag', stats: 'Ligaeinsaetze' };
      doc.save(`Dartdesk-${fileNames[kind]}-${kind === 'stats' ? model.today() : day.date}.pdf`);
    } catch {
      status('PDF konnte nicht erstellt werden.', true);
    }
  }

  function exportBackup() {
    if (!readable) return status('Die lokalen Daten konnten nicht gelesen werden.', true, $('backup-status'));
    const url = URL.createObjectURL(new Blob([JSON.stringify({
      format: 'dartverein-nbv2', version: 1, data
    }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Dartdesk-Sicherung-${model.today()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importBackup(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (backup?.version !== 1 || !['dartverein-nbv2', 'nbv-strafkasse'].includes(backup.format)) {
        throw new Error('Sicherungsformat');
      }
      const next = backup.format === 'nbv-strafkasse'
        ? model.importFine(data, backup.data, Ledger) : backup.data;
      if (!model.validate(next, Ledger)) throw new Error('Sicherungsdaten');
      const message = backup.format === 'nbv-strafkasse'
        ? 'Bisherige Strafkassen-Spieltage zusätzlich importieren?'
        : 'Sicherung wiederherstellen? Vereinsname, Kader und alle lokalen Spieltage werden ersetzt.';
      if (!window.confirm(message)) return;
      if (!save(model.upgrade(next), true)) return status('Die Sicherung konnte nicht gespeichert werden.', true, $('backup-status'));
      renderAll();
      status('');
      status('Sicherung geladen.', false, $('backup-status'));
    } catch {
      status('Ungültige oder nicht unterstützte Sicherung.', true, $('backup-status'));
    }
  }

  window.ClubApp = {
    getFine, saveFine, openClub: () => $('open-club').click(), activeDay: () => structuredClone(activeDay()),
    members: () => data.members, clubName, reportDefaults, saveReport, changeDate, status,
    penalties: () => structuredClone(data.config.penalties),
    canReload: () => fineView()?.canReload() !== false &&
      !document.querySelector('dialog[open]')
  };

  ReportView.bind(window.ClubApp);
  $('edit-day').onclick = () => openDayDialog(true);
  $('day-form').onsubmit = event => {
    event.preventDefault();
    const title = $('day-name').value.trim();
    const date = $('day-date').value;
    if (!title || !model.validDate(date)) return;
    if (editingDay && event.submitter !== $('day-start-from-edit')) {
      const next = structuredClone(data);
      const day = activeDay(next);
      Object.assign(day, { title, date });
      if (day.fine) Object.assign(day.fine, { sessionTitle: title, date: model.dateLabel(date) });
      if (!save(next)) return;
      renderDayPicker();
      renderReport();
      fineView()?.syncHeader();
    } else {
      if (fineView()?.canReload() === false && !window.confirm('Offene Eingaben in der Strafkasse verwerfen?')) return;
      if (!createDay(date, title)) return;
      status('Neuer Spieltag gestartet. Frühere Spieltage und ihre PDF-Exporte bleiben in der Spieltagsauswahl verfügbar.');
    }
    $('day-dialog').close();
  };

  $('day-picker').onchange = event => {
    const picker = event.currentTarget;
    if (picker.value === '') {
      picker.value = data.activeId;
      openDayDialog(false);
      return;
    }
    const next = structuredClone(data);
    next.activeId = picker.value;
    if (fineView()?.canReload() === false && !window.confirm('Offene Eingaben in der Strafkasse verwerfen?')) {
      renderDayPicker();
      return;
    }
    if (!save(next)) return renderDayPicker();
    renderAll();
  };

  $('club-discipline').replaceChildren(...model.disciplines.map(value => new Option(value, value)));
  $('open-club').onclick = () => {
    $('club-name').value = clubName();
    $('club-league').value = data.config.league;
    $('club-discipline').value = data.config.discipline;
    const penaltyList = $('penalty-list');
    penaltyList.replaceChildren();
    for (let index = 0; index < model.penaltyLimit; index++) {
      const row = $('penalty-row').content.cloneNode(true);
      const penalty = data.config.penalties[index];
      row.querySelector('.penalty-name').setAttribute('aria-label', `Name der Strafe ${index + 1}`);
      row.querySelector('.penalty-amount').setAttribute('aria-label', `Betrag der Strafe ${index + 1} in Euro`);
      if (penalty) {
        row.querySelector('.penalty-name').value = penalty.name;
        row.querySelector('.penalty-amount').value = (penalty.cents / 100).toFixed(2).replace('.', ',');
        row.querySelector('[type=checkbox]').checked = penalty.group;
      }
      penaltyList.append(row);
    }
    $('member-list').replaceChildren();
    data.members.forEach(addMemberField);
    addMemberField();
    status('', false, $('club-status'));
    $('club-dialog').showModal();
  };
  $('add-member').onclick = () => addMemberField().focus();
  $('club-form').oninput = () => status('', false, $('club-status'));
  $('club-form').onsubmit = event => {
    event.preventDefault();
    const name = $('club-name').value.trim();
    const league = $('club-league').value.trim();
    const discipline = $('club-discipline').value;
    if (!model.validClubName(name) || !model.validClubName(league)) return;
    const penalties = [];
    for (const row of $('penalty-list').children) {
      const nameField = row.querySelector('.penalty-name');
      const amountField = row.querySelector('.penalty-amount');
      const penaltyName = nameField.value.trim();
      const group = row.querySelector('[type=checkbox]').checked;
      if (!penaltyName && !amountField.value.trim() && !group) continue;
      const cents = Ledger.parseMoney(amountField.value);
      if (!penaltyName || !cents) {
        status('Bitte gib für jede verwendete Strafe einen Namen und einen Betrag größer als 0 € ein.',
          true, $('club-status'));
        (penaltyName ? amountField : nameField).focus();
        return;
      }
      penalties.push({ name: penaltyName, cents, group });
    }
    const existing = new Map(data.members.map(member => [member.id, member]));
    const entries = Array.from($('member-list').querySelectorAll('input'), field => ({
      field, name: field.value.trim(), member: existing.get(field.dataset.memberId)
    })).filter(entry => entry.member || entry.name);
    const counts = new Map();
    for (const entry of entries) {
      const key = nameKey(entry.name);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const invalid = entries.find(entry => !entry.name ||
      (nameKey(entry.member?.name || '') !== nameKey(entry.name) && counts.get(nameKey(entry.name)) > 1));
    if (invalid) {
      status(invalid.name ? 'Dieser Name ist bereits im Kader.' : 'Bitte gib den Spielernamen ein.',
        true, $('club-status'));
      invalid.field.focus();
      return;
    }
    const next = structuredClone(data);
    next.config = { clubName: name, league, discipline, penalties };
    const report = activeDay(next).report;
    if (report) {
      if (league !== data.config.league) report.league = league;
      if (discipline !== data.config.discipline) report.discipline = discipline;
    }
    next.members = entries.map(({ member, name }) => member
      ? { ...member, name } : { id: Ledger.newId(), name, fineRoster: false });
    const renamed = new Map(entries.filter(({ member, name }) => member && member.name !== name)
      .map(({ member, name }) => [member.id, name]));
    model.renameFinePlayers(next, renamed);
    if (!save(next)) {
      status('Die Vereinsdaten konnten nicht gespeichert werden.', true, $('club-status'));
      return;
    }
    $('club-dialog').close();
    renderClub();
    renderReport();
    fineView()?.refreshRoster();
    if (view === 'stats') renderStats();
  };
  $('open-backup').onclick = () => {
    status('', false, $('backup-status'));
    $('backup-dialog').showModal();
  };
  $('backup-export').onclick = exportBackup;
  $('backup-import').onclick = () => $('backup-file').click();
  $('backup-file').onchange = importBackup;
  document.querySelectorAll('[data-close]').forEach(button => {
    button.onclick = () => button.closest('dialog').close();
  });
  document.querySelectorAll('[data-view]').forEach(button => {
    button.onclick = () => changeView(button.dataset.view);
  });
  for (const field of ['stats-from', 'stats-to', 'stats-player']) $(field).onchange = renderStats;
  $('stats-reset').onclick = () => {
    if (!window.confirm('Komplette Einsatzstatistik auf null setzen? Das gilt für alle Spieler und Zeiträume. Die Spielberichte und Strafkassenbuchungen bleiben gespeichert.')) return;
    const next = structuredClone(data);
    for (const day of next.days) {
      if (day.report) day.statsExcluded = true;
    }
    if (!save(next)) return;
    for (const field of ['stats-from', 'stats-to', 'stats-player']) $(field).value = '';
    renderStats();
    status('Die Einsatzstatistik wurde auf null gesetzt. Neue Spielberichte werden wieder gezählt.');
  };
  for (const [id, kind] of Object.entries({
    'fine-pdf': 'fine', 'report-pdf': 'report', 'combined-pdf': 'both', 'stats-pdf': 'stats'
  })) $(id).onclick = () => exportPdf(kind);

  frame.onload = refreshExports;
  frame.src = './fine.html';
  renderAll();
})();
