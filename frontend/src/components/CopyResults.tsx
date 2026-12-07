import { useState } from 'react'
import type { AnalyzeResponse, RobustnessResponse } from '../api/client'
import { resultsText } from '../lib/resultsText'
import { Button } from './Button'
import { IconCopy } from './Icons'

type State = 'idle' | 'copied' | 'manual'

export function CopyResults({
  results,
  robustness,
}: {
  results: AnalyzeResponse
  robustness: RobustnessResponse | null
}) {
  const [state, setState] = useState<State>('idle')
  const text = resultsText(results, robustness)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      // No clipboard access (e.g. blocked by the browser): show the text to copy by hand.
      setState('manual')
    }
  }

  return (
    <div className="space-y-2">
      <Button onClick={() => void copy()}>
        <IconCopy width={18} height={18} />
        Copy results text
      </Button>
      <p role="status" className="text-table text-graphite">
        {state === 'copied' && 'Copied: the verdict and every result sentence, ready to paste.'}
      </p>
      {state === 'manual' && (
        <label className="block text-table">
          <span className="text-graphite">
            Your browser blocked copying. Select the text below and copy it.
          </span>
          <textarea
            readOnly
            value={text}
            rows={8}
            className="mt-1 w-full rounded-sm border border-field p-2 font-mono text-small"
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      )}
    </div>
  )
}
