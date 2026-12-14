// Installed only by the local web bundle, before src/app.js.
(() => {
  if (location.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(location.hostname)) return;
  async function invoke(action) {
    const response = await fetch('/api/local/' + action, {
      method: 'POST', mode: 'same-origin', redirect: 'error',
      headers: { 'X-GazeDeck-Local': '1' },
    });
    const body = await response.json();
    if (!response.ok || !body.ok) throw new Error(body.error?.message || 'GazeDeck local service unavailable');
    return body.result;
  }

  globalThis.gazeDeckDesktop = Object.freeze({
    ensureSoundCraft: () => invoke('ensure'),
    project: () => invoke('project'),
    chooseProject: () => invoke('choose'),
    useDemo: () => invoke('demo'),
  });
})();
