import { useEffect, useState, type ReactNode } from 'react'
import type {
  Analysis,
  AnalyzeResponse,
  CheckStatus,
  RobustnessResponse,
  SensitivityResult,
  SurveySchema,
} from '../api/client'
import { Button } from '../components/Button'
import { ChartFrame } from '../components/ChartFrame'
import { CopyResults } from '../components/CopyResults'
import { DataChecks } from '../components/DataChecks'
import { Downloads } from '../components/Downloads'
import { FlagTable } from '../components/FlagTable'
import {
  IconBalance,
  IconBook,
  IconChart,
  IconLayers,
  IconPulse,
  IconReport,
  IconTarget,
  IconUsers,
} from '../components/Icons'
import { Insights } from '../components/Insights'
import { KeyFigures } from '../components/KeyFigures'
import { LoadingsTable } from '../components/LoadingsTable'
import { MethodNote } from '../components/MethodNote'
import { Notice } from '../components/Notice'
import { ReliabilityForest } from '../components/ReliabilityForest'
import { RobustnessForest } from '../components/RobustnessForest'
import { ScoreHistogram } from '../components/ScoreHistogram'
import { ScreePlot } from '../components/ScreePlot'
import { StatusTag } from '../components/StatusTag'
import { VerdictBand } from '../components/VerdictBand'
import { formatCount, formatNumber, pText } from '../lib/format'
import { STATUS, TABLE } from '../lib/status'

interface SectionInfo {
  id: string
  label: string
  /** The verdict check that gives this section its status, if any. */
  check?: string
  /** Method names (from the API) explained in this section. */
  methods?: string[]
  icon?: ReactNode
}

const SECTIONS: SectionInfo[] = [
  { id: 'insights', label: 'What respondents said', icon: <IconChart /> },
  {
    id: 'careless',
    label: 'Careless responding',
    check: 'careless',
    methods: ['Careless-response indices', 'Composite score'],
    icon: <IconPulse />,
  },
  {
    id: 'reliability',
    label: 'Reliability',
    check: 'reliability',
    methods: ['Reliability'],
    icon: <IconTarget />,
  },
  {
    id: 'structure',
    label: 'Factor structure',
    check: 'structure',
    methods: ['Factor structure'],
    icon: <IconLayers />,
  },
  { id: 'sample-size', label: 'Sample size', methods: ['Sample sensitivity'], icon: <IconUsers /> },
  {
    id: 'robustness',
    label: 'Robustness',
    check: 'robustness',
    methods: ['Robustness'],
    icon: <IconBalance />,
  },
  { id: 'data-checks', label: 'Data checks' },
  { id: 'limitations', label: 'Limitations' },
  { id: 'methods', label: 'Methods and references', icon: <IconBook /> },
  { id: 'downloads', label: 'Downloads', icon: <IconReport /> },
]

/** Verdict checks and the section on this screen that each tile jumps to. */
const CHECK_SECTIONS: Record<string, string> = {
  careless: 'careless',
  reliability: 'reliability',
  structure: 'structure',
  robustness: 'robustness',
}

interface ResultsProps {
  results: AnalyzeResponse
  /** The robustness check, once run; its verdict band replaces the one from /api/analyze. */
  robustness: { analysis: Analysis; response: RobustnessResponse } | null
  file: File
  schema: SurveySchema
  onChangeScales: () => void
  onCheckRobustness: () => void
}

/** Results as a dashboard (design.md §11): the verdict first, then the evidence in the order
 *  a careful reader checks it, with a section list that follows the reader. Every number and
 *  sentence comes from the API. */
export function Results({
  results,
  robustness,
  file,
  schema,
  onChangeScales,
  onCheckRobustness,
}: ResultsProps) {
  const { overview, careless, reliability, structure, sensitivity } = results
  const verdict = robustness?.response.verdict ?? results.verdict
  const check = (id?: string) => (id ? verdict.checks.find((c) => c.check === id) : undefined)
  const methodsFor = (section: SectionInfo) =>
    results.methods.filter((m) => section.methods?.includes(m.name))
  const info = (id: string) => SECTIONS.find((s) => s.id === id) as SectionInfo
  const active = useActiveSection(SECTIONS.map((s) => s.id))
  const ruleLabels = Object.fromEntries(careless.rules.map((r) => [r.name, r.label]))

  const section = (id: string, children: ReactNode) => {
    const s = info(id)
    return (
      <Section info={s} status={check(s.check)} methods={methodsFor(s)}>
        {children}
      </Section>
    )
  }

  return (
    <div className="space-y-6">
      <VerdictBand verdict={verdict} sections={CHECK_SECTIONS} />
      <KeyFigures
        figures={[
          {
            label: 'Respondents',
            value: formatCount(overview.n_respondents),
            note: `${overview.n_items} questions in ${overview.n_scales} scales`,
          },
          {
            label: 'Flagged by 1+ rule',
            value: formatCount(overview.n_flagged),
            note: `of ${formatCount(overview.n_respondents)} respondents`,
          },
          {
            label: 'Flagged by 2+ rules',
            value: formatCount(overview.n_flagged_two_rules),
            note: 'the strongest signals',
          },
          {
            label: 'Factors suggested',
            value: structure.parallel ? String(structure.parallel.n_suggested) : '—',
            note: structure.parallel ? 'by parallel analysis' : 'factor analysis not run',
          },
        ]}
      />
      <div className="flex flex-wrap items-start gap-3">
        <CopyResults results={results} robustness={robustness?.response ?? null} />
        <a
          href="#downloads"
          className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-field bg-paper px-4 font-semibold text-ink hover:bg-mist pointer-coarse:min-h-11"
        >
          <IconReport width={18} height={18} />
          Report and downloads
        </a>
        <Button variant="text" onClick={onChangeScales}>
          Change scales
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[13rem_1fr] lg:gap-8">
        <nav aria-label="Sections" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 rounded-md border border-rule bg-paper p-2 shadow-card lg:flex-col lg:gap-0.5">
            {SECTIONS.map((s) => {
              const status = check(s.check)?.status
              const here = active === s.id
              return (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    aria-current={here ? 'location' : undefined}
                    className={`flex min-h-9 items-center gap-2 rounded-sm px-2 text-table pointer-coarse:min-h-11 ${
                      here ? 'bg-signal-soft font-semibold text-signal' : 'text-ink hover:bg-canvas'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`size-2 shrink-0 rounded-full ${
                        status ? dotColor(status) : 'bg-rule'
                      }`}
                    />
                    {s.label}
                    {status && <span className="sr-only">: {STATUS[status].word}</span>}
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          {section('insights', <Insights insights={results.insights} />)}

          {section(
            'careless',
            <>
              <p>{careless.sentence}</p>
              <div className={TABLE.box}>
                <table className={TABLE.table}>
                  <caption className="px-3 py-2 text-left text-table text-graphite">
                    Rules used to flag respondents
                  </caption>
                  <thead className={TABLE.head}>
                    <tr>
                      <th scope="col" className={TABLE.th}>
                        Rule
                      </th>
                      <th scope="col" className={TABLE.th}>
                        Flags a respondent when
                      </th>
                      <th scope="col" className={TABLE.thNum}>
                        Flagged
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {careless.rules.map((rule) => (
                      <tr key={rule.name}>
                        <th scope="row" className={`${TABLE.td} font-normal`}>
                          {rule.label}
                        </th>
                        <td className={TABLE.td}>{rule.description}</td>
                        <td className={TABLE.tdNum}>
                          {rule.count !== null ? (
                            formatCount(rule.count)
                          ) : (
                            <span className="whitespace-normal text-slate">{rule.status}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ScoreHistogram
                histogram={careless.histogram}
                n={overview.n_respondents}
                note={careless.composite_note}
              />
              <FlagTable
                rows={careless.flagged}
                nFlagged={careless.n_flagged}
                ruleLabels={ruleLabels}
              />
              <p className="text-table text-graphite">
                The flags file under{' '}
                <a href="#downloads" className="text-signal underline underline-offset-2">
                  Downloads
                </a>{' '}
                lists every respondent with all indices and reasons.
              </p>
              <Notice kind="note" title="Flags are reasons to look, not proof">
                <p>{careless.heuristics_note}</p>
              </Notice>
            </>,
          )}

          {section(
            'reliability',
            <>
              <ChartFrame
                title="Alpha and omega per scale"
                description={reliability
                  .map(
                    (s) =>
                      `${s.scale}: alpha ${formatNumber(s.alpha)} (95% CI ${formatNumber(s.alpha_ci_low)} to ${formatNumber(s.alpha_ci_high)}), omega ${formatNumber(s.omega_total)}`,
                  )
                  .join('; ')}
                caption="N is the number of respondents who answered every question of the scale."
                chart={<ReliabilityForest scales={reliability} />}
                table={<ReliabilityTable results={results} />}
              />
              {reliability.flatMap((scale) =>
                scale.reverse_warnings.map((warning) => (
                  <Notice
                    key={`${scale.scale}-${warning.item}`}
                    kind="review"
                    title={`${scale.scale}: check ${warning.item}`}
                  >
                    <p>{warning.message}</p>
                  </Notice>
                )),
              )}
              <div className="space-y-2">
                {reliability.map((scale) => (
                  <details key={scale.scale} className="rounded-md border border-rule">
                    <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3 px-3 py-2">
                      <span className="font-semibold">{scale.scale}</span>
                      <span className="text-table text-graphite tabular-nums">
                        α {formatNumber(scale.alpha)} · ω {formatNumber(scale.omega_total)} · N{' '}
                        {formatCount(scale.n_used)}
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-rule px-3 py-3">
                      <p>{scale.sentence}</p>
                      <div className={TABLE.box}>
                        <table className={TABLE.table}>
                          <thead className={TABLE.head}>
                            <tr>
                              <th scope="col" className={TABLE.th}>
                                Question
                              </th>
                              <th scope="col" className={TABLE.thNum}>
                                Corrected item-total r
                              </th>
                              <th scope="col" className={TABLE.thNum}>
                                Alpha if deleted
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {scale.item_stats.map((item) => (
                              <tr key={item.item}>
                                <th scope="row" className={`${TABLE.td} font-mono font-normal`}>
                                  {item.item}
                                </th>
                                <td className={TABLE.tdNum}>
                                  {formatNumber(item.corrected_item_total)}
                                </td>
                                <td className={TABLE.tdNum}>
                                  {formatNumber(item.alpha_if_deleted)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {scale.n_excluded > 0 && (
                        <p className="text-table text-graphite">
                          {formatCount(scale.n_excluded)} respondents with a missing answer in this
                          scale were left out.
                        </p>
                      )}
                    </div>
                  </details>
                ))}
              </div>
            </>,
          )}

          {section(
            'structure',
            <>
              <p>{structure.sentence}</p>
              {structure.skipped_reason ? (
                <Notice kind="review" title="Factor analysis was not run">
                  <p>{structure.skipped_reason}</p>
                </Notice>
              ) : (
                <>
                  <dl className="grid grid-cols-2 gap-3 text-table sm:grid-cols-4">
                    <Figure label="KMO" value={formatNumber(structure.kmo?.overall)} />
                    <Figure
                      label="Bartlett's test"
                      value={
                        structure.bartlett
                          ? `χ²(${structure.bartlett.df}) = ${formatNumber(structure.bartlett.chi_square, 0)}, ${pText(structure.bartlett.p_value)}`
                          : '—'
                      }
                    />
                    <Figure
                      label="Factors used"
                      value={`${structure.n_factors ?? '—'} (${structure.n_factors_source})`}
                    />
                    <Figure label="Respondents used" value={formatCount(structure.n_used)} />
                  </dl>
                  {structure.parallel && <ScreePlot parallel={structure.parallel} />}
                  {structure.efa && (
                    <LoadingsTable efa={structure.efa} factorScales={factorScales(results)} />
                  )}
                  {structure.alignment.length > 0 && <Alignment results={results} />}
                  {structure.n_excluded > 0 && (
                    <p className="text-table text-graphite">
                      {formatCount(structure.n_excluded)} respondents with at least one missing
                      answer were left out of the factor analysis.
                    </p>
                  )}
                </>
              )}
            </>,
          )}

          {section(
            'sample-size',
            <>
              <p className="text-graphite">
                The smallest effect this sample can detect with 80% power. Shown for information; it
                is not a pass or fail.
              </p>
              <ul className="grid gap-3 sm:grid-cols-3">
                {sensitivity.map((s) => (
                  <li key={s.test} className="rounded-md border border-rule bg-canvas p-4">
                    <p className="text-table text-graphite">{sensitivityName(s)}</p>
                    <p className="mt-1 text-section font-semibold tracking-tight tabular-nums">
                      {s.effect_measure} = {formatNumber(s.min_effect)}
                    </p>
                    <p className="text-table text-graphite">{s.label} on Cohen's scale</p>
                  </li>
                ))}
              </ul>
              <ul className="list-disc space-y-1 pl-5">
                {sensitivity.map((s) => (
                  <li key={s.test}>{s.sentence}</li>
                ))}
              </ul>
              {sensitivity[0] && (
                <p className="text-table text-graphite">{sensitivity[0].caveat}</p>
              )}
            </>,
          )}

          {section(
            'robustness',
            robustness ? (
              <>
                <p>{robustness.response.robustness.sentence}</p>
                <RobustnessForest robustness={robustness.response.robustness} />
                <Button onClick={onCheckRobustness}>See the full variant table</Button>
              </>
            ) : (
              <>
                <p className="max-w-measure">
                  Not checked yet. Choose the main result you plan to report, and SurveyDoctor
                  checks whether it still holds without the flagged respondents.
                </p>
                <Button variant="primary" onClick={onCheckRobustness}>
                  Check robustness
                </Button>
              </>
            ),
          )}

          {section(
            'data-checks',
            <>
              <DataChecks issues={results.issues} />
              {results.warnings.length > 0 && (
                <details className="rounded-md border border-rule">
                  <summary className="cursor-pointer px-3 py-2 font-semibold">
                    Notes from the checks ({results.warnings.length})
                  </summary>
                  <ul className="list-disc space-y-1 border-t border-rule py-3 pr-3 pl-8">
                    {results.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </details>
              )}
            </>,
          )}

          {section(
            'limitations',
            <ul className="list-disc space-y-1 pl-5">
              {results.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>,
          )}

          {section(
            'methods',
            <>
              {results.methods.map((m) => (
                <p key={m.name}>
                  <span className="font-semibold">{m.name}.</span> {m.description}
                </p>
              ))}
              <h3 className="font-semibold">
                References <span className="text-table font-normal">(verify before citing)</span>
              </h3>
              <ol className="list-decimal space-y-1 pl-5 text-table">
                {results.references.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            </>,
          )}

          {section(
            'downloads',
            <Downloads file={file} schema={schema} analysis={robustness?.analysis ?? null} />,
          )}

          <div className="flex flex-wrap gap-3">
            <Button onClick={onChangeScales}>Change scales</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** The section currently at the top of the window, for the side navigation. */
function useActiveSection(ids: string[]): string {
  const [active, setActive] = useState(ids[0])
  const key = ids.join(' ')
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const visible = new Map<string, number>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.set(e.target.id, e.boundingClientRect.top)
          else visible.delete(e.target.id)
        }
        const first = [...visible.entries()].sort((a, b) => a[1] - b[1])[0]
        if (first) setActive(first[0])
      },
      // A band just below the sticky header.
      { rootMargin: '-96px 0px -55% 0px' },
    )
    for (const id of key.split(' ')) {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [key])
  return active
}

function dotColor(status: CheckStatus['status']): string {
  if (status === 'clear') return 'bg-clear'
  if (status === 'review') return 'bg-review'
  if (status === 'problem') return 'bg-problem'
  return 'bg-field'
}

function sensitivityName(s: SensitivityResult): string {
  if (s.test === 'two_groups') return 'Two groups (t-test)'
  if (s.test === 'correlation') return 'Correlation'
  if (s.test === 'anova') return `${s.details.k_groups ?? 'Several'} groups (one-way ANOVA)`
  return s.test
}

function Section({
  info,
  status,
  methods,
  children,
}: {
  info: SectionInfo
  status?: CheckStatus
  methods: AnalyzeResponse['methods']
  children: ReactNode
}) {
  return (
    <section
      id={info.id}
      aria-labelledby={`${info.id}-heading`}
      className="space-y-4 rounded-md border border-rule bg-paper p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-3">
        <div className="flex items-start gap-3">
          {info.icon && (
            <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-signal-soft text-signal">
              {info.icon}
            </span>
          )}
          <div>
            <h2 id={`${info.id}-heading`} className="text-sub font-semibold sm:text-section">
              {info.label}
            </h2>
            {status && (
              <p className="mt-0.5">
                <StatusTag status={status.status} />
                <span className="text-graphite"> · {status.reason}</span>
              </p>
            )}
          </div>
        </div>
      </div>
      {children}
      <MethodNote methods={methods} />
    </section>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-rule bg-canvas px-3 py-2">
      <dt className="text-graphite">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function ReliabilityTable({ results }: { results: AnalyzeResponse }) {
  return (
    <div className={TABLE.box}>
      <table className={TABLE.table}>
        <caption className="px-3 py-2 text-left text-table text-graphite">
          Reliability of each scale
        </caption>
        <thead className={TABLE.head}>
          <tr>
            <th scope="col" className={TABLE.th}>
              Scale
            </th>
            <th scope="col" className={TABLE.thNum}>
              Questions
            </th>
            <th scope="col" className={TABLE.thNum}>
              N
            </th>
            <th scope="col" className={TABLE.thNum}>
              Alpha
            </th>
            <th scope="col" className={TABLE.thNum}>
              95% CI
            </th>
            <th scope="col" className={TABLE.thNum}>
              Omega
            </th>
          </tr>
        </thead>
        <tbody>
          {results.reliability.map((scale) => (
            <tr key={scale.scale}>
              <th scope="row" className={`${TABLE.td} font-normal`}>
                {scale.scale}
              </th>
              <td className={TABLE.tdNum}>{scale.n_items}</td>
              <td className={TABLE.tdNum}>{formatCount(scale.n_used)}</td>
              <td className={TABLE.tdNum}>{formatNumber(scale.alpha)}</td>
              <td className={TABLE.tdNum}>
                {formatNumber(scale.alpha_ci_low)} to {formatNumber(scale.alpha_ci_high)}
              </td>
              <td className={TABLE.tdNum}>{formatNumber(scale.omega_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Factor -> names of the scales the API aligned with it (for the loadings headings). */
function factorScales(results: AnalyzeResponse): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  for (const a of results.structure.alignment) (map[a.factor] ??= []).push(a.scale)
  return map
}

function Alignment({ results }: { results: AnalyzeResponse }) {
  return (
    <div className={TABLE.box}>
      <table className={TABLE.table}>
        <caption className="px-3 py-2 text-left text-table text-graphite">
          Do the scales you declared match the factors?
        </caption>
        <thead className={TABLE.head}>
          <tr>
            <th scope="col" className={TABLE.th}>
              Scale
            </th>
            <th scope="col" className={TABLE.th}>
              Main factor
            </th>
            <th scope="col" className={TABLE.thNum}>
              Questions on it
            </th>
            <th scope="col" className={TABLE.th}>
              Shares the factor with
            </th>
          </tr>
        </thead>
        <tbody>
          {results.structure.alignment.map((a) => (
            <tr key={a.scale} className={a.shared_with.length > 0 ? 'bg-review-tint' : undefined}>
              <th scope="row" className={`${TABLE.td} font-normal`}>
                {a.scale}
              </th>
              <td className={TABLE.td}>{a.factor}</td>
              <td className={TABLE.tdNum}>
                {a.n_matching} of {a.items.length}
              </td>
              <td className={TABLE.td}>
                {a.shared_with.length > 0 ? (
                  <span className="font-semibold text-review">⚠ {a.shared_with.join(', ')}</span>
                ) : (
                  <span className="text-slate">no other scale</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
