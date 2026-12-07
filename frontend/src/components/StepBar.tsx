import { STEPS, type StepId, type StepState } from '../lib/steps'

interface StepBarProps {
  states: Record<StepId, StepState>
  onSelect: (step: StepId) => void
}

/** The guided flow's progress (design.md §4): all five steps on wide screens, and
 *  "Step 3 of 5: Scales" below 640 px. */
export function StepBar({ states, onSelect }: StepBarProps) {
  const currentIndex = STEPS.findIndex((s) => states[s.id] === 'current')
  const current = STEPS[currentIndex]

  return (
    <nav aria-label="Progress">
      {current && (
        <p className="text-table text-graphite sm:hidden">
          Step {currentIndex + 1} of {STEPS.length}:{' '}
          <span className="font-semibold text-ink">{current.label}</span>
        </p>
      )}
      <ol className="hidden flex-wrap items-center gap-x-1 gap-y-1 text-table sm:flex">
        {STEPS.map((step, index) => {
          const state = states[step.id]
          return (
            <li key={step.id} className="flex items-center gap-1">
              {index > 0 && <span aria-hidden="true" className="mx-1 h-px w-4 bg-rule" />}
              <StepLabel
                number={index + 1}
                label={step.label}
                state={state}
                onSelect={() => onSelect(step.id)}
              />
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function StepLabel({
  number,
  label,
  state,
  onSelect,
}: {
  number: number
  label: string
  state: StepState
  onSelect: () => void
}) {
  const text = `${number} ${label}`
  // The number sits in a circle; a space text node keeps the readable text "3 Scales".
  const circle = (style: string, mark: string | number = number) => (
    <span
      aria-hidden={mark !== number}
      className={`inline-flex size-6 items-center justify-center rounded-full text-small font-semibold ${style}`}
    >
      {mark}
    </span>
  )
  switch (state) {
    case 'current':
      return (
        <span
          aria-current="step"
          className="inline-flex items-center gap-2 py-1 font-semibold text-ink"
        >
          {circle('bg-signal text-paper')} {label}
        </span>
      )
    case 'done':
    case 'available':
      return (
        <button
          type="button"
          onClick={onSelect}
          aria-label={state === 'done' ? `${text} (completed)` : undefined}
          className="inline-flex min-h-10 items-center gap-2 rounded-sm px-1 text-signal hover:underline underline-offset-2 pointer-coarse:min-h-11"
        >
          {state === 'done'
            ? circle('bg-signal-soft text-signal', '✓')
            : circle('border border-signal text-signal')}{' '}
          {label}
        </button>
      )
    case 'skipped':
      return (
        <span className="inline-flex items-center gap-2 py-1 text-slate">
          {circle('border border-rule text-slate')} {label}{' '}
          <span className="text-small">(not needed)</span>
        </span>
      )
    case 'locked':
      return (
        <span className="inline-flex items-center gap-2 py-1 text-slate">
          {circle('border border-rule text-slate')} {label}
        </span>
      )
  }
}
