import { useState, type ReactNode } from 'react'
import { Button } from './Button'

interface ChartFrameProps {
  title: string
  /** What the chart shows, in numbers, for screen readers (design.md §4 "Charts"). */
  description: string
  caption?: ReactNode
  chart: ReactNode
  table: ReactNode
  /** Controls for the chart and its table (such as a sort order). They sit beside the toggle,
   *  outside the chart's image, so that screen readers can reach them. */
  controls?: ReactNode
}

/** A chart with a title, a caption and a "Show as table" toggle (design.md §7). */
export function ChartFrame({
  title,
  description,
  caption,
  chart,
  table,
  controls,
}: ChartFrameProps) {
  const [asTable, setAsTable] = useState(false)
  return (
    <figure className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {controls}
          <Button variant="text" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
            {asTable ? 'Show as chart' : 'Show as table'}
          </Button>
        </span>
      </div>
      {asTable ? (
        table
      ) : (
        <div role="img" aria-label={description}>
          {chart}
        </div>
      )}
      {caption && <figcaption className="text-table text-graphite">{caption}</figcaption>}
    </figure>
  )
}
