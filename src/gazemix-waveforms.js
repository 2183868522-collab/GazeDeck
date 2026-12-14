// Paint the measured range of each bin, with a subtle LCD envelope fill and crisp trace.
// The central trace is only drawn for the app's illustrative demo tracks.
export function instrumentEnvelope(peaks, { width, top, bottom, demoDeck = null }) {
  const center = (top + bottom) / 2;
  const pointY = value => (center - Math.max(-1, Math.min(1, value)) * (bottom - top) / 2).toFixed(2);
  const bars = [];
  const high = [];
  const low = [];
  const fillSegments = [];
  let fillSegment = null;
  let command = 'M';
  for (const [index, peak] of peaks.entries()) {
    if (!peak) {
      command = 'M';
      fillSegment = null;
      continue;
    }
    const x = ((index + .5) * width / peaks.length).toFixed(2);
    const min = pointY(peak[0]), max = pointY(peak[1]);
    bars.push(`M${x} ${min}V${max}`);
    high.push(`${command}${x} ${max}`);
    low.push(`${command}${x} ${min}`);
    if (!fillSegment) {
      fillSegment = { high: [], low: [] };
      fillSegments.push(fillSegment);
    }
    fillSegment.high.push(`${x} ${max}`);
    fillSegment.low.push(`${x} ${min}`);
    command = 'L';
  }

  let outline = high.join('') + low.join('');
  if (demoDeck) {
    const isA = demoDeck === 'A';
    outline = peaks.map((peak, index) => {
      const t = index / (peaks.length - 1);
      const phase = 2 * Math.PI * (t * (isA ? 19 : 17) + .14 * Math.sin(8 * Math.PI * t));
      const carrier = .62 * Math.sin(phase + (isA ? .33 : 1.8)) +
        .23 * Math.sin(2 * Math.PI * t * (isA ? 55 : 42) - .7) + .15 * Math.sin(2 * Math.PI * t * 106 + .1);
      return `${index ? 'L' : 'M'}${(width * t).toFixed(2)} ${pointY(Math.max(-peak[0], peak[1]) * carrier)}`;
    }).join('');
  }
  // Null bins represent gaps in the material, so every contiguous run has its own fill.
  const area = fillSegments.filter(segment => segment.high.length > 1).map(segment =>
    `<path data-mix-wave-fill d="M${segment.high.join('L')}L${segment.low.reverse().join('L')}Z" fill="currentColor" fill-opacity=".14"/>`
  ).join('');
  return `${area}<path data-mix-wave-range d="${bars.join('')}" fill="none" stroke="currentColor" stroke-opacity=".36" stroke-width="1.45" vector-effect="non-scaling-stroke"/>
    <path data-mix-wave-trace d="${outline}" fill="none" stroke="currentColor" stroke-opacity=".96" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
}
