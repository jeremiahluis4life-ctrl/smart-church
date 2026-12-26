import { Component, type ReactNode } from 'react'

/** Without this, one error anywhere takes everything off the page and leaves it black. It starts the window again from what was saved; `quiet` windows (projector, stage) never show a message. */
export class Safe extends Component<{ quiet: boolean; children: ReactNode }, { down: boolean; stuck: boolean }> {
  state = { down: false, stuck: false }
  times: number[] = []
  static getDerivedStateFromError() { return { down: true } }
  componentDidCatch(e: unknown) {
    const now = Date.now()
    this.times = [...this.times.filter(t => now - t < 10_000), now]
    try { localStorage.setItem('smat-error', JSON.stringify({ at: new Date(now).toISOString(), what: String((e as Error)?.stack ?? e).slice(0, 1500) })) } catch { /* storage is full */ } // to find the cause afterwards
    if (this.times.length > 3 && !this.props.quiet) this.setState({ stuck: true })
    else setTimeout(() => this.setState({ down: false }), this.times.length > 3 ? 2000 : 0)
  }
  render() {
    if (!this.state.down) return this.props.children
    return this.state.stuck && <div className="safe" role="alert"><p>Something went wrong. Your lineup is saved.</p><button className="btn btn--primary" onClick={() => location.reload()}>Open it again</button></div>
  }
}
