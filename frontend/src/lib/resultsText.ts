import type { AnalyzeResponse, RobustnessResponse } from '../api/client'

/** The API's templated sentences as plain text, ready to paste into a thesis draft. Nothing
 *  is reworded; the sentences are joined in the order of the results (design.md §11). */
export function resultsText(
  results: AnalyzeResponse,
  robustness: RobustnessResponse | null,
): string {
  const verdict = robustness?.verdict ?? results.verdict
  const lines = [
    `Data-quality verdict: ${verdict.headline}. ${verdict.sentence}`,
    results.summary_sentence,
    [
      'What respondents said:',
      results.insights.highlights_sentence,
      results.insights.same_answer_sentence,
      results.insights.shift_sentence,
    ]
      .filter(Boolean)
      .join(' '),
    `Careless responding: ${results.careless.sentence}`,
    `Reliability: ${results.reliability.map((r) => r.sentence).join(' ')}`,
    `Factor structure: ${results.structure.sentence}`,
    `Sample size: ${results.sensitivity.map((s) => s.sentence).join(' ')}`,
    robustness ? `Robustness: ${robustness.robustness.sentence}` : 'Robustness: not checked.',
    `Limitations: ${results.limitations.join(' ')}`,
  ]
  return lines.join('\n\n')
}
