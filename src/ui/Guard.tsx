import { Component, lazy, useState, type ComponentType, type ReactNode } from 'react'

/** Keeps a fault in one place. What broke is replaced by a few words and a way to try again, and the rest carries on. */
export class Guard extends Component<{ children: ReactNode; instead: (again: () => void) => ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() { return this.state.broken ? this.props.instead(() => this.setState({ broken: false })) : this.props.children }
}

/** A part of the app that is fetched when it is first needed. One that could not be fetched is asked for again the next time. */
export function part<P extends object = object>(get: () => Promise<ComponentType<P>>): ComponentType<P> {
  let View: ComponentType<P>
  const make = () => { View = lazy(() => get().then((m) => ({ default: m }), (e) => { make(); throw e })) }
  make()
  return function Part(props: P) { const [Now] = useState(() => View); return <Now {...props} /> }
}
