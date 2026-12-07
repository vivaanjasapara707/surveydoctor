import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import type { Verdict } from '../api/client'
import { STATUS } from '../lib/status'
import { IconBalance, IconLayers, IconPulse, IconTarget } from './Icons'

interface VerdictBandProps {
  verdict: Verdict
  /** Section id for each check that has a section on this screen. */
  sections: Partial<Record<string, string>>
}

const ICONS: Record<string, ReactNode> = {
  careless: <IconPulse width={20} height={20} />,
  reliability: <IconTarget width={20} height={20} />,
  structure: <IconLayers width={20} height={20} />,
  robustness: <IconBalance width={20} height={20} />,
}

/** The memorable element (design.md §5, §11): the overall status as a large word with its
 *  icon, one sentence naming what needs attention, and a tile per check with its reason.
 *  All of it comes from the API; the website does not work out any status itself. */
export function VerdictBand({ verdict, sections }: VerdictBandProps) {
  const reduceMotion = useReducedMotion()
  const style = STATUS[verdict.status]
  return (
    // The one animation on the site: a 150 ms fade-in, off when reduced motion is requested.
    <motion.section
      initial={{ opacity: reduceMotion ? 1 : 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.15 }}
      aria-labelledby="verdict-heading"
      className="overflow-hidden rounded-md border border-rule bg-paper shadow-card"
    >
      <div className={`border-l-[6px] px-4 py-5 sm:px-6 sm:py-6 ${style.border} ${style.tint}`}>
        <p className="text-small font-semibold tracking-wide text-graphite uppercase">
          Data-quality verdict
        </p>
        <h1
          id="verdict-heading"
          tabIndex={-1}
          className={`mt-1 text-section font-semibold tracking-tight sm:text-verdict ${style.text}`}
        >
          {style.icon && (
            <span aria-hidden="true" className="mr-2">
              {style.icon}
            </span>
          )}
          {verdict.headline}
        </h1>
        <p className="mt-2 max-w-measure text-ink">{verdict.sentence}</p>
      </div>
      <ul className="grid gap-px bg-rule sm:grid-cols-2 lg:grid-cols-4" aria-label="Checks">
        {verdict.checks.map((check) => {
          const chip = STATUS[check.status]
          const target = sections[check.check]
          const content = (
            <>
              <span className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-semibold text-ink">
                  <span className="text-graphite">{ICONS[check.check]}</span>
                  {check.label}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-table font-semibold ${chip.text}`}
                >
                  {chip.icon && <span aria-hidden="true">{chip.icon}</span>}
                  {chip.word}
                </span>
              </span>
              <span className="mt-2 block text-table text-graphite">{check.reason}</span>
            </>
          )
          const className = `block h-full border-t-[3px] bg-paper px-4 py-3 ${chip.border}`
          return (
            <li key={check.check}>
              {target ? (
                <a href={`#${target}`} className={`${className} hover:bg-canvas`}>
                  {content}
                </a>
              ) : (
                <span className={className}>{content}</span>
              )}
            </li>
          )
        })}
      </ul>
    </motion.section>
  )
}
