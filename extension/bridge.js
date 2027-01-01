// Runs on the Valyou web app only. Copies the cards saved there into the extension, on this computer.
(() => {
  const copy = () => {
    try {
      const s = JSON.parse(localStorage.getItem('valyou.v2') || 'null');
      if (s && s.setupDone && !s.demo && (s.cards || []).length) chrome.storage.local.set({ fromApp: { cards: s.cards, apps: s.apps || [], prefs: s.prefs || {} } });
    } catch (e) { /* nothing saved yet, or the extension was reloaded */ }
  };
  copy();
  document.addEventListener('visibilitychange', copy);
})();
