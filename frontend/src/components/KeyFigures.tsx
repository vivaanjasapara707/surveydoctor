import type { ReactNode } from 'react'

export interface KeyFigure {
  label: string
  value: string
  /** Optional line under the value, e.g. "24.5% of respondents". */
  note?: ReactNode
}

/** Key numbers as a row of cards, e.g. responses and columns in the uploaded file. */
export function KeyFigures({ figures }: { figures: KeyFigure[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {figures.map((figure) => (
        <div
          key={figure.label}
          className="rounded-md border border-rule bg-paper px-4 py-3 shadow-card"
        >
          <dt className="text-table text-graphite">{figure.label}</dt>
          <dd className="mt-1 text-section font-semibold tracking-tight tabular-nums">
            {figure.value}
          </dd>
          {figure.note && <dd className="text-small text-graphite">{figure.note}</dd>}
        </div>
      ))}
    </dl>
  )
}
