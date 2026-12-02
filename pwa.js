'use strict';

(() => {
  const button = document.getElementById('update');
  const updateStatus = document.getElementById('update-status');
  const install = document.getElementById('install');
  const { status } = window.ClubApp;
  let prompt;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    install.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    prompt = null;
    install.hidden = true;
  });
  install.onclick = async () => {
    if (!prompt) return;
    await prompt.prompt();
    prompt = null;
    install.hidden = true;
  };

  if (!('serviceWorker' in navigator)) {
    button.hidden = true;
    return;
  }
  let registration;
  let checking = false;
  let hadController = Boolean(navigator.serviceWorker.controller);
  let refreshPending = false;
  let askedForUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) {
      if (askedForUpdate || window.ClubApp.canReload()) location.reload();
      else {
        refreshPending = true;
        button.textContent = 'App neu laden';
        status('Das Update ist aktiv. Schließe offene Eingaben ab und lade dann die App neu.');
      }
    }
    hadController = true;
  });

  function updateReady(statusElement) {
    if (!registration.waiting || !navigator.serviceWorker.controller) return false;
    button.textContent = 'Jetzt aktualisieren';
    status('Ein App-Update steht bereit.', false, statusElement);
    return true;
  }

  function watchInstallation() {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') updateReady();
      if (worker.state === 'redundant' && navigator.serviceWorker.controller) {
        status('Das App-Update konnte nicht geladen werden.', true);
      }
    });
  }

  button.onclick = async () => {
    if (!registration || checking) return;
    if (refreshPending) {
      if (window.ClubApp.canReload() || confirm('Offene Eingaben verwerfen und die App neu laden?')) location.reload();
      return;
    }
    if (registration.waiting && navigator.serviceWorker.controller) {
      if (!window.ClubApp.canReload() && !confirm('Offene Eingaben verwerfen und das Update installieren?')) return;
      askedForUpdate = true;
      registration.waiting.postMessage('ACTIVATE_UPDATE');
      return;
    }
    checking = true;
    button.disabled = true;
    try {
      await registration.update();
      if (!updateReady(updateStatus)) {
        status(registration.installing ? 'App-Update wird geladen.' : 'Die App ist aktuell.', false, updateStatus);
      }
    } catch {
      status('Die Update-Prüfung benötigt eine Internetverbindung.', true, updateStatus);
    } finally {
      checking = false;
      button.disabled = false;
    }
  };

  button.disabled = true;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(result => {
    registration = result;
    button.disabled = false;
    updateReady();
    watchInstallation();
    registration.addEventListener('updatefound', watchInstallation);
  }).catch(() => status('Die App konnte nicht für die Offline-Nutzung vorbereitet werden.', true));
})();
