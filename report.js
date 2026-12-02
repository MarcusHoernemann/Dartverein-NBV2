'use strict';

const ReportView = (() => {
  const form = document.getElementById('report-form');
  const { sides, reserveSlots, fixtures, totals, memberName } = ClubModel;
  const sideLabel = side => side === 'home' ? 'Heim' : 'Gast';
  const slotLabel = (side, slot) => (side === 'home' ? 'H' : 'G') + slot;
  const reportLabels = {
    league: 'Liga-Gruppe', number: 'Spielnr.', highScore: 'High Score (180, 171, …)',
    highFinish: 'High Finish (ab 100)', shortGame: 'Short Game', bullEye: 'Bull Eye Check'
  };
  const escape = value => String(value).replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const options = (values, selected) => values.map(([value, label]) =>
    `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`).join('');
  const input = (key, value, label) =>
    `<input data-field="${key}" aria-label="${label}" value="${escape(value)}">`;
  const select = (key, values, selected, label) =>
    `<select data-field="${key}" aria-label="${label}">${options(values, selected)}</select>`;
  const visibleName = (slot, members) => slot.id ? memberName(members, slot.id) : slot.name;

  function teamHtml(side, report, members) {
    const team = report[side];
    const local = side === report.role;
    const memberOptions = [['', 'Bitte wählen'], ...members.map(({ id, name }) => [id, name])];
    const label = sideLabel(side);
    const roster = team.roster.map((slot, index) => {
      const key = `${side}.roster.${index}`;
      const position = slotLabel(side, index + 1);
      const nameInput = local
        ? select(key + '.id', memberOptions, slot.id, position + ' Spieler')
        : input(key + '.name', slot.name, position + ' Spieler');
      const divider = index + 1 === reserveSlots[0] ? '<hr class="roster-divider">' : '';
      return `${divider}<span>${position}</span>${nameInput}
        ${input(key + '.pass', slot.pass, position + ' Passnummer')}`;
    });
    return `<fieldset><legend>${label}</legend><div class="fields">
      <label>Teamname${input(side + '.name', team.name, label + ' Teamname')}</label>
      <label>Teamkapitän${local ? select(side + '.captain', memberOptions, team.captain, label + ' Teamkapitän')
        : input(side + '.captain', team.captain, label + ' Teamkapitän')}</label>
      </div><div class="roster"><small>Pos.</small><small>Spieler</small><small>Passnr.</small>${roster.join('')}</div></fieldset>`;
  }

  function teamPosition(report, side, slot, members) {
    const name = visibleName(report[side].roster[slot - 1], members);
    return name ? `${slotLabel(side, slot)} · ${name}` : slotLabel(side, slot);
  }

  function blockHtml(report, members, block, games) {
    const rows = games.slice(block * 4, block * 4 + 4).map((fixture, within) => {
      const index = block * 4 + within;
      return `<div class="match"><strong>${index + 1}</strong>${sides.map((side, column) => `<div class="match-side">
        <span data-match="${index}-${side}">${escape(teamPosition(report, side, fixture[side], members))}</span>
        <div class="score-boxes">${[1, 2].map(set => `<input type="checkbox" data-score="${index}.${column}"
          value="${set}" aria-label="Spiel ${index + 1} ${sideLabel(side)}, ${set}. Gewinnsatz">`).join('')}</div>
        </div>`).join('')}</div>`;
    }).join('');
    const changes = block === 3 ? '' : `<div class="substitutions">${sides.map(side =>
      `<fieldset><legend>Wechsel ${sideLabel(side)}</legend>${report.changes[block][side].map(([out, incoming], index) => {
        const key = `changes.${block}.${side}.${index}`;
        const label = `Block ${block + 1} Wechsel ${index + 1} ${sideLabel(side)}`;
        return `<label>${select(key + '.0', [[0, 'Raus'], ...[1, 2, 3, 4].map(slot => [slot, slotLabel(side, slot)])],
          out, label + ' raus')} → ${select(key + '.1', [[0, 'Rein'], ...reserveSlots.map(slot => [slot, slotLabel(side, slot)])],
          incoming, label + ' rein')}</label>`;
      }).join(' ')}</fieldset>`).join('')}</div>`;
    return `<h3>Block ${block + 1}</h3>${rows}${changes}`;
  }

  function render(day, members, clubName, defaults) {
    const report = day.report || ClubModel.blankReport(clubName, defaults);
    const games = fixtures(report);
    form.innerHTML = `<div class="fields">
      <label>Mannschaft${select('role', [['home', 'Heim'], ['away', 'Gast']], report.role, 'Mannschaft')}</label>
      <label>Datum<input type="date" data-field="date" value="${day.date}"></label>
      <label>Liga-Gruppe<input value="${escape(report.league)}" readonly></label>
      <label>Spielnr.${input('number', report.number, 'Spielnr.')}</label>
      <label>Disziplin<input value="${escape(report.discipline)}" readonly></label>
    </div><h3>Mannschaftsaufstellung</h3><div class="teams">${sides.map(side => teamHtml(side, report, members)).join('')}</div>
    ${[0, 1, 2, 3].map(block => blockHtml(report, members, block, games)).join('')}
    <p id="totals"></p><h3>Bestleistungen</h3><div class="fields">
    ${Object.keys(reportLabels).slice(2).map(key =>
      `<label>${reportLabels[key]}${input(key, report[key], reportLabels[key])}</label>`).join('')}
    </div><label><h3>Bemerkungen</h3><textarea id="notes" data-field="notes" rows="3">${escape(report.notes)}</textarea></label>`;
    renderResults(report, members);
  }

  function renderResults(report, members) {
    fixtures(report).forEach((fixture, index) => {
      for (const side of sides) {
        form.querySelector(`[data-match="${index}-${side}"]`).textContent =
          teamPosition(report, side, fixture[side], members);
      }
      fixture.score.forEach((value, column) => {
        for (const box of form.querySelectorAll(`[data-score="${index}.${column}"]`)) {
          const set = Number(box.value);
          box.checked = set <= value;
          box.disabled = set === 2 && fixture.score[1 - column] === 2;
        }
      });
    });
    const result = totals(report);
    form.querySelector('#totals').textContent =
      `Spielergebnis Heim : Gast ${result.games.join(':')} · Gewinnsätze ${result.sets.join(':')}`;
  }

  function bind(app) {
    form.addEventListener('submit', event => event.preventDefault());
    function update(event) {
      const field = event.target.dataset.field;
      if (!field || (event.type === 'input' && (event.target.tagName === 'SELECT' || event.target.type === 'date')) ||
          (event.type === 'change' && event.target.tagName !== 'SELECT' && event.target.type !== 'date')) return;
      const day = app.activeDay();
      const clubName = app.clubName();
      const defaults = app.reportDefaults();
      const report = day.report || ClubModel.blankReport(clubName, defaults);
      const members = app.members();
      const value = event.target.value;
      if (field === 'date') {
        event.target.value = app.changeDate(value) ? value : day.date;
        return;
      }
      const keys = field.split('.');
      if (field === 'role') {
        if (value === report.role) return;
        ClubModel.swapSides(report);
      } else {
        const target = keys.slice(0, -1).reduce((object, key) => object[key], report);
        if (keys.at(-1) === 'id' && value && report[report.role].roster.some(slot => slot !== target && slot.id === value)) {
          app.status('Der Spieler steht bereits in der Aufstellung.', true);
          event.target.value = target.id;
          return;
        }
        target[keys.at(-1)] = field.startsWith('changes.') ? Number(value) : value;
      }
      if (!app.saveReport(report) || field === 'role') render(app.activeDay(), members, clubName, defaults);
      else renderResults(report, members);
    }
    form.addEventListener('input', update);
    form.addEventListener('change', event => {
      const box = event.target;
      if (!box.dataset.score) return update(event);
      const [index, column] = box.dataset.score.split('.').map(Number);
      const day = app.activeDay();
      const clubName = app.clubName();
      const defaults = app.reportDefaults();
      const report = day.report || ClubModel.blankReport(clubName, defaults);
      const set = Number(box.value);
      report.scores[index][column] = box.checked ? set : set - 1;
      const members = app.members();
      if (app.saveReport(report)) renderResults(report, members);
      else render(app.activeDay(), members, clubName, defaults);
    });
  }

  function writePdf(doc, day, members) {
    const { report, date, title } = day;
    const result = totals(report);
    doc.setFontSize(17);
    doc.text('EDLO-Spielbericht', 14, 18);
    const subtitle = [report[report.role].name, title, ClubModel.dateLabel(date), report.discipline,
      report.league && 'Liga ' + report.league, report.number && 'Spielnr. ' + report.number].filter(Boolean).join(' · ');
    doc.setFontSize(10);
    const subtitleLines = doc.splitTextToSize(subtitle, 182);
    doc.text(subtitleLines, 14, 25);
    let y = 27 + subtitleLines.length * 4;
    function table(head, body) {
      doc.autoTable({ startY: y, head: [head], body, styles: { fontSize: 9, overflow: 'linebreak' },
        headStyles: { fillColor: [25, 58, 77] } });
      y = doc.lastAutoTable.finalY + 6;
    }
    table(['Seite', 'Mannschaft', 'Teamkapitän'], sides.map(side => [
      sideLabel(side), report[side].name,
      side === report.role ? memberName(members, report[side].captain) : report[side].captain
    ]));
    table(['Pos.', 'Heim', 'Passnr.', 'Pos.', 'Gast', 'Passnr.'], report.home.roster.map((slot, i) => [
      slotLabel('home', i + 1) + (i >= 4 ? ' (Res.)' : ''), visibleName(slot, members), slot.pass,
      slotLabel('away', i + 1) + (i >= 4 ? ' (Res.)' : ''), visibleName(report.away.roster[i], members), report.away.roster[i].pass
    ]));
    table(['Block / Spiel', 'Heim', 'Gast', 'Sätze'], fixtures(report).map((fixture, index) => [
      `${Math.floor(index / 4) + 1} / ${index + 1}`, teamPosition(report, 'home', fixture.home, members),
      teamPosition(report, 'away', fixture.away, members), fixture.score.join(':')
    ]));
    const moves = report.changes.flatMap((change, index) => sides.flatMap(side =>
      change[side].filter(([out, incoming]) => out && incoming).map(([out, incoming]) => [
        String(index + 1), sideLabel(side), slotLabel(side, out), slotLabel(side, incoming)
      ])));
    if (moves.length) table(['Nach Block', 'Mannschaft', 'Raus', 'Rein'], moves);
    table(['Ergebnis und Angaben', 'Eintrag'], [
      ['Spielergebnis Heim : Gast', result.games.join(':')], ['Gewinnsätze Heim : Gast', result.sets.join(':')],
      ...Object.keys(reportLabels).slice(2).map(key => [reportLabels[key], report[key]]),
      ['Bemerkungen', report.notes]
    ]);
  }
  return { bind, render, writePdf };
})();
