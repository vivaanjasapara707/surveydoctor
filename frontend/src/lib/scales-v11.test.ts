import { describe, expect, it } from 'vitest'
import { inspectGoogleForms } from '../test/fixtures'
import {
  buildSchema,
  candidateColumns,
  columnRoles,
  draftFromSchema,
  emptyDraft,
  validateDraft,
  type ScaleDraft,
} from './scales'

// Attention checks and start/end times (BLUEPRINT §14).

const columns = candidateColumns(inspectGoogleForms)
const questionText = inspectGoogleForms.question_text

function teamwork(extra: Partial<ScaleDraft> = {}): ScaleDraft {
  return {
    ...emptyDraft(columns, { min: 1, max: 5 }),
    scales: [{ id: 'team', name: 'Teamwork' }],
    assignment: { Q1: 'team', Q2: 'team', Q3: 'team', Q4: 'team' },
    ...extra,
  }
}

describe('attention checks and start/end times', () => {
  it('are sent in the schema', () => {
    const draft = teamwork({ startColumn: 'Timestamp', endColumn: 'Q8', attention: { Q9: '4' } })
    expect(validateDraft(draft, columns, null)).toEqual([])
    const schema = buildSchema(draft, columns, questionText, null)
    expect([schema.start_column, schema.end_column]).toEqual(['Timestamp', 'Q8'])
    expect(schema.attention_checks).toEqual({ Q9: 4 })
  })

  it('are left out when not used', () => {
    const schema = buildSchema(teamwork(), columns, questionText, null)
    expect(schema.attention_checks).toBeNull()
    expect(schema.start_column).toBeNull()
    expect(schema.end_column).toBeNull()
  })

  it('name the role of each column', () => {
    const roles = columnRoles(teamwork({ idColumn: 'Q8', attention: { Q9: '4' } }))
    expect(roles).toEqual({ Q8: 'ID', Q9: 'attention check' })
  })

  it('refuse an incomplete or conflicting setup', () => {
    expect(validateDraft(teamwork({ startColumn: 'Timestamp' }), columns, null)).toEqual([
      'Choose both a start-time and an end-time column, or neither.',
    ])
    const both = teamwork({ durationColumn: 'Q8', startColumn: 'Timestamp', endColumn: 'Q9' })
    expect(validateDraft(both, columns, null)).toEqual([
      'Use either one completion-time column or start and end columns, not both.',
    ])
    expect(validateDraft(teamwork({ attention: { Q9: '' } }), columns, null)).toEqual([
      'Choose the instructed answer for the attention check Q9.',
    ])
    expect(validateDraft(teamwork({ attention: { Q9: '7' } }), columns, null)).toEqual([
      'The instructed answer for the attention check Q9 (7) is outside the range 1–5.',
    ])
  })

  it('survive saving and loading the schema', () => {
    const schema = {
      ...buildSchema(teamwork(), columns, questionText, null),
      start_column: 'Timestamp',
      end_column: 'Q8',
      attention_checks: { Q9: 4 },
    }
    const result = draftFromSchema(schema, columns)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.draft.attention).toEqual({ Q9: '4' })
    expect([result.draft.startColumn, result.draft.endColumn]).toEqual(['Timestamp', 'Q8'])
  })
})
