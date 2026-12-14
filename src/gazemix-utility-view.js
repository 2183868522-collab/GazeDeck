const gestureHints = {
  上看: ['↑', '返回 / 恢复原值'],
  下看: ['↓', '确认 / 下方功能'],
  左看: ['←', '左侧功能 / 减少'],
  右看: ['→', '右侧功能 / 增加'],
  长眨: ['●', '观察 / 恢复'],
  双眨: ['◎', '取消 / 撤回'],
};

export function renderStartupSettings(gestures) {
  return `
    <div class="mix-start-settings">
      <button type="button" class="mix-intro-position mix-settings-return"
        data-deck-command="上看" data-intro-observe>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m10 5-7 7 7 7M3 12h11a6 6 0 0 1 6 6"/>
        </svg><span>返回启动界面</span>
      </button>
      <h2 class="mix-intro-position mix-settings-title">启动设置</h2>
      <section class="mix-intro-position mix-util-window mix-settings-gestures">
        <h3>识别动作绑定</h3>
        <ul class="mix-util-bindings">${gestures.map(gesture => {
          const [symbol, hint] = gestureHints[gesture];
          return `<li title="${hint}"><span class="mix-util-symbol" aria-hidden="true">${symbol}</span><span><strong>${gesture}</strong><small>${hint}</small></span><output data-mix-bound="${gesture}"></output></li>`;
        }).join('')}</ul>
      </section>
      <section class="mix-intro-position mix-util-window mix-settings-status">
        <h3>系统状态</h3>
        <dl class="mix-util-diagnostics">
          <div><dt>当前用户</dt><dd data-mix-diagnostic="user"></dd></div>
          <div><dt>摄像头</dt><dd data-mix-diagnostic="camera"></dd></div>
          <div><dt data-mix-baseline-label>静息校准</dt><dd data-mix-diagnostic="baseline"></dd></div>
          <div><dt>视线滑块校准</dt><dd data-mix-diagnostic="slider"></dd></div>
          <div><dt>指令样本就绪</dt><dd data-mix-diagnostic="samples"></dd></div>
        </dl>
      </section>
      <div class="mix-intro-position mix-intro-actions mix-settings-actions">
        <button type="button" class="mix-intro-key mix-intro-primary" data-deck-settings>曲库与设置</button>
        <button type="button" class="mix-intro-key" data-deck-soundcraft>SoundCraft 连接诊断</button>
      </div>
    </div>`;
}

function writeStatus(node, value, ready) {
  if (node.dataset.mixValue !== value) {
    node.textContent = value;
    node.dataset.mixValue = value;
  }
  const status = String(!!ready);
  if (node.dataset.ready !== status) node.dataset.ready = status;
}

export function updateStartupSettings(screen, environment, bindings) {
  if (!screen?.ownerDocument) return;
  const panel = screen.querySelector('.mix-start-settings');
  if (!panel) return;
  const rows = panel.querySelectorAll('[data-mix-bound]');
  let readyCount = 0;
  for (const row of rows) {
    const binding = bindings[row.dataset.mixBound];
    const ready = !!binding && environment.labels.includes(binding);
    if (ready) readyCount++;
    writeStatus(row, binding || '未绑定', ready);
  }
  const diagnostics = {
    user: [environment.user || '—', true],
    camera: [environment.camera ? '运行中' : '未运行', environment.camera],
    baseline: [environment.baseline ? '已校准' : '未校准', environment.baseline],
    slider: [environment.quick ? '手动调节' : environment.calibration ? '已校准' : '选做', !!environment.calibration],
    samples: [`${readyCount} / ${rows.length}`, readyCount === rows.length],
  };
  const baselineLabel = environment.quick ? '临时会话基线' : '静息校准';
  const label = panel.querySelector('[data-mix-baseline-label]');
  if (label.dataset.mixValue !== baselineLabel) {
    label.textContent = baselineLabel;
    label.dataset.mixValue = baselineLabel;
  }
  for (const [key, status] of Object.entries(diagnostics)) {
    writeStatus(panel.querySelector(`[data-mix-diagnostic="${key}"]`), ...status);
  }
}

export function organizeSettingsDrawer(drawer) {
  if (!drawer?.ownerDocument) return;
  const library = drawer.querySelector('#deckLocalLibrary');
  const mode = drawer.querySelector('#deckRealModeStatus');
  const displayToggle = drawer.querySelector('#deckBlueFeedback')?.closest('label');
  const realTitle = mode?.previousElementSibling;
  if (!library || !realTitle || !displayToggle) return;
  const document = drawer.ownerDocument;
  const fold = (title, ...nodes) => {
    const disclosure = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = title;
    nodes[0].before(disclosure);
    disclosure.append(summary, ...nodes);
  };
  const addGroup = (title, first, next) => {
    const section = document.createElement('section');
    const heading = document.createElement('h4');
    heading.textContent = title;
    section.className = 'mix-util-drawer-group';
    section.append(heading);
    first.before(section);
    for (let node = first; node && node !== next;) {
      const following = node.nextElementSibling;
      section.append(node);
      node = following;
    }
    return section;
  };
  drawer.classList.add('mix-util-drawer');
  addGroup('本机曲库', library, realTitle);
  const soundcraft = addGroup('SoundCraft 真实控制', realTitle, displayToggle);
  realTitle.remove();
  const modeInstructions = mode.nextElementSibling?.nextElementSibling;
  if (modeInstructions?.matches('p.muted')) fold('真实控制操作说明', modeInstructions);
  const loopStatus = soundcraft.querySelector('#deckLoopStatus');
  const loopActions = loopStatus?.previousElementSibling;
  const loopTitle = loopActions?.previousElementSibling;
  if (loopTitle?.matches('h3')) {
    fold(loopTitle.textContent, loopActions, loopStatus);
    loopTitle.remove();
  }
  addGroup('交互与显示', displayToggle, null);
}
