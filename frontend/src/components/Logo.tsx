import { COLORS } from '../lib/tokens'

/** The SurveyDoctor mark: a check drawn into a pulse line, in a Signal square (design.md §11).
 *  The same drawing is the favicon. */
export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
        <rect width="32" height="32" rx="7" fill={dark ? COLORS.sky : COLORS.signal} />
        <path
          d="M5 17h5l2.5-5 4 9 6.5-12"
          fill="none"
          stroke={dark ? COLORS.night : COLORS.paper}
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={`text-sub font-semibold tracking-tight ${dark ? 'text-paper' : 'text-ink'}`}>
        SurveyDoctor
      </span>
    </span>
  )
}
