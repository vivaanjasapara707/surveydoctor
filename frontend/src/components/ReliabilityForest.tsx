import type { ScaleReliability } from '../api/client'
import { niceTicks, percentAlong } from '../lib/axis'
import { formatNumber } from '../lib/format'

/** The 0.70 line: "commonly treated as acceptable" (BLUEPRINT §7.10). */
const ACCEPTABLE = 0.7

/** Alpha per scale with its 95% CI, and omega as a hollow diamond, against the 0.70 line
 *  (design.md §11). Drawn with HTML so it reflows on a phone; the numbers come from the API
 *  and are also printed at the end of each row. */
export function ReliabilityForest({ scales }: { scales: ScaleReliability[] }) {
  const values = scales.flatMap((s) => [s.alpha, s.alpha_ci_low, s.omega_total])
  const lowest = Math.min(ACCEPTABLE, ...values.filter((v): v is number => v !== null))
  // Axis from a round value below everything shown, up to 1.
  const lo = Math.max(-1, Math.floor(lowest * 10 - 0.5) / 10)
  const hi = 1
  const ticks = niceTicks(lo, hi)
  const at = (v: number) => `${percentAlong(v, lo, hi)}%`

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-small text-graphite" aria-hidden="true">
        <li className="inline-flex items-center gap-2">
          <span className="relative inline-block h-3 w-6">
            <span className="absolute top-1/2 h-0.5 w-full -translate-y-1/2 bg-signal" />
            <span className="absolute top-1/2 left-1/2 size-2.5 -translate-1/2 rounded-full bg-signal" />
          </span>
          Alpha with 95% CI
        </li>
        <li className="inline-flex items-center gap-2">
          <span className="inline-block size-2.5 rotate-45 border-2 border-signal bg-paper" />
          Omega
        </li>
        <li className="inline-flex items-center gap-2">
          <span className="inline-block h-3 border-l-2 border-dashed border-graphite" />
          0.70, commonly treated as acceptable
        </li>
      </ul>

      <div className="space-y-1">
        {scales.map((s) => (
          <div
            key={s.scale}
            className="grid grid-cols-[7rem_1fr_3.5rem] items-center gap-3 sm:grid-cols-[10rem_1fr_4rem]"
          >
            <span className="truncate text-table font-semibold" title={s.scale}>
              {s.scale}
            </span>
            <span className="relative h-8 rounded-sm bg-canvas">
              {ticks.map((t) => (
                <span key={t} className="absolute inset-y-0 w-px bg-rule" style={{ left: at(t) }} />
              ))}
              <span
                className="absolute inset-y-0 border-l-2 border-dashed border-graphite"
                style={{ left: at(ACCEPTABLE) }}
              />
              {s.alpha_ci_low !== null && s.alpha_ci_high !== null && (
                <span
                  className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-signal"
                  style={{
                    left: at(s.alpha_ci_low),
                    width: `${percentAlong(s.alpha_ci_high, lo, hi) - percentAlong(s.alpha_ci_low, lo, hi)}%`,
                  }}
                />
              )}
              {s.omega_total !== null && (
                <span
                  className="absolute top-1/2 size-2.5 -translate-1/2 rotate-45 border-2 border-signal bg-paper"
                  style={{ left: at(s.omega_total) }}
                />
              )}
              {s.alpha !== null && (
                <span
                  className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-paper bg-signal"
                  style={{ left: at(s.alpha) }}
                />
              )}
            </span>
            <span className="text-right text-table font-semibold tabular-nums">
              {formatNumber(s.alpha)}
            </span>
          </div>
        ))}
        <div
          className="grid grid-cols-[7rem_1fr_3.5rem] gap-3 sm:grid-cols-[10rem_1fr_4rem]"
          aria-hidden="true"
        >
          <span />
          <span className="relative h-5 text-small text-graphite tabular-nums">
            {ticks.map((t) => (
              <span key={t} className="absolute -translate-x-1/2" style={{ left: at(t) }}>
                {t.toFixed(1)}
              </span>
            ))}
          </span>
          <span className="text-right text-small text-graphite">alpha</span>
        </div>
      </div>
    </div>
  )
}
