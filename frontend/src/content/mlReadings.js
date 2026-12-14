/**
 * Plain-language sentences and labels for the Phase 4 model pages (Modules 4 and 5).
 * Pure functions of API data: no numbers are invented here, only described.
 */
import { formatIndianCompact, formatNumber } from '../utils/format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** log10 error → "×3.3" (footprint models are scored on the number of zeros). */
export const factor = (logErr) => (isNum(logErr) ? `×${formatNumber(10 ** logErr, 1)}` : '—');

/** Amount with its unit in Indian compact notation: "1.04 L GJ". */
export const amount = (v, unit) => (isNum(v) ? `${formatIndianCompact(v)}${unit ? ` ${unit}` : ''}`.replace(/\s+/g, ' ') : '—');

/** Typical error in the unit people read: points for scores, a factor for footprints. */
export function typicalError(kind, mae) {
  if (!isNum(mae)) return '—';
  return kind === 'log_amount' ? `off by ${factor(mae)}` : `±${formatNumber(mae, 1)} points`;
}

/** One of three honest outcomes per target. */
export function targetVerdict(target) {
  if (!target?.used) return { key: 'none', label: 'Not tested', tone: 'neutral' };
  if (target.used === 'overall_median') return { key: 'not_predictable', label: 'Not predictable', tone: 'danger' };
  if (target.used === 'sector_median') return { key: 'rough', label: 'Rough guide: sector typical value', tone: 'warning' };
  return { key: 'usable', label: 'Usable model estimate', tone: 'success' };
}

/** "Linear regression (ridge) was typically off by ×3.3; the best simple rule by ×4.0." */
export function verdictReading(target) {
  if (!target?.models?.length) return null;
  const best = target.models.find((m) => m.bestLearned);
  const baselines = target.models.filter((m) => m.isBaseline);
  const bestBase = baselines.reduce((a, m) => (!a || m.metrics.mae.mean < a.metrics.mae.mean ? m : a), null);
  if (!best || !bestBase) return null;
  const v = targetVerdict(target);
  const err = (m) => typicalError(target.kind, m.metrics.mae.mean);
  const head = `${best.label} was ${err(best)}; the best simple rule (${bestBase.label.toLowerCase()}) ${err(bestBase)}.`;
  if (v.key === 'usable') return `${head} The model won clearly, so estimates come from it.`;
  if (v.key === 'rough') return `${head} The model did not win clearly, so estimates use the sector’s typical value instead.`;
  return `${head} No model beat giving every company the same middle value, so no estimates are shown.`;
}

/** Significance of a learned model against both simple rules. */
export function beatsText(model) {
  if (model.isBaseline) return 'Simple rule';
  const v = Object.values(model.vsBaselines ?? {});
  if (!v.length) return '—';
  const worstP = Math.max(...v.map((x) => x.wilcoxonP ?? 1));
  const minRepeats = Math.min(...v.map((x) => x.repeatsBetter ?? 0));
  const p = worstP < 0.001 ? 'p < 0.001' : `p = ${formatNumber(worstP, 3)}`;
  return `${model.beatsBaselines ? 'Yes' : 'No'} (${p}; better in ${minRepeats} of 5 rounds)`;
}

/** Direction words for a driver of a footprint estimate (log10 points) or a score (points). */
export function driverText(kind, points) {
  if (!isNum(points)) return '—';
  if (kind === 'log_amount') {
    const f = 10 ** points;
    return points >= 0 ? `pushes up (×${formatNumber(f, 2)})` : `pushes down (×${formatNumber(f, 2)})`;
  }
  return `${points >= 0 ? '+' : '−'}${formatNumber(Math.abs(points), 1)} points`;
}

// ── Module 5 ──────────────────────────────────────────────────────────────────
export const VERDICT = {
  consistent: { label: 'Figures agree', tone: 'success' },
  consistent_relative: { label: 'Agrees per rupee of revenue', tone: 'success' },
  not_supported: { label: 'Figures moved the other way', tone: 'danger' },
  flat: { label: 'Figure barely changed', tone: 'warning' },
  aim_only: { label: 'An aim or practice, not a result', tone: 'neutral' },
  context_only: { label: 'Trend shown for context', tone: 'neutral' },
  no_data: { label: 'No figures to compare', tone: 'neutral' },
};

export const SIGNAL_LABEL = { quantity: 'number', targetYear: 'target year', baseline: 'baseline year', assurance: 'outside check' };

export const pct = (v) => (isNum(v) ? `${Math.round(v * 100)}%` : '—');

/** "12 claims found in 340 environment-related sentences; 9 specific (75%). 2 to review." */
export function companyReading(s) {
  if (!s || !isNum(s.claims)) return null;
  if (s.claims === 0) return `No environmental claims found in ${s.sentencesScanned} environment-related sentences.`;
  const share = s.claims ? Math.round((s.specific / s.claims) * 100) : 0;
  const ns = s.checks?.not_supported ?? 0;
  const parts = [`${s.claims} claims found in ${s.sentencesScanned} environment-related sentences; ${s.specific} are specific (${share}%).`];
  if (ns) parts.push(`${ns} ${ns === 1 ? 'claim has' : 'claims have'} figures that moved the other way.`);
  parts.push(s.toReview ? `${s.toReview} worth a closer look.` : 'None flagged for review.');
  return parts.join(' ');
}

/** Primary score of a model for one task (test F1, cross-validated F1 or nDCG@10). */
export function primaryScore(task, model) {
  const r = model.results ?? {};
  const val = (x) => (isNum(x) ? x : isNum(x?.mean) ? x.mean : null);
  if (task === 'evidence_retrieval') return { label: 'nDCG@10', value: val(r.all?.ndcg10) };
  if (task === 'claim_detection') return { label: 'F1 (test)', value: val(r.test?.f1) };
  return { label: 'F1 (cross-validated)', value: val(r.crossValidation?.f1) };
}

export const pText = (p) => (!isNum(p) ? '—' : p < 0.001 ? 'p < 0.001' : `p = ${formatNumber(p, 3)}`);
