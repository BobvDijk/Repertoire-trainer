// How long things take you: a running average of seconds per item of each kind, so the coach sizes
// today's homework by your pace rather than typical times. Kept with your settings (synced).
import { S, save } from './dom.js';
import { SECONDS } from '../coach.js';

/** Count one item of `kind` that took `ms` (outliers are clipped; a long break doesn't count as work). */
export function measure(kind, ms) {
  if (!(kind in SECONDS) || !(ms > 0)) return;
  const s = Math.min(SECONDS[kind] * 4, Math.max(3, ms / 1000)), m = { ...(S.secm || {}) };
  m[kind] = m[kind] ? Math.round(10 * (0.8 * m[kind] + 0.2 * s)) / 10 : Math.round(10 * s) / 10;
  S.secm = m; save();
}
/** Seconds per item, yours where measured. */
export const pace = () => ({ ...SECONDS, ...(S.secm || {}) });
