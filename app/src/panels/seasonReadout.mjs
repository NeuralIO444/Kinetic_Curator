// seasonReadout.mjs — teamLab TL7.2 (#2750): the DEV season readout's rows, [label, text]. Pure.
const signed = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)} %`;

export function seasonReadout(season) {
  if (!season?.on) return [['SET', 'OFF']];
  return [
    ['PHASE', season.phase.toFixed(4)],
    ['TEMPERATURE', signed(season.temperature)],
    ['DENSITY', signed(season.density)],
    ['BLOOM', signed(season.bloom)],
    ['CONTENT', signed(season.content)],
  ];
}
