import { digits } from './gazemix-lcd-readout.js';
import { shouldPromoteCandidate } from './test-mode.js';
import { gestureIcon } from './training-workbench.js';

const byId = id => document.getElementById(id);
const percent = value => Number.isFinite(value) ? Math.round(value * 100) + '%' : '—';
const node = (tag, text) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
};

export function wireWorkbenchPanels() {
  byId('tab-settings').addEventListener('input', event => {
    if (event.target.type === 'range') paintRange(event.target);
  });
  byId('wbOpenParameterHelp').onclick = () => byId('wbParameterDialog').showModal();
  byId('wbSettingsNav').onclick = event => {
    const button = event.target.closest('[data-wb-category]');
    if (!button) return;
    const category = button.dataset.wbCategory;
    byId('wbOpenParameterHelp').hidden = category !== 'recognition';
    for (const item of byId('wbSettingsNav').querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button));
    for (const panel of document.querySelectorAll('[data-wb-form]')) panel.hidden = panel.dataset.wbForm !== category;
  };
  byId('testSetup').addEventListener('change', updateTrialPlan);
  byId('testSetup').addEventListener('click', event => {
    const key = event.target.closest('[data-repeat]');
    if (key) { byId('testRepeats').value = key.dataset.repeat; updateTrialPlan(); }
  });
  byId('wbNewTest').onclick = () => {
    const setup = byId('testSetup');
    setup.hidden = !setup.hidden;
    byId('wbNewTest').setAttribute('aria-expanded', String(!setup.hidden));
    if (!setup.hidden) {
      setup.scrollIntoView({block:'start'});
      setup.querySelector('input:not(:disabled)')?.focus({preventScroll:true});
    }
  };
  const importLabel = byId('importProfile').closest('label');
  importLabel.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); byId('importProfile').click(); }
  };
}

function paintRange(input) {
  const ratio = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
  input.style.setProperty('--wb-fill', ratio * 100 + '%');
}

export function refreshWorkbenchScales() {
  for (const range of byId('tab-settings').querySelectorAll('input[type=range]')) paintRange(range);
}

export function drawGestureChoices(labels, natural) {
  const choices = byId('testGestureChoices'), actual = byId('actualGesture');
  const extra = byId('wbExtraGestureChoices'), more = byId('wbMoreTestGestures');
  choices.replaceChildren();
  extra.replaceChildren();
  actual.replaceChildren();
  for (const label of labels) {
    actual.add(new Option(label, label));
    if (label === natural) continue;
    const option = node('label');
    const input = node('input');
    input.type = 'checkbox'; input.value = label; input.checked = true;
    input.dataset.testGesture = '';
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class','wb-icon'); icon.setAttribute('aria-hidden','true');
    const use = document.createElementNS(icon.namespaceURI,'use');
    use.setAttribute('href','assets/gazemix/workbench-icons.svg#i-' + gestureIcon(label));
    icon.append(use);
    option.append(icon,node('span',label),input);
    (choices.childElementCount < 6 ? choices : extra).append(option);
  }
  more.hidden = !extra.childElementCount;
  if (more.hidden) more.open = false;
  updateTrialPlan();
}

export function selectedTestGestures() {
  return Array.from(byId('testSetup').querySelectorAll('[data-test-gesture]:checked'), input => input.value);
}

function updateTrialPlan() {
  const repeats = Number(byId('testRepeats').value);
  const positives = selectedTestGestures().length * repeats;
  const negatives = byId('testIncludeRest').checked ? repeats : 0;
  const total = positives + negatives;
  byId('wbNumIntent').textContent = positives;
  byId('wbNumNatural').textContent = negatives;
  byId('wbPlanCount').textContent = total;
  digits(byId('wbPlanDigits'),total,50,2,'var(--wb-data)',.94);
  for (const key of document.querySelectorAll('[data-repeat]')) key.setAttribute('aria-pressed',String(Number(key.dataset.repeat) === repeats));
}

export function updateBrightnessRuler() {
  const style = byId('wbBrightness').style;
  style.setProperty('--dark-limit', Number(byId('darkThreshold').value) / 255 * 100 + '%');
  style.setProperty('--bright-limit', Number(byId('brightThreshold').value) / 255 * 100 + '%');
}

function heading(row, tag, values) {
  for (const value of values) {
    const cell = node(tag,value);
    if (tag === 'th') cell.scope = 'col';
    row.append(cell);
  }
}

function distribution(before, after) {
  const details = node('div');
  const table = node('table');
  table.className = 'wb-distribution-table';
  const caption = table.createCaption(); caption.textContent = '按实际动作查看检测分布';
  const columns = after ? ['实际动作','原模型 · 成功','检测分布','候选模型 · 成功','检测分布'] : ['实际动作','成功','成功率','检测分布'];
  heading(table.createTHead().insertRow(),'th',columns);
  const body = table.createTBody();
  for (const label of new Set([...Object.keys(before.byLabel),...Object.keys(after?.byLabel || {})])) {
    const row = body.insertRow(), name = node('th',label);
    name.scope = 'row'; row.append(name);
    for (const model of after ? [before,after] : [before]) {
      const score = model.byLabel[label];
      const counts = row.insertCell(); counts.textContent = score ? score.success + ' / ' + score.total : '—';
      if (after && score) counts.title = percent(score.rate);
      if (!after) row.insertCell().textContent = percent(score?.rate);
      const hits = row.insertCell();
      for (const [guess,n] of Object.entries(score?.predictions || {})) {
        const pair = node('span'); pair.append(node('span',guess),document.createTextNode(' × '+n));
        hits.append(pair);
      }
      if (!hits.childNodes.length) hits.textContent = '—';
    }
  }
  details.className = 'wb-table-scroll'; details.append(table); return details;
}

export function displayTestResult(before, after, run, pending) {
  const visible = !!before;
  byId('wbTestDisplay').hidden = !visible;
  byId('testResultActions').classList.toggle('hidden', !visible);
  byId('testSetup').hidden = visible;
  byId('wbNewTest').hidden = !!pending;
  byId('wbNewTest').setAttribute('aria-expanded','false');
  const phase = !visible ? '测试准备' : run.lightingAdaptation ? '光照适配验证' : after ? '独立确认结果' : '调优结果';
  document.querySelector('#tab-test .wb-mode').textContent = phase;
  byId('wbTestContext').textContent = visible && Number.isFinite(run.createdAt) ? new Date(run.createdAt).toLocaleString() : '';
  const result = byId('testResults'), detail = byId('wbResultDecision'), groups = byId('wbDistribution');
  result.replaceChildren(); detail.replaceChildren(); groups.replaceChildren();
  if (!visible) return;
  const table = node('table'); table.className = 'wb-metrics-table';
  const header = table.createTHead().insertRow();
  heading(header,'th',after ? ['指标','原模型','候选模型'] : ['指标',run.lightingAdaptation ? '原样本' : '原模型']);
  const body = table.createTBody();
  for (const [key,label] of [['positive','正面成功率'],['negative','负面成功率'],['balancedAccuracy','平衡成功率'],['unknown','作废 / 未知检测']]) {
    const row = body.insertRow(); const h = node('th',label); h.scope = 'row'; row.append(h);
    if (key === 'balancedAccuracy') row.className = 'wb-balanced';
    for (const model of after ? [before,after] : [before]) {
      const cell = row.insertCell();
      const pair = model[key];
      if (key === 'unknown') cell.textContent = (model.invalid ?? '—') + ' / ' + (pair ?? '—');
      else if (key === 'balancedAccuracy') cell.textContent = percent(pair);
      else cell.append(node('strong',percent(pair.rate)),node('small',pair.success + ' / ' + pair.total));
    }
  }
  result.append(table);
  if (run.lightingAdaptation) {
    detail.append(node('h3','光照适配验证'),node('p','本轮只验证原样本的识别表现。'));
  } else if (after) {
    const ok = shouldPromoteCandidate(before,after);
    const status = node('h3',ok ? '候选模型达到应用条件' : '候选模型未达到应用条件');
    status.className = ok ? 'wb-eligible' : 'wb-warning';
    detail.append(status,node('p','平衡成功率必须提高，且负面成功率不得降低。'));
    if (ok && pending) detail.append(node('p','点击「应用改进」才会写入训练样本。'));
  } else {
    detail.append(node('h3','候选模板'));
    const n = node('strong',Number.isSafeInteger(run.candidateCount) ? run.candidateCount : '—'); n.className = 'wb-template-count';
    detail.append(n);
    if (run.candidateCount === 0) detail.append(node('p','没有可用于修正的完整错误片段。'));
    else if (pending) detail.append(node('p','请用全新试次进行独立确认。'));
  }
  groups.append(distribution(before,after));
  const note = node('p','自然试次中，自然或未知均计为防误触成功。'); note.className='wb-note';
  note.append(document.createTextNode(' '),node('span',run.countClosestGuess ? '最像实际动作时，将未知计为成功。' : '指定动作的未知结果不计为成功。'));
  groups.append(note);
}
