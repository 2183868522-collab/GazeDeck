import { createAnalyser, createSpectrumBackdrop, spectrumDisplay } from './gazemix-spectrum.js';

// Browser decks keep their normal speaker output. An external return is measured only.
export function mountDeckSpectrum(root, media) {
  if (typeof document === 'undefined') return () => {};
  const display = spectrumDisplay();
  const background = createSpectrumBackdrop();
  const input = root.querySelector('#deckSpectrumInput');
  const toggle = root.querySelector('#deckSpectrumListen');
  const status = root.querySelector('#deckSpectrumStatus');
  const external = root.querySelector('#deckSpectrumExternal');
  const sources = new WeakMap();
  let context, local, incoming, stream, returnNode, request = 0, requesting = false, real = false;

  function refresh() {
    const audible = Object.values(media).some(element => sources.has(element) && !element.paused && !element.ended);
    const analyser = real ? incoming || null : audible ? local : null;
    background.parentElement?.toggleAttribute('data-spectrum-audio', Boolean(analyser));
    display.listen(analyser);
  }
  function audioContext() {
    if (!context) context = new AudioContext();
    return context;
  }
  async function attach(element) {
    if (real || sources.has(element)) { refresh(); return; }
    try {
      const ctx = audioContext();
      await ctx.resume();
      if (element.paused || real || sources.has(element)) return;
      local ??= createAnalyser(ctx);
      const source = ctx.createMediaElementSource(element);
      source.connect(ctx.destination);
      source.connect(local);
      sources.set(element, source);
      refresh();
    } catch { /* A browser without Web Audio can still play the original media element. */ }
  }
  for (const element of Object.values(media)) {
    element.addEventListener?.('playing', () => void attach(element));
    for (const event of ['pause','ended','emptied']) element.addEventListener?.(event, refresh);
  }
  root.addEventListener('pointerdown', () => {
    if (context?.state === 'suspended') void context.resume().catch(() => {});
  }, { passive: true });

  function stopInput() {
    request++; requesting = false;
    stream?.getTracks().forEach(track => track.stop());
    returnNode?.disconnect();
    stream = null; returnNode = null; incoming = null;
    toggle.textContent = '监听输入'; toggle.setAttribute('aria-pressed', 'false');
    input.disabled = false; status.textContent = '';
    refresh();
  }
  async function populate() {
    const choice = input.value;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      input.replaceChildren(new Option('默认音频输入', ''));
      for (const device of devices.filter(item => item.kind === 'audioinput' && item.deviceId && item.deviceId !== 'default')) {
        input.add(new Option(device.label || '音频输入 ' + input.length, device.deviceId));
      }
      if ([...input.options].some(option => option.value === choice)) input.value = choice;
    } catch { /* The default input remains available through the browser permission prompt. */ }
  }
  input.addEventListener('focus', populate);
  toggle.addEventListener('click', async () => {
    if (requesting || stream) { stopInput(); return; }
    if (!real) return;
    const ticket = ++request;
    let candidate = null;
    try {
      requesting = true; input.disabled = true; toggle.textContent = '取消监听';
      const ctx = audioContext();
      const options = { echoCancellation: false, autoGainControl: false, noiseSuppression: false };
      if (input.value) options.deviceId = { exact: input.value };
      const pending = navigator.mediaDevices.getUserMedia({ audio: options, video: false });
      candidate = await pending;
      if (ticket !== request) { candidate.getTracks().forEach(track => track.stop()); return; }
      await ctx.resume();
      if (ticket !== request) { candidate.getTracks().forEach(track => track.stop()); return; }
      stream = candidate;
      incoming = createAnalyser(ctx);
      returnNode = ctx.createMediaStreamSource(stream);
      returnNode.connect(incoming);
      const track = stream.getAudioTracks()[0];
      track.addEventListener('ended', () => { if (stream === candidate) stopInput(); }, { once: true });
      requesting = false; toggle.textContent = '停止监听'; toggle.setAttribute('aria-pressed', 'true');
      status.textContent = track.label || '正在监听音频输入';
      void populate(); refresh();
    } catch {
      candidate?.getTracks().forEach(track => track.stop());
      if (ticket === request) { stopInput(); status.textContent = '未取得音频输入，请核对输入设备和浏览器权限。'; }
    }
  });
  globalThis.addEventListener?.('pagehide', () => { if (requesting || stream) stopInput(); });
  return function update(stage, externalMode) {
    if (real && !externalMode) stopInput();
    real = externalMode;
    external.hidden = !real;
    if (stage && background.parentElement !== stage) stage.prepend(background);
    if (!stage && background.isConnected) {
      background.parentElement.removeAttribute('data-spectrum-audio');
      background.remove();
    }
    display.mount(stage ? background : null);
    refresh();
  };
}
