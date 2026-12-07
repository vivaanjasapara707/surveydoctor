import type { ReactNode } from 'react'

interface PageHeaderProps {
  /** Small label above the title, e.g. "Step 3 of 5". */
  eyebrow?: string
  title: string
  children?: ReactNode
}

/** The heading block at the top of each step: eyebrow, title (the screen's one h1, which
 *  receives focus when the screen opens) and a short description. */
export function PageHeader({ eyebrow, title, children }: PageHeaderProps) {
  return (
    <div className="max-w-measure">
      {eyebrow && (
        <p className="text-small font-semibold tracking-wide text-signal uppercase">{eyebrow}</p>
      )}
      <h1 tabIndex={-1} className="mt-1 text-section font-semibold tracking-tight">
        {title}
      </h1>
      {children && <div className="mt-2 text-graphite">{children}</div>}
    </div>
  )
}
