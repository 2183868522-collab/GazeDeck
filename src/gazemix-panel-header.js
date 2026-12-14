export const panelHeader = `
  <header class="deck-heading deck-topbar mix-panel-header">
    <div class="mix-header-context">
      <div class="mix-panel-identity"><h2>GazeDeck</h2><span class="mix-panel-title">眼动控制面板</span></div>
      <button type="button" id="deckEnvironment" class="mix-eye-status" data-deck-setup title="查看连接与校准"></button>
    </div>
    <p id="deckHeaderFeedback" class="mix-header-feedback" role="status" aria-atomic="true"></p>
    <div class="mix-header-actions">
      <div class="mix-output-control">
        <span id="deckModeBadge" class="pill deck-mode-badge" role="status">演示模式</span>
        <button type="button" data-deck-exit>返回训练工作台</button>
        <button type="button" id="deckStartRealControl" data-deck-start-real>连接 SoundCraft</button>
        <button type="button" id="deckConnectionHelp" data-deck-soundcraft hidden>连接诊断</button>
      </div>
      <div class="mix-more-wrap">
        <button type="button" id="deckMoreToggle" aria-expanded="false" aria-controls="deckMoreMenu">更多</button>
        <div id="deckMoreMenu" class="mix-header-menu" hidden>
          <div class="mix-menu-group"><button type="button" data-deck-settings>曲库与设置</button></div>
          <div class="mix-menu-group"><small>前往</small>
            <button type="button" id="deckBackBoot" data-deck-back-boot>控制面板欢迎页</button>
          </div>
          <div class="mix-menu-group"><button type="button" class="mix-menu-danger" id="deckResetAudio" data-deck-audio-reset>重置 A/B 音频…</button></div>
        </div>
      </div>
      <button type="button" class="deck-language-switch mix-language-toggle" data-language-toggle data-i18n-skip aria-label="Switch to English">
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="10" cy="10" r="8"/><ellipse cx="10" cy="10" rx="3.7" ry="8"/><path d="M2 10h16"/></svg>
        <span>English</span>
      </button>
    </div>
  </header>
  <dialog id="deckResetDialog" class="mix-reset-dialog" aria-labelledby="deckResetHeading" aria-describedby="deckResetDescription">
    <h2 id="deckResetHeading">重置 A/B 音频？</h2>
    <p id="deckResetDescription"></p>
    <div class="mix-dialog-actions"><button type="button" data-reset-cancel autofocus>取消</button><button type="button" class="mix-menu-danger" data-reset-confirm>重置音频</button></div>
  </dialog>`;

// Remember the source string so polling will not replace already translated text.
export function headerText(node, text) {
  if (node.dataset.headerText === text) return;
  node.dataset.headerText = text;
  node.textContent = text;
}

export function mountPanelHeader(root) {
  const menu = root.querySelector('#deckMoreMenu');
  const toggle = root.querySelector('#deckMoreToggle');
  const dialog = root.querySelector('#deckResetDialog');
  const feedback = root.querySelector('#deckHeaderFeedback');
  let resetTarget = null;
  function closeMenu(restoreFocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus();
  }
  toggle.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    toggle.setAttribute('aria-expanded', String(!menu.hidden));
  });
  const wrap = toggle.parentElement;
  root.ownerDocument.addEventListener('pointerdown', e => {
    if (!menu.hidden && !wrap.contains(e.target)) closeMenu();
  });
  wrap.addEventListener('focusout', e => {
    if (!wrap.contains(e.relatedTarget)) closeMenu();
  });
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    }
  });
  return {
    closeMenu,
    showFeedback(message, tone = 'info') {
      feedback.dataset.tone = tone;
      headerText(feedback, message);
    },
    isReading: () => !menu.hidden || dialog.open,
    requestReset(target, live) {
      if (dialog.open) return;
      resetTarget = target;
      root.querySelector('#deckResetDescription').textContent = live
        ? '将停止播放、回到开头，并将绑定的 A/B 音轨恢复到连接时读取的 SoundCraft 工程初始设置。'
        : '将停止演示播放，两轨回到第一首曲目的开头，并恢复默认音频设置。';
      dialog.showModal();
    },
    finishReset() {
      if (!dialog.open) return null;
      const target = resetTarget;
      resetTarget = null;
      dialog.close();
      return target;
    },
    dismiss() {
      closeMenu();
      if (dialog.open) dialog.close();
      resetTarget = null;
    },
  };
}
