// Paints both:
// 1. Continuous 360-degree gaze-following halo & bezel glider along the active ring (`track`), and
// 2. Provisional / confirmed discrete directional selection (`enter`, `preview`, `confirm`, `clear`).
// Never advances navigation or issues an audio command.

const sides = {上看:'up', 下看:'down', 左看:'left', 右看:'right'};
const sideAngles = {right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2};
const CX = 840, CY = 559;
const geometryCache = new WeakMap();
// Camera displacement blends eye features; pointer displacement uses SVG coordinates.
const homeCameraGlow = { onset: 0.30, full: 0.72 };
const homePointerGlow = { onset: 0.95, full: 1.35 };
const subpageGlow = { onset: 0.065, full: 0.545 };

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function getRingGeometry(svg, tier) {
  let cached = geometryCache.get(svg);
  if (!cached) {
    cached = {};
    geometryCache.set(svg, cached);
  }
  if (cached[tier]) return cached[tier];
  const mid = svg.querySelector(`defs path[id$="-midline-${tier}"]`);
  const rim = svg.querySelector(`defs path[id$="-outline-${tier === 'outer' ? 'shell' : 'target'}"]`);
  if (!mid || !rim) return null;
  // The centre line and the outer lip have different perimeters at each corner.
  // Sample both on the same gaze ray so the moving highlight stays on its lip.
  const samples = [], rimSamples = [];
  const count = 180, midLen = mid.getTotalLength(), rimLen = rim.getTotalLength();
  for (let i = 0; i < count; i++) {
    const s = i * midLen / count;
    const p = mid.getPointAtLength(s);
    const next = mid.getPointAtLength((s + 2.5) % midLen);
    samples.push({ x: p.x, y: p.y, theta: Math.atan2(p.y - CY, p.x - CX),
      tangent: Math.atan2(next.y - p.y, next.x - p.x) });
    const rimS = i * rimLen / count;
    const lip = rim.getPointAtLength(rimS);
    rimSamples.push({ theta: Math.atan2(lip.y - CY, lip.x - CX), rimS });
  }
  samples.sort((a, b) => a.theta - b.theta);
  rimSamples.sort((a, b) => a.theta - b.theta);
  const aura = svg.querySelector('defs radialGradient[id$="-gaze-live-aura"]');
  const core = svg.querySelector('defs radialGradient[id$="-gaze-live-core"]');
  const follower = svg.querySelector(`[data-gaze-follower="${tier}"]`);
  const otherFollower = svg.querySelector(`[data-gaze-follower="${tier === 'outer' ? 'inner' : 'outer'}"]`);
  const glider = svg.querySelector(`[data-gaze-glider="${tier}"]`);
  cached[tier] = { samples, rimSamples, rimLen, aura, core, follower, otherFollower, glider };
  return cached[tier];
}

function bracketAngle(samples, theta) {
  let lo = 0, hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].theta <= theta) lo = mid + 1;
    else hi = mid;
  }
  const a = samples[(lo + samples.length - 1) % samples.length];
  const b = samples[lo % samples.length];
  return { a, b, t: angleDiff(theta, a.theta) / angleDiff(b.theta, a.theta) };
}

function lookupByAngle(geometry, theta) {
  const { a, b, t } = bracketAngle(geometry.samples, theta);
  const lip = bracketAngle(geometry.rimSamples, theta);
  // SVG arc length wraps at the start of the path, independently of the angle seam.
  const run = (lip.b.rimS - lip.a.rimS + geometry.rimLen) % geometry.rimLen;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tangentDeg: (a.tangent + angleDiff(b.tangent, a.tangent) * t) * 180 / Math.PI,
    rimS: (lip.a.rimS + run * lip.t) % geometry.rimLen,
  };
}

export function eyeFeedback(root, { pointerFallback = true } = {}) {
  let rail = null, surface = null, pending = null, focusTimer = null, afterglow = null, timer = null;
  let nearZone = null, smoothX = 0, smoothY = 0, lastTrackT = -Infinity, lastCameraT = -Infinity;

  const zone = (tier, gesture) => {
    const side = sides[gesture];
    if (!side || !['outer','inner'].includes(tier)) return null;
    return root.querySelector(`[data-mix-nav="${tier}"][data-side="${side}"],button.deck-home-label--${tier}[data-side="${side}"]`);
  };
  function eligible(target) {
    return target && !target.disabled && target.getAttribute('aria-disabled') !== 'true';
  }
  function clearNear() {
    if (nearZone) {
      nearZone.removeAttribute('data-gaze-near');
      nearZone = null;
    }
  }
  function hideFollower() {
    clearNear();
    for (const el of root.querySelectorAll('[data-gaze-follower]')) {
      if (el.getAttribute('opacity') !== '0') el.setAttribute('opacity', '0');
    }
    const orbit = root.querySelector('.deck-home-orbit[data-gaze-live]');
    if (orbit) delete orbit.dataset.gazeLive;
  }
  function releaseFocus() {
    clearTimeout(focusTimer);
    rail?.classList.remove('is-gaze-focused');
    rail = null;
    pending?.removeAttribute('data-eye-preview');
    pending = null;
    if (surface) {
      delete surface.dataset.eyeSide;
      delete surface.dataset.eyeTier;
      surface = null;
    }
  }

  function paintTrack(tier, gx, gy, source, now) {
    if (!['outer', 'inner'].includes(tier) || !Number.isFinite(gx) || !Number.isFinite(gy)) {
      hideFollower();
      return;
    }
    const anyEnabled = root.querySelector(`[data-mix-nav="${tier}"][aria-disabled="false"],button.deck-home-label--${tier}:not(:disabled)`);
    if (!anyEnabled) {
      hideFollower();
      return;
    }
    const dt = lastTrackT > 0 ? Math.min(200, Math.max(8, now - lastTrackT)) : 16;
    lastTrackT = now;
    const homeOrbit = anyEnabled.closest('.deck-home-orbit');
    const homePointer = homeOrbit && source === 'pointer';
    const alpha = homePointer ? 1 : 1 - Math.exp(-dt / 68);
    smoothX += alpha * (gx - smoothX);
    smoothY += alpha * (gy - smoothY);

    const mag = Math.hypot(smoothX, smoothY);
    const glow = homePointer ? homePointerGlow : homeOrbit ? homeCameraGlow : subpageGlow;
    if (mag <= glow.onset) {
      hideFollower();
      return;
    }
    const intensity = Math.min(1, (mag - glow.onset) / (glow.full - glow.onset));
    const theta = Math.atan2(smoothY, smoothX);

    const board = anyEnabled.closest('.mix-inline-board');
    if (board) {
      const geo = getRingGeometry(board, tier);
      if (!geo) return;
      const hit = lookupByAngle(geo, theta);
      const auraW = (210 + 90 * intensity).toFixed(1);
      const auraH = (82 + 20 * intensity).toFixed(1);
      const coreW = (86 + 38 * intensity).toFixed(1);
      const coreH = (44 + 14 * intensity).toFixed(1);
      geo.aura?.setAttribute('gradientTransform', `translate(${hit.x.toFixed(1)} ${hit.y.toFixed(1)}) rotate(${hit.tangentDeg.toFixed(1)}) scale(${auraW} ${auraH})`);
      geo.core?.setAttribute('gradientTransform', `translate(${hit.x.toFixed(1)} ${hit.y.toFixed(1)}) rotate(${hit.tangentDeg.toFixed(1)}) scale(${coreW} ${coreH})`);
      if (geo.glider) {
        const run = 92 + 88 * intensity;
        geo.glider.setAttribute('stroke-dasharray', `${run.toFixed(1)} ${(geo.rimLen - run).toFixed(1)}`);
        geo.glider.setAttribute('stroke-dashoffset', (run / 2 - hit.rimS).toFixed(1));
      }
      const opacity = homeOrbit ? intensity : 0.20 + 0.80 * intensity;
      geo.follower?.setAttribute('opacity', opacity.toFixed(3));
      if (geo.otherFollower && geo.otherFollower.getAttribute('opacity') !== '0') {
        geo.otherFollower.setAttribute('opacity', '0');
      }

      let bestSide = null, bestDist = 0.42;
      if (intensity > 0.30) {
        for (const [sName, sAngle] of Object.entries(sideAngles)) {
          const d = Math.abs(angleDiff(theta, sAngle));
          if (d < bestDist) { bestDist = d; bestSide = sName; }
        }
      }
      const candidate = bestSide ? board.querySelector(`[data-mix-nav="${tier}"][data-side="${bestSide}"][aria-disabled="false"]`) : null;
      if (candidate !== nearZone) {
        clearNear();
        if (candidate) {
          candidate.setAttribute('data-gaze-near', '');
          nearZone = candidate;
        }
      }
      return;
    }

    if (homeOrbit) {
      homeOrbit.dataset.gazeLive = tier;
      homeOrbit.style.setProperty('--gaze-live-x', `${(50 + Math.cos(theta) * 38 * Math.min(1, mag)).toFixed(1)}%`);
      homeOrbit.style.setProperty('--gaze-live-y', `${(50 + Math.sin(theta) * 38 * Math.min(1, mag)).toFixed(1)}%`);
      homeOrbit.style.setProperty('--gaze-live-alpha', (0.83 * intensity).toFixed(2));
    }
  }

  function track(tier, gx, gy, source = 'camera') {
    const now = performance.now();
    if (source === 'camera') lastCameraT = now;
    paintTrack(tier, gx, gy, source, now);
  }

  if (pointerFallback && typeof root?.addEventListener === 'function') {
    root.addEventListener('pointermove', e => {
      const now = performance.now();
      if (now - lastCameraT < 650) return;
      if (e.pointerType === 'touch') return;
      const board = e.target.closest?.('.mix-inline-board');
      if (!board) return;
      const activeZone = board.querySelector('[data-mix-nav][aria-disabled="false"]');
      if (!activeZone) return;
      const tier = activeZone.dataset.mixNav;
      const ctm = board.getScreenCTM?.();
      if (!ctm) return;
      const pt = board.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const svgPt = pt.matrixTransform(ctm.inverse());
      const gx = (svgPt.x - CX) / 480;
      const gy = (svgPt.y - CY) / 295;
      paintTrack(tier, gx, gy, 'pointer', now);
    }, { passive: true });
    root.addEventListener('pointerleave', () => {
      if (performance.now() - lastCameraT >= 650) {
        smoothX = 0; smoothY = 0;
        hideFollower();
      }
    }, { passive: true });
  }

  function enter(tier) {
    const target = zone(tier, '上看');
    releaseFocus();
    if (!eligible(target)) return;
    surface = target.closest('.mix-inline-board,.deck-home-orbit');
    surface.dataset.eyeTier = tier;
  }
  function preview(tier, gesture, leadMs = 0) {
    const hit = zone(tier, gesture);
    if (!eligible(hit)) { if (surface) releaseFocus(); return; }
    if (hit === pending) return;
    enter(tier);
    if (!surface) return;
    surface.dataset.eyeSide = sides[gesture];
    pending = hit;
    rail = surface.querySelector(`[data-contour-rail="${tier}"] [data-rail-side="${sides[gesture]}"]`);
    const highlight = () => {
      hit.setAttribute('data-eye-preview', '');
      rail?.classList.add('is-gaze-focused');
    };
    if (leadMs) focusTimer = setTimeout(highlight, leadMs);
    else highlight();
  }
  function clear() {
    releaseFocus();
    hideFollower();
    smoothX = 0; smoothY = 0;
    afterglow?.classList.remove('mix-eye-commit');
    afterglow = null;
    clearTimeout(timer);
  }
  function confirm(tier, gesture) {
    const target = zone(tier, gesture);
    clear();
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return false;
    const board = target.closest('.mix-inline-board,.deck-home-orbit');
    if (!board?.isConnected) return false;
    const side = sides[gesture];
    afterglow = board.querySelector(`[data-contour-rail="${tier}"] [data-rail-side="${side}"]`) || target;
    afterglow.dataset.confirmTier = tier;
    afterglow.dataset.confirmSide = side;
    afterglow.classList.add('mix-eye-commit');
    timer = setTimeout(() => { afterglow?.classList.remove('mix-eye-commit'); afterglow = null; }, 390);
    return true;
  }
  return {enter, preview, confirm, clear, track};
}
