import type { AnalyzeResponse } from '../api/client'
import { IconBook } from './Icons'

type Method = AnalyzeResponse['methods'][number]

/** "How this is computed": the method descriptions the API sends, which are the same text
 *  as the report's "Methods and references" section (design.md §11). */
export function MethodNote({ methods }: { methods: Method[] }) {
  if (methods.length === 0) return null
  return (
    <details className="group rounded-md border border-rule bg-canvas">
      <summary className="flex min-h-10 cursor-pointer items-center gap-2 px-3 py-2 text-table font-semibold text-signal">
        <IconBook width={18} height={18} />
        How this is computed
      </summary>
      <div className="space-y-2 border-t border-rule px-3 py-3 text-table">
        {methods.map((m) => (
          <p key={m.name}>
            <span className="font-semibold">{m.name}.</span> {m.description}
          </p>
        ))}
        <p className="text-graphite">
          References are listed under{' '}
          <a href="#methods" className="text-signal underline underline-offset-2">
            Methods and references
          </a>
          .
        </p>
      </div>
    </details>
  )
}
