import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { analyzeBfi, analyzeFeedback } from '../test/fixtures'
import { Insights } from './Insights'

const table = () => screen.getByRole('table', { name: 'Answers per question' })

describe('Insights', () => {
  it('states the API sentences, including the same-answer finding', () => {
    render(<Insights insights={analyzeFeedback.insights} />)
    expect(
      screen.getByText(/2,985 respondents \(51\.3%\) gave the same answer to every question/),
    ).toBeInTheDocument()
    expect(screen.getByText(/The highest-rated question is Q17/)).toBeInTheDocument()
    expect(screen.getByText(/Leaving out the 1,408 respondents/)).toBeInTheDocument()
  })

  it('shows each scale average with the value without flagged respondents', () => {
    render(<Insights insights={analyzeFeedback.insights} />)
    const instructor = analyzeFeedback.insights.scales.find((s) => s.scale === 'Instructor')!
    const card = screen.getByText('Instructor', { selector: 'p' }).closest('li')!
    expect(card).toHaveTextContent(instructor.all!.mean!.toFixed(2))
    expect(card).toHaveTextContent(
      `Without flagged: ${instructor.without_flagged!.mean!.toFixed(2)}`,
    )
  })

  it('lists every question with its answer shares, also as a table', () => {
    render(<Insights insights={analyzeFeedback.insights} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show as table' }))
    const rows = within(table()).getAllByRole('row')
    expect(rows).toHaveLength(29)
    const q1 = analyzeFeedback.insights.items[0]
    expect(rows[1]).toHaveTextContent(`Q1 ${q1.question}`)
    expect(rows[1]).toHaveTextContent(`${Math.round(q1.share_high! * 100)}%`)
    // A 1–5 scale has a middle answer, so there is an "At 3" column.
    expect(within(table()).getByRole('columnheader', { name: 'At 3' })).toBeInTheDocument()
  })

  it('has no middle column on an even scale, and marks reverse-worded questions', () => {
    render(<Insights insights={analyzeBfi.insights} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show as table' }))
    expect(within(table()).queryByRole('columnheader', { name: /^At / })).not.toBeInTheDocument()
    expect(within(table()).getByRole('row', { name: /^A1/ })).toHaveTextContent('(reversed)')
  })

  it('compares groups and switches the grouping column', () => {
    render(<Insights insights={analyzeFeedback.insights} />)
    const region = () => screen.getByRole('region', { name: /Scale averages by/ })
    // Header row plus 3 instructors.
    expect(within(region()).getAllByRole('row')).toHaveLength(4)
    fireEvent.change(screen.getByLabelText('Group by'), { target: { value: 'Course' } })
    expect(region()).toHaveAccessibleName('Scale averages by Course')
    // Header row plus 13 courses.
    expect(within(region()).getAllByRole('row')).toHaveLength(14)
  })

  it('orders questions by agreement on request', () => {
    render(<Insights insights={analyzeFeedback.insights} />)
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'highest' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show as table' }))
    const highest = [...analyzeFeedback.insights.items].sort(
      (a, b) => (b.share_high ?? 0) - (a.share_high ?? 0),
    )[0]
    expect(within(table()).getAllByRole('row')[1]).toHaveTextContent(highest.item)
  })
})
