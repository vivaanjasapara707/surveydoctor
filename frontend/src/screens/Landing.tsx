import type { ReactNode } from 'react'
import type { SampleName } from '../api/client'
import { Card } from '../components/Card'
import {
  IconBalance,
  IconBook,
  IconCheckBadge,
  IconLayers,
  IconPulse,
  IconReport,
  IconShield,
  IconSliders,
  IconTarget,
  IconUpload,
  IconUsers,
} from '../components/Icons'

const VALIDATION_URL =
  'https://github.com/vivaanjasapara707/surveydoctor/blob/main/docs/validation.md'

const CHECKS: { name: string; what: string; how: string; icon: ReactNode }[] = [
  {
    name: 'Careless responding',
    what: 'Finds answers that look random, repeated or rushed, and says why each respondent was flagged.',
    how: 'Longstring · Mahalanobis D² · even-odd · psychometric synonyms · person-total',
    icon: <IconPulse />,
  },
  {
    name: 'Reliability',
    what: 'Shows whether the questions of each scale hang together.',
    how: "Cronbach's α with 95% CI · McDonald's ω · item-total r",
    icon: <IconTarget />,
  },
  {
    name: 'Factor structure',
    what: 'Tests whether the questions group into the scales you declared.',
    how: 'KMO · Bartlett · parallel analysis · EFA (minres, oblimin)',
    icon: <IconLayers />,
  },
  {
    name: 'Sample size',
    what: 'The smallest effect your sample can reliably detect, before anyone asks.',
    how: 'Sensitivity analysis for t-test, correlation and ANOVA',
    icon: <IconUsers />,
  },
  {
    name: 'Robustness',
    what: 'Reruns your main result without doubtful respondents to see whether it holds.',
    how: "Welch's t / Pearson r under three exclusion rules",
    icon: <IconBalance />,
  },
]

const STEPS: { title: string; text: string; icon: ReactNode }[] = [
  {
    title: 'Upload your CSV',
    text: 'Export from Google Forms, Microsoft Forms or Excel. Columns with names or emails are left out automatically.',
    icon: <IconUpload />,
  },
  {
    title: 'Define your scales',
    text: 'Confirm what each answer label means, group questions into scales and mark reverse-worded ones.',
    icon: <IconSliders />,
  },
  {
    title: 'Get a verdict with evidence',
    text: 'One clear verdict, the evidence behind it, and a report you can attach to your thesis.',
    icon: <IconReport />,
  },
]

const container = 'mx-auto w-full max-w-wide px-4 sm:px-6'

interface LandingProps {
  onSample: (name?: SampleName) => void
  onUpload: () => void
}

export function Landing({ onSample, onUpload }: LandingProps) {
  return (
    <div>
      <section
        aria-labelledby="hero-heading"
        className="on-dark relative overflow-hidden bg-night text-paper"
      >
        {/* Decorative dot grid (design.md §11). */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-60 [background-image:radial-gradient(var(--color-night-line)_1px,transparent_1px)] [background-size:22px_22px]"
        />
        <div
          className={`${container} relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr]`}
        >
          <div>
            <p className="inline-flex items-center gap-2 rounded-md border border-night-line bg-night-2 px-3 py-1 text-small font-semibold text-sky">
              <IconCheckBadge width={16} height={16} />
              Survey data quality, checked like a methodologist would
            </p>
            <h1
              id="hero-heading"
              tabIndex={-1}
              className="mt-5 text-verdict font-semibold tracking-tight sm:text-hero"
            >
              Know whether your survey data can be trusted, before you analyse it.
            </h1>
            <p className="mt-5 max-w-measure text-sub text-haze">
              SurveyDoctor checks rating-scale responses for careless answers, weak scales and
              results that only hold because of doubtful respondents, and tells you plainly where to
              look.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onSample('bfi')}
                className="inline-flex min-h-11 items-center rounded-sm bg-sky px-5 font-semibold text-night hover:underline underline-offset-2"
              >
                Try with sample data
              </button>
              <button
                type="button"
                onClick={onUpload}
                className="inline-flex min-h-11 items-center rounded-sm border border-haze px-5 font-semibold text-paper hover:bg-night-2"
              >
                Upload your survey
              </button>
            </div>
            <p className="mt-4 text-table text-haze">
              CSV of rating answers (1–5, “Strongly agree”, …) · up to 10 MB · nothing is stored
            </p>
            <p className="mt-3 text-table text-haze">
              Working with course or teacher feedback?{' '}
              <button
                type="button"
                onClick={() => onSample('course_feedback')}
                className="min-h-10 font-semibold text-sky underline underline-offset-2 hover:text-paper pointer-coarse:min-h-11"
              >
                Try 5,820 real course evaluations
              </button>
            </p>
          </div>
          <ProductPreview />
        </div>
      </section>

      <section aria-labelledby="how-heading" className={`${container} py-14 sm:py-20`}>
        <SectionTitle id="how-heading" eyebrow="How it works">
          From raw export to a defensible verdict in three steps
        </SectionTitle>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <Card className="h-full">
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-10 items-center justify-center rounded-md bg-signal-soft text-signal">
                    {step.icon}
                  </span>
                  <span className="text-small font-semibold text-signal">Step {i + 1}</span>
                </div>
                <h3 className="mt-4 text-sub font-semibold">{step.title}</h3>
                <p className="mt-2 text-graphite">{step.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="checks-heading" className="border-y border-rule bg-paper">
        <div className={`${container} py-14 sm:py-20`}>
          <SectionTitle id="checks-heading" eyebrow="What it checks">
            Five checks, one verdict
          </SectionTitle>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CHECKS.map((check) => (
              <li
                key={check.name}
                className="rounded-md border border-rule bg-paper p-5 transition-shadow hover:shadow-lift"
              >
                <span className="inline-flex size-10 items-center justify-center rounded-md bg-signal-soft text-signal">
                  {check.icon}
                </span>
                <h3 className="mt-4 font-semibold">{check.name}</h3>
                <p className="mt-1 text-graphite">{check.what}</p>
                <p className="mt-3 font-mono text-small text-slate">{check.how}</p>
              </li>
            ))}
            <li className="rounded-md border border-dashed border-field p-5">
              <span className="inline-flex size-10 items-center justify-center rounded-md bg-signal-soft text-signal">
                <IconReport />
              </span>
              <h3 className="mt-4 font-semibold">Everything you need to report it</h3>
              <p className="mt-1 text-graphite">
                A self-contained HTML report that prints to A4, every respondent's flags as CSV, and
                your scale setup as JSON.
              </p>
            </li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="trust-heading" className={`${container} py-14 sm:py-20`}>
        <SectionTitle id="trust-heading" eyebrow="Built to be defended">
          Numbers you can stand behind
        </SectionTitle>
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center gap-3">
              <span className="text-clear">
                <IconCheckBadge />
              </span>
              <h3 className="font-semibold">Compared against the reference tools</h3>
            </div>
            <ul className="mt-4 space-y-2 text-graphite">
              <li>Careless-response indices against R's careless package</li>
              <li>Reliability and factor analysis against R's psych package</li>
              <li>fsQCA against R's QCA package</li>
              <li>Sample-size sensitivity against G*Power</li>
            </ul>
            <a
              href={VALIDATION_URL}
              className="mt-4 inline-block text-signal underline underline-offset-2 hover:text-ink"
            >
              Read the validation notes
            </a>
          </Card>
          <Card>
            <div className="flex items-center gap-3">
              <span className="text-signal">
                <IconBook />
              </span>
              <h3 className="font-semibold">Plain words, honest limits</h3>
            </div>
            <ul className="mt-4 space-y-2 text-graphite">
              <li>Every result comes with what it does not prove, right next to it.</li>
              <li>Flags are reasons to look at a respondent, never proof of carelessness.</li>
              <li>Reverse-worded questions and answer labels are never guessed.</li>
              <li>Methods and references are listed with every result.</li>
            </ul>
          </Card>
        </div>
      </section>

      <section aria-labelledby="export-heading" className="border-t border-rule bg-paper">
        <div className={`${container} grid gap-10 py-14 sm:py-20 lg:grid-cols-[1fr_1fr]`}>
          <div>
            <SectionTitle id="export-heading" eyebrow="Before you start">
              Getting a CSV file from your form
            </SectionTitle>
            <div className="mt-8 grid gap-6 sm:grid-cols-2">
              <div>
                <h3 className="font-semibold">Google Forms</h3>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-graphite">
                  <li>Open the form and go to the Responses tab.</li>
                  <li>
                    Open the More menu (⋮) and choose{' '}
                    <strong className="text-ink">Download responses (.csv)</strong>.
                  </li>
                  <li>If the download is a .zip file, open it and upload the .csv inside.</li>
                </ol>
              </div>
              <div>
                <h3 className="font-semibold">Microsoft Forms</h3>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-graphite">
                  <li>
                    Open the form and select the{' '}
                    <strong className="text-ink">View responses</strong> tab.
                  </li>
                  <li>
                    Next to <strong className="text-ink">Open results in Excel</strong>, open the
                    arrow and choose <strong className="text-ink">Download a copy</strong>.
                  </li>
                  <li>
                    In Excel, save it as{' '}
                    <strong className="text-ink">CSV UTF-8 (Comma delimited)</strong> and upload
                    that file. Excel workbooks (.xlsx) are not accepted.
                  </li>
                </ol>
              </div>
            </div>
          </div>
          <div>
            <SectionTitle id="privacy-heading" eyebrow="Your data">
              Private by design
            </SectionTitle>
            <Card className="mt-8">
              <div className="flex gap-4">
                <span className="text-signal">
                  <IconShield />
                </span>
                <p className="text-graphite">
                  Your file is sent to the SurveyDoctor server only to run the checks. It is
                  processed in memory and discarded straight away; nothing is stored. Columns that
                  look like names or email addresses are left out of the preview and of every
                  result. What you see stays in this browser tab, and refreshing the page clears it.
                </p>
              </div>
            </Card>
          </div>
        </div>
      </section>
    </div>
  )
}

function SectionTitle({
  id,
  eyebrow,
  children,
}: {
  id: string
  eyebrow: string
  children: ReactNode
}) {
  return (
    <div>
      <p className="text-small font-semibold tracking-wide text-signal uppercase">{eyebrow}</p>
      <h2 id={id} className="mt-2 text-section font-semibold tracking-tight">
        {children}
      </h2>
    </div>
  )
}

/** A drawing of a results page made from interface shapes. It shows no numbers, so it cannot
 *  be mistaken for a real result. */
function ProductPreview() {
  const bars = [6, 10, 18, 30, 44, 60, 74, 82, 86, 80, 70, 56, 42, 30, 20, 12, 8, 5, 3, 2]
  return (
    <div
      role="img"
      aria-label="Preview of a results page: a verdict band with four checks, a score histogram and a scree plot."
      className="relative mx-auto w-full max-w-lg"
    >
      <div className="rounded-lg border border-night-line bg-paper p-4 text-ink shadow-lift sm:p-5">
        <div className="rounded-md border-l-4 border-review bg-review-tint px-4 py-3">
          <p className="font-semibold text-review">⚠ Review before drawing conclusions</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-small">
            {[
              ['⚠', 'Careless', 'border-review'],
              ['⚠', 'Reliability', 'border-review'],
              ['✓', 'Structure', 'border-clear'],
              ['✓', 'Robustness', 'border-clear'],
            ].map(([icon, label, border]) => (
              <span key={label} className={`rounded-sm border bg-paper px-2 py-0.5 ${border}`}>
                {icon} {label}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-md border border-rule p-3">
            <div className="h-2 w-24 rounded-sm bg-rule" />
            <div className="mt-3 flex h-20 items-end gap-[2px]">
              {bars.map((h, i) => (
                <div key={i} className="flex-1 bg-signal" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
          <div className="rounded-md border border-rule p-3">
            <div className="h-2 w-20 rounded-sm bg-rule" />
            <svg viewBox="0 0 100 60" className="mt-3 h-20 w-full" preserveAspectRatio="none">
              <polyline
                points="0,6 12,30 24,38 36,42 48,45 60,47 72,48 84,49 100,50"
                fill="none"
                stroke="currentColor"
                className="text-signal"
                strokeWidth="2.5"
              />
              <polyline
                points="0,40 100,44"
                fill="none"
                stroke="currentColor"
                className="text-copper"
                strokeWidth="2"
                strokeDasharray="5 3"
              />
            </svg>
          </div>
        </div>
        <div className="mt-3 space-y-1.5">
          {[0.9, 0.75, 0.82].map((w, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="h-2 w-16 rounded-sm bg-rule" />
              <div className="h-2 rounded-sm bg-signal-soft" style={{ width: `${w * 60}%` }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
