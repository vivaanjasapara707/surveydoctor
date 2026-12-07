import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { analyzeBfi, analyzeFeedback } from '../test/fixtures'
import { FlagTable } from './FlagTable'

// The course-feedback sample: 5,127 flagged, of which the API sends the 200 ranked highest.
const { flagged, n_flagged } = analyzeFeedback.careless

const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
const firstCells = () => bodyRows().map((row) => within(row).getByRole('rowheader').textContent)
const header = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

describe('FlagTable', () => {
  it('starts in the API order and shows 25 rows', () => {
    render(<FlagTable rows={flagged} nFlagged={n_flagged} />)
    expect(bodyRows()).toHaveLength(25)
    expect(firstCells()[0]).toBe(flagged[0].respondent)
    expect(
      screen.getByText(/The 200 ranked highest of 5,127 flagged respondents/),
    ).toBeInTheDocument()
  })

  it('says when every flagged respondent is listed', () => {
    const bfi = analyzeBfi.careless
    render(<FlagTable rows={bfi.flagged} nFlagged={bfi.n_flagged} />)
    expect(screen.getByText(/All 166 flagged respondents/)).toBeInTheDocument()
  })

  it('shows each reason for a flag on its own line', () => {
    render(<FlagTable rows={flagged} nFlagged={n_flagged} />)
    const first = bodyRows()[0]
    const reasons = within(first)
      .getAllByRole('listitem')
      .map((li) => li.textContent)
    expect(reasons).toEqual(flagged[0].reasons.split('; '))
    expect(first).toHaveTextContent(String(flagged[0].csv_row))
  })

  it('filters by rule, with the number of respondents per rule in the list', () => {
    const labels = Object.fromEntries(analyzeFeedback.careless.rules.map((r) => [r.name, r.label]))
    render(<FlagTable rows={flagged} nFlagged={n_flagged} ruleLabels={labels} />)
    const longstring = flagged.filter((r) => r.rules.includes('longstring')).length
    const chip = screen.getByRole('button', { name: `Longstring ${longstring} in the list` })
    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(bodyRows()).toHaveLength(Math.min(longstring, 25))
    expect(screen.getByText(`${longstring} of 200 match`)).toBeInTheDocument()
    for (const row of bodyRows()) {
      expect(row).toHaveTextContent(/Longstring/)
    }
  })

  it('finds a respondent by ID or CSV row', () => {
    render(<FlagTable rows={flagged} nFlagged={n_flagged} />)
    const search = screen.getByRole('searchbox', { name: 'Find a respondent by ID or CSV row' })
    fireEvent.change(search, { target: { value: flagged[3].respondent } })
    expect(firstCells()).toEqual([flagged[3].respondent])
    fireEvent.change(search, { target: { value: String(flagged[5].csv_row) } })
    expect(firstCells()).toContain(flagged[5].respondent)
  })

  it('sorts by a column and marks it with aria-sort', () => {
    render(<FlagTable rows={flagged} nFlagged={n_flagged} />)
    fireEvent.click(header('CSV row'))
    const th = header('CSV row').closest('th')!
    expect(th).toHaveAttribute('aria-sort', 'descending')
    const max = Math.max(...flagged.map((r) => r.csv_row))
    expect(bodyRows()[0]).toHaveTextContent(String(max))

    fireEvent.click(header('CSV row'))
    expect(th).toHaveAttribute('aria-sort', 'ascending')
    const min = Math.min(...flagged.map((r) => r.csv_row))
    expect(within(bodyRows()[0]).getAllByRole('cell')[0]).toHaveTextContent(String(min))
  })

  it('sorts respondent IDs as numbers, not as text', () => {
    const rows = [
      { ...flagged[0], respondent: '100', csv_row: 3 },
      { ...flagged[0], respondent: '9', csv_row: 2 },
      { ...flagged[0], respondent: '20', csv_row: 4 },
    ]
    render(<FlagTable rows={rows} nFlagged={3} />)
    fireEvent.click(header('Respondent'))
    expect(firstCells()).toEqual(['9', '20', '100'])
  })

  it('puts missing composite scores last', () => {
    const rows = [
      { ...flagged[0], composite: null, csv_row: 2, respondent: 'a' },
      { ...flagged[0], composite: 0.5, csv_row: 3, respondent: 'b' },
      { ...flagged[0], composite: 0.9, csv_row: 4, respondent: 'c' },
    ]
    render(<FlagTable rows={rows} nFlagged={3} />)
    fireEvent.click(header('Composite'))
    expect(firstCells()).toEqual(['c', 'b', 'a'])
    expect(bodyRows()[2]).toHaveTextContent('—')
  })

  it('shows all rows on request', () => {
    render(<FlagTable rows={flagged} nFlagged={n_flagged} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 200' }))
    expect(bodyRows()).toHaveLength(200)
  })

  it('says when nobody was flagged', () => {
    render(<FlagTable rows={[]} nFlagged={0} />)
    expect(screen.getByText('No respondent was flagged by any rule.')).toBeInTheDocument()
  })
})
