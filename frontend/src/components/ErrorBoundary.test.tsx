import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function Broken(): never {
  throw new Error('respondent alex@example.com answered x')
}

describe('ErrorBoundary', () => {
  it('shows a plain message without the error text, and starts again', () => {
    // React reports the caught error on the console; keep the test output clean.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const onReset = vi.fn()
    render(
      <ErrorBoundary onReset={onReset}>
        <Broken />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('The page stopped working')
    expect(document.body).not.toHaveTextContent('alex@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    expect(onReset).toHaveBeenCalled()
    quiet.mockRestore()
  })
})
