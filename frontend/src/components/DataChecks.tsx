import { formatCount } from '../lib/format'
import { groupIssues, type Issue } from '../lib/issues'
import { TABLE } from '../lib/status'

/** Data issues as in the report: blank answers in one row, every other issue in its own. */
export function DataChecks({ issues }: { issues: Issue[] }) {
  const rows = groupIssues(issues)
  if (rows.length === 0) {
    return <p>No blank, invalid or removed answers were found.</p>
  }
  return (
    <div className={TABLE.box}>
      <table className={TABLE.table}>
        <caption className="px-3 py-2 text-left text-table text-graphite">
          What was found while reading the answers. Nothing was removed silently.
        </caption>
        <thead className={TABLE.head}>
          <tr>
            <th scope="col" className={TABLE.th}>
              Finding
            </th>
            <th scope="col" className={TABLE.thNum}>
              Count
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className={`${TABLE.td} font-normal`}>
                {row.finding}
                {row.detail && (
                  <span className="mt-1 block font-mono text-small text-graphite">
                    {row.detail}
                  </span>
                )}
              </th>
              <td className={TABLE.tdNum}>{formatCount(row.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
