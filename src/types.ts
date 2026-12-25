export interface StateNode {
  id: string
  name: string
  x: number
  y: number
  initial: boolean
  accepting: boolean
}

export interface TransitionEdge {
  id: string
  from: string
  to: string
  symbols: string[]
}

export interface Graph {
  states: StateNode[]
  transitions: TransitionEdge[]
}

export type Selection =
  | { kind: 'state'; id: string }
  | { kind: 'transition'; id: string }
  | null

export type Tool = 'select' | 'transition' | 'state' | 'pan'

export interface Camera {
  x: number
  y: number
  zoom: number
}

export interface TraceStep {
  /** Index of the input symbol this step consumed. */
  index: number
  token: string
  from: string[]
  to: string[]
  transitions: string[]
  status: 'ok' | 'stuck'
}

export interface SimState {
  /** How many input symbols have been consumed. */
  index: number
  current: string[]
  used: string[]
  done: boolean
  accepted: boolean
  stuck: boolean
  trace: TraceStep[]
}

export interface Example {
  id: string
  name: string
  sampleInput: string
  create: () => Graph
}
