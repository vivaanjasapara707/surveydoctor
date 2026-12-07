import { Component, type ReactNode } from 'react'
import { Button } from './Button'
import { Notice } from './Notice'

interface Props {
  children: ReactNode
  /** Called by "Start again"; the app clears its state and returns to the landing page. */
  onReset: () => void
}

interface State {
  failed: boolean
}

/** Catches an unexpected error in a screen, so the visitor sees a plain message and a way
 *  out instead of a blank page. The error itself is not shown or sent anywhere: it could
 *  quote uploaded answers. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  // No componentDidCatch: nothing is logged or sent, because the message may contain answers.

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="max-w-measure space-y-4">
        <h1 tabIndex={-1} className="text-section font-semibold">
          Something went wrong on this page
        </h1>
        <Notice kind="problem" title="The page stopped working" role="alert">
          <p>
            SurveyDoctor hit an unexpected problem while showing this screen. Your file was not
            stored anywhere. Start again and, if it happens again, try the sample data to see
            whether the problem is with the file.
          </p>
        </Notice>
        <Button
          variant="primary"
          onClick={() => {
            this.setState({ failed: false })
            this.props.onReset()
          }}
        >
          Start again
        </Button>
      </div>
    )
  }
}
