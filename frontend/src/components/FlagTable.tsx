import { useId, useState } from 'react'
import type { FlaggedRespondent } from '../api/client'
import { formatCount, formatNumber } from '../lib/format'
import { TABLE } from '../lib/status'
import { Button } from './Button'
import { IconSearch } from './Icons'

type SortKey = 'respondent' | 'csv_row' | 'n_rules' | 'composite'
type Direction = 'ascending' | 'descending'

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: 'respondent', label: 'Respondent', numeric: false },
  { key: 'csv_row', label: 'CSV row', numeric: true },
  { key: 'n_rules', label: 'Rules', numeric: true },
  { key: 'composite', label: 'Composite', numeric: true },
]

const collator = new Intl.Collator('en-GB', { numeric: true })

function compare(a: FlaggedRespondent, b: FlaggedRespondent, key: SortKey): number {
  if (key === 'respondent') return collator.compare(a.respondent, b.respondent)
  // Missing composite scores sort last in both directions' natural order.
  const x = a[key] ?? Number.NEGATIVE_INFINITY
  const y = b[key] ?? Number.NEGATIVE_INFINITY
  return x - y
}

interface FlagTableProps {
  rows: FlaggedRespondent[]
  /** Respondents flagged in total; the API sends the top 200. */
  nFlagged: number
  /** Rows shown before "Show all". */
  pageSize?: number
  /** Rule name -> label, in the order the API lists the rules; used for the filter chips. */
  ruleLabels?: Record<string, string>
}

/** Flagged respondents with the reasons for each flag (BLUEPRINT §7.12), as an explorer
 *  (design.md §11): filter by rule, search by respondent, sort by any column. The API's order
 *  (most rules first, then highest composite) is the default. */
export function FlagTable({ rows, nFlagged, pageSize = 25, ruleLabels = {} }: FlagTableProps) {
  const [sort, setSort] = useState<{ key: SortKey; direction: Direction } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const searchId = useId()

  // Rules that flagged someone in this list, in the API's order, with how many rows they flag.
  const ruleNames = [
    ...Object.keys(ruleLabels).filter((name) => rows.some((r) => r.rules.includes(name))),
    ...[...new Set(rows.flatMap((r) => r.rules))].filter((name) => !(name in ruleLabels)),
  ]
  const ruleCount = (name: string) => rows.filter((r) => r.rules.includes(name)).length

  const needle = query.trim().toLowerCase()
  const filtered = rows.filter(
    (r) =>
      (!needle || r.respondent.toLowerCase().includes(needle) || String(r.csv_row) === needle) &&
      (selected.length === 0 || selected.some((name) => r.rules.includes(name))),
  )

  const sorted = sort
    ? [...filtered].sort((a, b) => {
        const order = compare(a, b, sort.key)
        return sort.direction === 'ascending' ? order : -order
      })
    : filtered
  const visible = showAll ? sorted : sorted.slice(0, pageSize)

  const toggle = (key: SortKey) => {
    if (sort?.key === key) {
      setSort({ key, direction: sort.direction === 'ascending' ? 'descending' : 'ascending' })
    } else {
      // Numbers start with the largest (most suspicious) first; IDs start from A.
      setSort({ key, direction: key === 'respondent' ? 'ascending' : 'descending' })
    }
  }

  if (rows.length === 0) {
    return <p className="text-graphite">No respondent was flagged by any rule.</p>
  }

  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Flagged respondents</h3>
      {/* Outside the table, so it wraps on a phone instead of scrolling with the table. */}
      <p className="text-table text-graphite">
        {rows.length < nFlagged
          ? `The ${formatCount(rows.length)} ranked highest of ${formatCount(nFlagged)} flagged respondents. `
          : `All ${formatCount(nFlagged)} flagged respondents. `}
        Select a column heading to sort.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={searchId} className="sr-only">
          Find a respondent by ID or CSV row
        </label>
        <span className="relative">
          <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate">
            <IconSearch width={16} height={16} />
          </span>
          <input
            id={searchId}
            type="search"
            value={query}
            placeholder="Find respondent or row"
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-10 w-56 rounded-sm border border-field bg-paper pr-3 pl-8 text-table pointer-coarse:min-h-11"
          />
        </span>
        <span className="text-table text-graphite" id={`${searchId}-rules`}>
          Rule:
        </span>
        <ul className="flex flex-wrap gap-1.5" aria-labelledby={`${searchId}-rules`}>
          {ruleNames.map((name) => {
            const on = selected.includes(name)
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${ruleLabels[name] ?? name}, ${ruleCount(name)} in the list`}
                  onClick={() =>
                    setSelected(on ? selected.filter((n) => n !== name) : [...selected, name])
                  }
                  className={`inline-flex min-h-8 items-center gap-1.5 rounded-sm border px-2.5 text-table ${
                    on
                      ? 'border-signal bg-signal-soft font-semibold text-signal'
                      : 'border-rule bg-paper text-ink hover:bg-canvas'
                  }`}
                >
                  {on && <span aria-hidden="true">✓</span>}
                  {ruleLabels[name] ?? name}
                  <span className="tabular-nums text-graphite">{ruleCount(name)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      <p className="text-table text-graphite" aria-live="polite">
        {filtered.length === rows.length
          ? `${formatCount(rows.length)} in the list`
          : `${formatCount(filtered.length)} of ${formatCount(rows.length)} match`}
      </p>
      <div className={TABLE.box} role="region" aria-label="Flagged respondents" tabIndex={0}>
        <table className={TABLE.table}>
          <caption className="sr-only">Flagged respondents</caption>
          <thead className={TABLE.head}>
            <tr>
              {COLUMNS.map((column) => {
                const active = sort?.key === column.key
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={active ? sort.direction : undefined}
                    className={column.numeric ? TABLE.thNum : TABLE.th}
                  >
                    <button
                      type="button"
                      onClick={() => toggle(column.key)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-sm font-semibold text-graphite hover:text-ink"
                    >
                      {column.label}
                      <span aria-hidden="true" className={active ? 'text-ink' : 'text-rule'}>
                        {active && sort.direction === 'ascending' ? '↑' : '↓'}
                      </span>
                    </button>
                  </th>
                )
              })}
              <th scope="col" className={TABLE.th}>
                Reasons
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.csv_row}>
                <th scope="row" className={`${TABLE.td} font-normal whitespace-nowrap`}>
                  {row.respondent}
                </th>
                <td className={TABLE.tdNum}>{row.csv_row}</td>
                <td className={TABLE.tdNum}>{row.n_rules}</td>
                <td className={TABLE.tdNum}>{formatNumber(row.composite)}</td>
                <td className={`${TABLE.td} min-w-72`}>
                  <ul className="space-y-0.5">
                    {row.reasons.split('; ').map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > pageSize && (
        <Button variant="text" onClick={() => setShowAll(!showAll)}>
          {showAll ? `Show the first ${pageSize}` : `Show all ${formatCount(sorted.length)}`}
        </Button>
      )}
    </div>
  )
}
