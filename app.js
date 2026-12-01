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
  const findMember = name => data.members.find(member =>
    member.name.toLocaleLowerCase('de-DE') === name.trim().toLocaleLowerCase('de-DE'))?.id;
  const clubName = () => data.config.clubName;
  const fineView = () => frame.contentWindow?.FineView;
  const pdfLabel = day => `${model.dateLabel(day.date)} · ${day.title}`;

  function getFine() {
    const day = activeDay();
    return structuredClone({
      ...(day.fine || model.blankFine(day, data.members, Ledger)),
      archive: data.days.filter(other => other.id !== day.id && other.fine).map(other => other.fine)
    });
  }

  function saveFine(session) {
    const next = structuredClone(data);
    const day = activeDay(next);
    const rosterIds = new Set(session.players.map(player => player.id));
    const previousIds = new Set((day.fine || model.blankFine(day, next.members, Ledger)).players.map(player => player.id));
    for (const player of session.players) {
      const member = next.members.find(member => member.id === player.id);
      if (member) {
        if (!previousIds.has(player.id)) member.fineRoster = true;
      } else next.members.push({ id: player.id, name: player.name, fineRoster: true });
    }
    for (const member of next.members) {
      if (previousIds.has(member.id) && !rosterIds.has(member.id)) member.fineRoster = false;
    }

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

  function createDay(date, title, fromFine = false) {
    const next = structuredClone(data);
    const previous = activeDay(next);
    if (fromFine && !previous.fine) previous.fine = model.blankFine(previous, next.members, Ledger);
    const day = model.newDay(date, title);
    if (fromFine) day.fine = model.blankFine(day, next.members, Ledger);
    next.activeId = day.id;
    next.days.push(day);
    if (!save(next)) return false;
    renderAll();
    return true;
  }

  function renderDayPicker() {
    const days = [...data.days].reverse().sort((a, b) => b.date.localeCompare(a.date));
    $('day-picker').replaceChildren(...days.map(day => new Option(pdfLabel(day), day.id)));
    $('day-picker').value = data.activeId;
  }

  function renderClub() {
    $('club-label').textContent = clubName();
    $('club-label').hidden = !clubName();
  }

  function renderReport() {
    ReportView.render(activeDay(), data.members, clubName());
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
    $('day-name').value = edit ? day.title : 'Dart Spieltag';
    $('day-date').value = edit ? day.date : model.today();
    $('day-dialog').showModal();
  }

  function renderMembers() {
    $('member-list').replaceChildren(...data.members.map(member => {
      const item = document.createElement('li');
      item.textContent = member.name;
      return item;
    }));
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
      doc.save(`Dart-Spieltag-${fileNames[kind]}-${kind === 'stats' ? model.today() : day.date}.pdf`);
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
    link.download = `Dart-Spieltag-Sicherung-${model.today()}.json`;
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
    getFine, saveFine, findMember, activeDay: () => structuredClone(activeDay()),
    members: () => data.members, clubName, saveReport, changeDate, status,
    nextDay: () => createDay(model.today(), activeDay().title, true),
    canReload: () => fineView()?.canReload() !== false &&
      !document.querySelector('dialog[open]')
  };

  ReportView.bind(window.ClubApp);
  $('new-day').onclick = () => openDayDialog(false);
  $('edit-day').onclick = () => openDayDialog(true);
  $('day-form').onsubmit = event => {
    event.preventDefault();
    const title = $('day-name').value.trim();
    const date = $('day-date').value;
    if (!title || !model.validDate(date)) return;
    if (editingDay) {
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
    }
    $('day-dialog').close();
  };

  $('day-picker').onchange = event => {
    const next = structuredClone(data);
    next.activeId = event.target.value;
    if (fineView()?.canReload() === false && !window.confirm('Offene Eingaben in der Strafkasse verwerfen?')) {
      renderDayPicker();
      return;
    }
    if (!save(next)) return renderDayPicker();
    renderAll();
  };

  $('open-club').onclick = () => {
    $('club-name').value = clubName();
    status('', false, $('club-status'));
    $('club-dialog').showModal();
  };
  $('club-form').onsubmit = event => {
    event.preventDefault();
    const name = $('club-name').value.trim();
    if (!model.validClubName(name)) return;
    if (!save({ ...data, config: { clubName: name } })) {
      status('Der Vereinsname konnte nicht gespeichert werden.', true, $('club-status'));
      return;
    }
    $('club-dialog').close();
    renderClub();
    renderReport();
  };
  $('open-members').onclick = () => {
    renderMembers();
    $('members-dialog').showModal();
  };
  $('member-form').onsubmit = event => {
    event.preventDefault();
    const name = $('member-name').value.trim();
    if (!name) return;
    if (findMember(name)) {
      $('member-name').setCustomValidity('Dieser Spieler ist bereits im Kader.');
      $('member-name').reportValidity();
      return;
    }
    const next = structuredClone(data);
    next.members.push({ id: Ledger.newId(), name, fineRoster: false });
    if (!save(next)) return;
    $('member-name').value = '';
    renderMembers();
    renderReport();
    if (view === 'stats') renderStats();
  };
  $('member-name').oninput = event => event.target.setCustomValidity('');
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
  for (const [id, kind] of Object.entries({
    'fine-pdf': 'fine', 'report-pdf': 'report', 'combined-pdf': 'both', 'stats-pdf': 'stats'
  })) $(id).onclick = () => exportPdf(kind);

  frame.onload = refreshExports;
  frame.src = './fine.html';
  renderAll();
})();
