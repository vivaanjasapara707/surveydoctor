import type { RobustnessResponse } from '../api/client'
import { niceTicks, percentAlong } from '../lib/axis'
import { formatNumber } from '../lib/format'

type Robustness = RobustnessResponse['robustness']

/** The declared estimate with its 95% CI on all respondents and without each flag variant,
 *  against a zero line (design.md §11). A variant that changed the result says "changed". */
export function RobustnessForest({ robustness }: { robustness: Robustness }) {
  const rows = robustness.variants
  const values = rows.flatMap((v) => [v.ci_low, v.ci_high, v.estimate])
  const known = values.filter((v): v is number => v !== null)
  const rawLo = Math.min(0, ...known)
  const rawHi = Math.max(0, ...known)
  const pad = (rawHi - rawLo || 1) * 0.12
  const ticks = niceTicks(rawLo - pad, rawHi + pad, 5)
  const lo = Math.min(rawLo - pad, ticks[0])
  const hi = Math.max(rawHi + pad, ticks[ticks.length - 1])
  const at = (v: number) => `${percentAlong(v, lo, hi)}%`
  const zeroMeaning =
    robustness.analysis.type === 'group_comparison' ? '0 = no difference' : '0 = no correlation'
  const digits = ticks.some((t) => Math.abs(t) > 0 && Math.abs(t) < 0.1) ? 2 : 1

  return (
    <figure className="space-y-2">
      <figcaption className="text-table text-graphite">
        {robustness.estimate_label} with its 95% CI for each set of respondents ({zeroMeaning}).
      </figcaption>
      <div
        role="img"
        aria-label={`${robustness.estimate_label} with 95% confidence intervals: ${rows
          .map(
            (v) =>
              `${v.label} ${formatNumber(v.estimate)} (${formatNumber(v.ci_low)} to ${formatNumber(v.ci_high)})${v.changed ? ', changed' : ''}`,
          )
          .join('; ')}.`}
        className="space-y-1"
      >
        {rows.map((v) => (
          <div
            key={v.variant}
            className="grid grid-cols-[1fr_6.5rem] items-center gap-x-3 gap-y-1 sm:grid-cols-[16rem_1fr_9rem]"
          >
            {/* On a phone the label takes its own line, so the plot keeps its width. */}
            <span className="col-span-2 text-table leading-tight sm:col-span-1">
              {v.label}
              {v.changed && <span className="block font-semibold text-review">⚠ changed</span>}
            </span>
            <span className="relative h-9 rounded-sm bg-canvas">
              {ticks.map((t) => (
                <span key={t} className="absolute inset-y-0 w-px bg-rule" style={{ left: at(t) }} />
              ))}
              <span className="absolute inset-y-0 w-0.5 bg-graphite" style={{ left: at(0) }} />
              {v.ci_low !== null && v.ci_high !== null && (
                <span
                  className={`absolute top-1/2 h-0.5 -translate-y-1/2 ${v.changed ? 'bg-review' : 'bg-signal'}`}
                  style={{
                    left: at(v.ci_low),
                    width: `${percentAlong(v.ci_high, lo, hi) - percentAlong(v.ci_low, lo, hi)}%`,
                  }}
                />
              )}
              {v.estimate !== null && (
                <span
                  className={`absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-paper ${v.changed ? 'bg-review' : 'bg-signal'}`}
                  style={{ left: at(v.estimate) }}
                />
              )}
            </span>
            <span className="text-right text-table tabular-nums">
              <span className="font-semibold">{formatNumber(v.estimate)}</span>
              <span className="block text-small text-graphite">
                {formatNumber(v.ci_low)} to {formatNumber(v.ci_high)}
              </span>
            </span>
          </div>
        ))}
        <div
          className="grid grid-cols-[1fr_6.5rem] gap-3 sm:grid-cols-[16rem_1fr_9rem]"
          aria-hidden="true"
        >
          <span className="hidden sm:block" />
          <span className="relative h-5 text-small text-graphite tabular-nums">
            {ticks.map((t) => (
              <span key={t} className="absolute -translate-x-1/2" style={{ left: at(t) }}>
                {t.toFixed(digits)}
              </span>
            ))}
          </span>
          <span />
        </div>
      </div>
    </figure>
  )
}
