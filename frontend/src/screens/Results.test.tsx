import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { analyzeBfi, robustnessGender, sampleSchemaBfi } from '../test/fixtures'
import { Results } from './Results'

const file = new File(['id,A1\n'], 'bfi.csv', { type: 'text/csv' })

function setup(robustness: Parameters<typeof Results>[0]['robustness'] = null) {
  const onChangeScales = vi.fn()
  const onCheckRobustness = vi.fn()
  render(
    <Results
      results={analyzeBfi}
      robustness={robustness}
      file={file}
      schema={sampleSchemaBfi}
      onChangeScales={onChangeScales}
      onCheckRobustness={onCheckRobustness}
    />,
  )
  return { onChangeScales, onCheckRobustness }
}

describe('Results', () => {
  it('puts the verdict from the API first', () => {
    setup()
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent('Review before drawing conclusions')
    expect(
      screen.getByText(
        'Look at careless responding and reliability before drawing conclusions. Not checked: robustness.',
      ),
    ).toBeInTheDocument()
  })

  it('shows one chip per check, with a word and not only a colour', () => {
    setup()
    const list = screen.getByRole('list', { name: 'Checks' })
    const chips = within(list).getAllByRole('listitem')
    // Each tile: the check, its status as a word (with an icon), and the API's reason.
    expect(chips.map((c) => c.textContent)).toEqual([
      'Careless responding⚠Review72 respondents were flagged by two or more rules.',
      'Reliability⚠ReviewAlpha is below 0.70 for Openness.',
      'Factor structure✓No concernKMO is 0.85 and every scale has a factor of its own.',
      'RobustnessNot checkedNo analysis was declared.',
    ])
    expect(within(list).getByRole('link', { name: /Careless responding/ })).toHaveAttribute(
      'href',
      '#careless',
    )
    expect(within(list).getByRole('link', { name: /Robustness/ })).toHaveAttribute(
      'href',
      '#robustness',
    )
  })

  it('offers the robustness check while it has not been run', () => {
    const { onCheckRobustness } = setup()
    const section = document.getElementById('robustness')!
    expect(section).toHaveTextContent('Not checked yet.')
    fireEvent.click(within(section).getByRole('button', { name: 'Check robustness' }))
    expect(onCheckRobustness).toHaveBeenCalled()
  })

  it('uses the verdict band from the robustness check once it has run', () => {
    setup({ analysis: robustnessGender.robustness.analysis, response: robustnessGender })
    const chips = within(screen.getByRole('list', { name: 'Checks' })).getAllByRole('listitem')
    expect(chips[3]).toHaveTextContent(/^Robustness✓No concern/)
    // The robustness response's own sentence no longer lists robustness as not checked.
    expect(
      screen.getByText('Look at careless responding and reliability before drawing conclusions.'),
    ).toBeInTheDocument()
    const section = document.getElementById('robustness')!
    expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent('Robustness')
    expect(section).toHaveTextContent(/✓\s*No concern/)
    // The forest plot states each variant's estimate and interval in words.
    expect(within(section).getByRole('img')).toHaveAccessibleName(
      /All respondents -0\.40 \(-0\.47 to -0\.32\)/,
    )
    expect(section).toHaveTextContent(robustnessGender.robustness.sentence)
  })

  it('offers the three downloads', () => {
    setup()
    const section = document.getElementById('downloads')!
    for (const name of ['Download report', 'Download flags (CSV)', 'Download schema (JSON)']) {
      expect(within(section).getByRole('button', { name })).toBeEnabled()
    }
  })

  it('shows the key figures', () => {
    setup()
    const figure = (label: string) => screen.getByText(label).nextElementSibling
    expect(figure('Respondents')).toHaveTextContent('2,800')
    expect(figure('Flagged by 1+ rule')).toHaveTextContent('686')
    expect(figure('Flagged by 2+ rules')).toHaveTextContent('72')
  })

  it('lists the rules, including the ones that were not applied', () => {
    setup()
    const rules = screen.getByRole('table', { name: /Rules used to flag respondents/ })
    expect(within(rules).getByRole('row', { name: /Even-odd consistency/ })).toHaveTextContent(
      '490',
    )
    expect(within(rules).getByRole('row', { name: /Seconds per item/ })).toHaveTextContent(
      'not applied (no completion-time column)',
    )
  })

  it('shows alpha and omega per scale, as a plot and as a table', () => {
    setup()
    const section = document.getElementById('reliability')!
    expect(within(section).getByRole('img')).toHaveAccessibleName(
      /Agreeableness: alpha 0\.70 \(95% CI 0\.69 to 0\.72\), omega 0\.72/,
    )
    fireEvent.click(within(section).getByRole('button', { name: 'Show as table' }))
    const table = screen.getByRole('table', { name: /Reliability of each scale/ })
    expect(within(table).getByRole('row', { name: /^Agreeableness/ })).toHaveTextContent(
      /5\s*2,709\s*0\.70\s*0\.69 to 0\.72\s*0\.72/,
    )
  })

  it('marks cross-loading questions with a word', () => {
    setup()
    const loadings = screen.getByRole('table', { name: 'Factor loadings' })
    expect(within(loadings).getByRole('row', { name: /^E3/ })).toHaveTextContent('cross (F5)')
    expect(within(loadings).getByRole('row', { name: /^A1/ })).not.toHaveTextContent(/weak|cross/)
    // Column headings name the scale aligned with each factor.
    expect(within(loadings).getByRole('columnheader', { name: /F4\s*Agreeableness/ }))
  })

  it('offers the charts as tables', () => {
    setup()
    const toggles = screen.getAllByRole('button', { name: 'Show as table' })
    // Answers per question, histogram, reliability plot and scree plot.
    expect(toggles).toHaveLength(4)
    fireEvent.click(toggles[3])
    const scree = screen.getByRole('table', {
      name: 'Observed eigenvalues and random-data threshold',
    })
    expect(within(scree).getAllByRole('row')).toHaveLength(26)
    expect(within(scree).getAllByRole('row')[1]).toHaveTextContent(/1\s*5\.13\s*1\.22/)
  })

  it('shows the sample-size results as information', () => {
    setup()
    const section = document.getElementById('sample-size')!
    const cards = within(section).getAllByRole('listitem').slice(0, 3)
    expect(cards.map((c) => c.textContent)).toEqual([
      "Two groups (t-test)d = 0.11below small on Cohen's scale",
      "Correlationr = 0.05below small on Cohen's scale",
      "3 groups (one-way ANOVA)f = 0.06below small on Cohen's scale",
    ])
  })

  it('lists data checks and limitations', () => {
    setup()
    // Blank answers are one row listing the columns, as in the report.
    const checks = screen.getByRole('table', { name: /What was found while reading the answers/ })
    const row = within(checks).getByRole('row', { name: /Blank or NA answers in 24 columns/ })
    expect(row).toHaveTextContent(/A1 16 · A2 27 · A3 26/)
    expect(row).toHaveTextContent(/508$/)
    expect(screen.getByText(/Statistical checks cannot fix who was sampled/)).toBeInTheDocument()
  })

  it('goes back to change the scales', () => {
    const { onChangeScales } = setup()
    fireEvent.click(screen.getAllByRole('button', { name: 'Change scales' })[0])
    expect(onChangeScales).toHaveBeenCalled()
  })

  it('explains each method with the text the API sends', () => {
    setup()
    const section = document.getElementById('reliability')!
    const note = within(section).getByText('How this is computed').closest('details')!
    expect(note).toHaveTextContent(
      analyzeBfi.methods.find((m) => m.name === 'Reliability')!.description,
    )
    const methods = document.getElementById('methods')!
    expect(within(methods).getAllByRole('listitem')).toHaveLength(analyzeBfi.references.length)
    expect(methods).toHaveTextContent('verify before citing')
  })

  it('shades the loadings by size and keeps the value printed', () => {
    setup()
    const loadings = screen.getByRole('table', { name: 'Factor loadings' })
    const a2 = within(loadings).getByRole('row', { name: /^A2/ })
    const cells = within(a2).getAllByRole('cell')
    // A2 loads 0.66 on F4 (the fourth factor column): a dark shade; -0.02 on F1: none.
    expect(cells[3]).toHaveTextContent('0.66')
    expect(cells[3].style.backgroundColor).not.toBe('')
    expect(cells[0].style.backgroundColor).toBe('')
  })

  it('lists the sections in a side navigation with their status', () => {
    setup()
    const nav = screen.getByRole('navigation', { name: 'Sections' })
    expect(within(nav).getByRole('link', { name: 'Reliability: Review' })).toHaveAttribute(
      'href',
      '#reliability',
    )
    expect(within(nav).getByRole('link', { name: 'Methods and references' }))
  })

  it('copies the results text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Copy results text' }))
    expect(
      await screen.findByText(/Copied: the verdict and every result sentence/),
    ).toBeInTheDocument()
    const text = writeText.mock.calls[0][0] as string
    expect(text).toMatch(/^Data-quality verdict: Review before drawing conclusions./)
    expect(text).toContain(analyzeBfi.careless.sentence)
    expect(text).toContain('Robustness: not checked.')
  })
})
