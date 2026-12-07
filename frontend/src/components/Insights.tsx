import { useId, useState } from 'react'
import type { Breakdown, Insights as InsightsData, MeanCI } from '../api/client'
import { percentAlong } from '../lib/axis'
import { formatCount, formatNumber } from '../lib/format'
import { TABLE } from '../lib/status'
import { HEAT_NEGATIVE, HEAT_NEUTRAL, HEAT_POSITIVE } from '../lib/tokens'
import { ChartFrame } from './ChartFrame'
import { Notice } from './Notice'

// Answer shares: below the midpoint in Copper, at it in grey, above it in Signal (shades
// from design.md §11, Ink text ≥ 7.36:1 on each). Every segment is also named in the legend
// and the table, so colour is never the only cue.
const LOW = HEAT_NEGATIVE[2]
const MID = HEAT_NEUTRAL
const HIGH = HEAT_POSITIVE[4]

const percent = (share: number | null) => (share === null ? '—' : `${Math.round(share * 100)}%`)

/** Survey insights (BLUEPRINT §14): what respondents said. Every number comes from the API;
 *  this component only lays it out. */
export function Insights({ insights }: { insights: InsightsData }) {
  const [order, setOrder] = useState<'questionnaire' | 'highest'>('questionnaire')
  const orderId = useId()
  const hasMid = insights.items.some((i) => i.share_mid !== null)
  const items =
    order === 'highest'
      ? [...insights.items].sort((a, b) => (b.share_high ?? 0) - (a.share_high ?? 0))
      : insights.items
  const mid = insights.midpoint

  return (
    <div className="space-y-6">
      <ul className="space-y-2">
        {insights.highlights_sentence && <li>{insights.highlights_sentence}</li>}
        {insights.same_answer_sentence && <li>{insights.same_answer_sentence}</li>}
        <li>{insights.shift_sentence}</li>
      </ul>

      <div>
        <h3 className="font-semibold">Scale averages</h3>
        <p className="text-table text-graphite">
          On the {insights.scale_min}–{insights.scale_max} scale after reverse scoring, with the 95%
          confidence interval, and without the {formatCount(insights.n_flagged_two_rules)}{' '}
          respondents flagged by two or more rules.
        </p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {insights.scales.map((s) => (
            <li key={s.scale} className="rounded-md border border-rule bg-canvas p-4">
              <p className="font-semibold">{s.scale}</p>
              <p className="mt-1 text-section font-semibold tracking-tight tabular-nums">
                {formatNumber(s.all?.mean)}
              </p>
              <p className="text-table text-graphite tabular-nums">
                95% CI {formatNumber(s.all?.ci_low)} to {formatNumber(s.all?.ci_high)} · N{' '}
                {formatCount(s.all?.n ?? 0)}
              </p>
              <MeanBar value={s.all} min={insights.scale_min} max={insights.scale_max} />
              <p className="mt-2 text-table tabular-nums">
                Without flagged: {formatNumber(s.without_flagged?.mean)}{' '}
                <span className="text-graphite">
                  ({s.shift === null ? '—' : `${s.shift >= 0 ? '+' : ''}${formatNumber(s.shift)}`})
                </span>
              </p>
            </li>
          ))}
        </ul>
      </div>

      <ChartFrame
        title="Answers per question"
        description={`For each of ${insights.items.length} questions, the share of answers below, ${hasMid ? 'at and ' : ''}above the middle of the scale (${mid}). Show as table for every number.`}
        caption={`Shares of the answers as given (before reverse scoring); reverse-worded questions are marked. Middle answer: ${mid}.`}
        chart={
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <ul
                className="flex flex-wrap gap-x-4 gap-y-1 text-small text-graphite"
                aria-hidden="true"
              >
                <li className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block size-3 rounded-sm"
                    style={{ backgroundColor: LOW }}
                  />
                  Below {mid}
                </li>
                {hasMid && (
                  <li className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block size-3 rounded-sm"
                      style={{ backgroundColor: MID }}
                    />
                    At {mid}
                  </li>
                )}
                <li className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block size-3 rounded-sm"
                    style={{ backgroundColor: HIGH }}
                  />
                  Above {mid}
                </li>
              </ul>
              <span className="inline-flex items-center gap-2 text-table">
                <label htmlFor={orderId} className="text-graphite">
                  Order
                </label>
                <select
                  id={orderId}
                  value={order}
                  onChange={(e) => setOrder(e.target.value as typeof order)}
                  className="min-h-9 rounded-sm border border-field bg-paper px-2"
                >
                  <option value="questionnaire">As in the questionnaire</option>
                  <option value="highest">Most answers above {mid} first</option>
                </select>
              </span>
            </div>
            <ul className="space-y-1.5">
              {items.map((item) => (
                <li
                  key={item.item}
                  className="grid grid-cols-1 gap-1 sm:grid-cols-[minmax(0,16rem)_1fr] sm:items-center sm:gap-3"
                >
                  <span className="truncate text-table" title={item.question}>
                    <span className="font-mono text-small text-graphite">{item.item}</span>{' '}
                    {item.question !== item.item && item.question}
                    {item.reverse && (
                      <span className="ml-1 text-small text-review">(reversed)</span>
                    )}
                  </span>
                  <span className="flex h-6 overflow-hidden rounded-sm text-small tabular-nums">
                    <Segment share={item.share_low} color={LOW} />
                    {hasMid && <Segment share={item.share_mid} color={MID} />}
                    <Segment share={item.share_high} color={HIGH} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        }
        table={
          <div className={TABLE.box}>
            <table className={TABLE.table}>
              <caption className="sr-only">Answers per question</caption>
              <thead className={TABLE.head}>
                <tr>
                  <th scope="col" className={TABLE.th}>
                    Question
                  </th>
                  <th scope="col" className={TABLE.thNum}>
                    N
                  </th>
                  <th scope="col" className={TABLE.thNum}>
                    Mean
                  </th>
                  <th scope="col" className={TABLE.thNum}>
                    Below {mid}
                  </th>
                  {hasMid && (
                    <th scope="col" className={TABLE.thNum}>
                      At {mid}
                    </th>
                  )}
                  <th scope="col" className={TABLE.thNum}>
                    Above {mid}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.item}>
                    <th scope="row" className={`${TABLE.td} font-normal`}>
                      <span className="font-mono text-small">{item.item}</span>{' '}
                      {item.question !== item.item && item.question}
                      {item.reverse && (
                        <span className="ml-1 text-small text-review">(reversed)</span>
                      )}
                    </th>
                    <td className={TABLE.tdNum}>{formatCount(item.n)}</td>
                    <td className={TABLE.tdNum}>{formatNumber(item.mean)}</td>
                    <td className={TABLE.tdNum}>{percent(item.share_low)}</td>
                    {hasMid && <td className={TABLE.tdNum}>{percent(item.share_mid)}</td>}
                    <td className={TABLE.tdNum}>{percent(item.share_high)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        }
      />

      {insights.breakdowns.length > 0 ? (
        <GroupComparison
          breakdowns={insights.breakdowns}
          scales={insights.scales.map((s) => s.scale)}
          min={insights.scale_min}
          max={insights.scale_max}
          minGroup={insights.min_group_size}
        />
      ) : (
        <Notice kind="note" title="No group comparison">
          <p>
            No column splits the respondents into groups (2 to 30 values, with at least two groups
            of {insights.min_group_size} or more). Add a column such as course, teacher or year
            group to compare averages between groups.
          </p>
        </Notice>
      )}
    </div>
  )
}

function Segment({ share, color }: { share: number | null; color: string }) {
  if (!share) return null
  return (
    <span
      className="flex items-center justify-center overflow-hidden text-ink"
      style={{ width: `${share * 100}%`, backgroundColor: color }}
    >
      {share >= 0.08 ? percent(share) : ''}
    </span>
  )
}

/** A mean and its CI as a mark on the scale range. */
function MeanBar({
  value,
  min,
  max,
}: {
  value: MeanCI | null | undefined
  min: number
  max: number
}) {
  if (!value || value.mean === null) return null
  const at = (v: number | null) => `${percentAlong(v ?? min, min, max)}%`
  return (
    <span className="relative mt-2 block h-3 rounded-sm bg-rule/60" aria-hidden="true">
      {value.ci_low !== null && value.ci_high !== null && (
        <span
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-sm bg-signal/40"
          style={{
            left: at(value.ci_low),
            width: `${percentAlong(value.ci_high, min, max) - percentAlong(value.ci_low, min, max)}%`,
          }}
        />
      )}
      <span
        className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-signal"
        style={{ left: at(value.mean) }}
      />
    </span>
  )
}

function GroupComparison({
  breakdowns,
  scales,
  min,
  max,
  minGroup,
}: {
  breakdowns: Breakdown[]
  scales: string[]
  min: number
  max: number
  minGroup: number
}) {
  const [column, setColumn] = useState(breakdowns[0].column)
  const selectId = useId()
  const breakdown = breakdowns.find((b) => b.column === column) ?? breakdowns[0]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-semibold">Compare groups</h3>
          <p className="text-table text-graphite">
            Scale averages for each group, with 95% confidence intervals. Clearly separated
            intervals suggest a real difference; overlapping intervals do not settle it either way.
          </p>
        </div>
        <span>
          <label htmlFor={selectId} className="block text-table text-graphite">
            Group by
          </label>
          <select
            id={selectId}
            value={breakdown.column}
            onChange={(e) => setColumn(e.target.value)}
            className="mt-1 min-h-10 rounded-sm border border-field bg-paper px-3"
          >
            {breakdowns.map((b) => (
              <option key={b.column} value={b.column}>
                {b.label}
              </option>
            ))}
          </select>
        </span>
      </div>
      <div
        className={TABLE.box}
        role="region"
        aria-label={`Scale averages by ${breakdown.label}`}
        tabIndex={0}
      >
        <table className={TABLE.table}>
          <caption className="sr-only">Scale averages by {breakdown.label}</caption>
          <thead className={TABLE.head}>
            <tr>
              <th scope="col" className={TABLE.th}>
                {breakdown.label}
              </th>
              <th scope="col" className={TABLE.thNum}>
                N
              </th>
              {scales.map((scale) => (
                <th key={scale} scope="col" className={`${TABLE.th} min-w-44`}>
                  {scale}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {breakdown.groups.map((group) => (
              <tr key={group.value}>
                <th scope="row" className={`${TABLE.td} font-normal`}>
                  {group.value}
                </th>
                <td className={TABLE.tdNum}>{formatCount(group.n)}</td>
                {scales.map((scale) => {
                  const value = group.means[scale]
                  return (
                    <td key={scale} className={TABLE.td}>
                      {value ? (
                        <>
                          <span className="tabular-nums">
                            <span className="font-semibold">{formatNumber(value.mean)}</span>{' '}
                            <span className="text-small text-graphite">
                              ({formatNumber(value.ci_low)}–{formatNumber(value.ci_high)})
                            </span>
                          </span>
                          <MeanBar value={value} min={min} max={max} />
                        </>
                      ) : (
                        <span className="text-slate">too few</span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-table text-graphite">
        {breakdown.n_small_groups > 0 &&
          `${breakdown.n_small_groups} group(s) with fewer than ${minGroup} respondents are shown without averages, to keep them stable and anonymous. `}
        {breakdown.n_missing > 0 &&
          `${formatCount(breakdown.n_missing)} respondent(s) have no value in this column. `}
        No significance tests are run here: comparing many groups that way finds differences by
        chance. Declare the one comparison you plan to report under Robustness.
      </p>
    </div>
  )
}
