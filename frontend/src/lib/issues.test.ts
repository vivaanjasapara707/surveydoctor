import { describe, expect, it } from 'vitest'
import { analyzeBfi } from '../test/fixtures'
import { groupIssues } from './issues'

describe('groupIssues', () => {
  it('puts blank answers in one row, as the report does', () => {
    const rows = groupIssues(analyzeBfi.issues)
    expect(rows).toHaveLength(1)
    expect(rows[0].finding).toBe('Blank or NA answers in 24 columns')
    expect(rows[0].detail.startsWith('A1 16 · A2 27 · A3 26')).toBe(true)
    expect(rows[0].count).toBe(analyzeBfi.issues.reduce((sum, i) => sum + i.count, 0))
  })

  it('keeps other issues in their own rows with examples', () => {
    const rows = groupIssues([
      {
        kind: 'invalid_answers',
        count: 2,
        message: "2 invalid answer(s) in 'Q1'.",
        column: 'Q1',
        examples: ['7', 'x'],
      },
      {
        kind: 'missing_answers',
        count: 3,
        message: "3 blank or NA answer(s) in 'Q2'.",
        column: 'Q2',
        examples: [],
      },
    ])
    expect(rows.map((r) => [r.finding, r.detail, r.count])).toEqual([
      ['Blank or NA answers in Q2', 'Q2 3', 3],
      ["2 invalid answer(s) in 'Q1'.", 'Examples: 7, x', 2],
    ])
  })
})
