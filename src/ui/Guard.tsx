import { Component, type ReactNode } from 'react'

/** Keeps a fault in one place. What broke is replaced by a few words and a way to try again, and the rest carries on. */
export class Guard extends Component<{ children: ReactNode; instead: (again: () => void) => ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() { return this.state.broken ? this.props.instead(() => this.setState({ broken: false })) : this.props.children }
}
