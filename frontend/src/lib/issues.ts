import type { AnalyzeResponse } from '../api/client'
import { formatCount } from './format'

export type Issue = AnalyzeResponse['issues'][number]

export interface IssueRow {
  key: string
  finding: string
  detail: string
  count: number
}

/** Data issues as in the report: blank answers in one row listing the columns and their
 *  counts, every other issue in its own row (design.md §11). */
export function groupIssues(issues: Issue[]): IssueRow[] {
  const blanks = issues.filter((i) => i.kind === 'missing_answers')
  const rows: IssueRow[] = []
  if (blanks.length > 0) {
    rows.push({
      key: 'missing_answers',
      finding:
        blanks.length === 1
          ? `Blank or NA answers in ${blanks[0].column}`
          : `Blank or NA answers in ${blanks.length} columns`,
      detail: blanks.map((i) => `${i.column} ${formatCount(i.count)}`).join(' · '),
      count: blanks.reduce((sum, i) => sum + i.count, 0),
    })
  }
  issues
    .filter((i) => i.kind !== 'missing_answers')
    .forEach((i, n) =>
      rows.push({
        key: `${i.kind}-${n}`,
        finding: i.message,
        detail: i.examples.length > 0 ? `Examples: ${i.examples.join(', ')}` : '',
        count: i.count,
      }),
    )
  return rows
}
