import type { ReactNode } from 'react'

interface CardProps {
  children: ReactNode
  className?: string
  /** Element to render; a section when the card has its own heading. */
  as?: 'div' | 'section'
  id?: string
  labelledBy?: string
}

/** A Paper card on the Canvas background: 1 px Rule border, 8 px radius, soft shadow
 *  (design.md §11). */
export function Card({ children, className = '', as: Tag = 'div', id, labelledBy }: CardProps) {
  return (
    <Tag
      id={id}
      aria-labelledby={labelledBy}
      className={`rounded-md border border-rule bg-paper p-4 shadow-card sm:p-6 ${className}`}
    >
      {children}
    </Tag>
  )
}
