import type {
  Example,
  Graph,
  SimState,
  StateNode,
  TraceStep,
  TransitionEdge,
} from '../types'

export const EPSILON = 'ε'
export const STATE_RADIUS = 36

export interface Point {
  x: number
  y: number
}

/* -------------------------------------------------------------------------- */
/*  Graph helpers                                                              */
/* -------------------------------------------------------------------------- */

let idCounter = 0

export function makeId(prefix: 'state' | 'transition'): string {
  idCounter += 1
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function nextStateName(states: StateNode[]): string {
  const names = new Set(states.map((state) => state.name))
  let index = 0
  while (names.has(`q${index}`)) index += 1
  return `q${index}`
}

export function makeUniqueStateName(
  raw: string,
  states: StateNode[],
  exceptId?: string,
): string {
  const others = new Set(
    states.filter((state) => state.id !== exceptId).map((state) => state.name),
  )
  const trimmed = raw.trim().replace(/\s+/g, ' ')
  let base = trimmed || nextStateName(states.filter((state) => state.id !== exceptId))
  if (base.length > 18) base = base.slice(0, 18).trim() || 'state'
  if (!others.has(base)) return base

  let suffix = 2
  while (others.has(`${base}-${suffix}`)) suffix += 1
  return `${base}-${suffix}`
}

/* -------------------------------------------------------------------------- */
/*  Symbols & input tokens                                                     */
/* -------------------------------------------------------------------------- */

export function normalizeSymbol(raw: string): string {
  const lower = raw.toLowerCase()
  if (raw === EPSILON || lower === 'eps' || lower === 'epsilon') return EPSILON
  return raw
}

/** Parse the label of a transition, e.g. "0, 1, ε". */
export function parseSymbols(text: string): string[] {
  const seen = new Set<string>()
  const symbols: string[] = []
  for (const part of text.split(/[\s,;]+/)) {
    if (!part) continue
    const symbol = normalizeSymbol(part)
    if (!seen.has(symbol)) {
      seen.add(symbol)
      symbols.push(symbol)
    }
  }
  return symbols
}

export function formatSymbols(symbols: string[]): string {
  return symbols.join(', ')
}

export function symbolsEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((symbol, index) => symbol === b[index])
}

/**
 * Turn an input string into symbols. With no separators the string is read
 * character by character ("101" -> 1, 0, 1). Spaces, commas or semicolons
 * split it into multi-letter symbols ("go, stop" -> go, stop).
 */
export function tokenizeInput(text: string): string[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  if (/[\s,;]/.test(trimmed)) {
    return trimmed
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(normalizeSymbol)
  }
  return Array.from(trimmed).map(normalizeSymbol)
}

/* -------------------------------------------------------------------------- */
/*  Simulation                                                                 */
/* -------------------------------------------------------------------------- */

export function simulationError(graph: Graph): string | null {
  if (graph.states.length === 0) {
    return 'Add a state to start building your machine.'
  }
  const initialCount = graph.states.filter((state) => state.initial).length
  if (initialCount === 0) {
    return 'Select a state and mark it as the initial state.'
  }
  if (initialCount > 1) {
    return 'Only one state can be marked as the initial state.'
  }
  return null
}

export function epsilonClosure(
  start: Iterable<string>,
  transitions: TransitionEdge[],
): string[] {
  const seen = new Set<string>(start)
  const queue = [...seen]
  while (queue.length > 0) {
    const current = queue.shift() as string
    for (const transition of transitions) {
      if (
        transition.from === current &&
        transition.symbols.includes(EPSILON) &&
        !seen.has(transition.to)
      ) {
        seen.add(transition.to)
        queue.push(transition.to)
      }
    }
  }
  return [...seen]
}

function existingIds(graph: Graph, ids: Iterable<string>): string[] {
  const existing = new Set(graph.states.map((state) => state.id))
  return [...ids].filter((id) => existing.has(id))
}

function isAccepting(graph: Graph, id: string): boolean {
  return graph.states.some((state) => state.id === id && state.accepting)
}

export function initialSimulation(graph: Graph, tokens: string[]): SimState {
  const initials = graph.states
    .filter((state) => state.initial)
    .map((state) => state.id)
  const current = existingIds(graph, epsilonClosure(initials, graph.transitions))
  const done = tokens.length === 0
  return {
    index: 0,
    current,
    used: [],
    done,
    accepted: done && current.some((id) => isAccepting(graph, id)),
    stuck: false,
    trace: [],
  }
}

export function stepSimulation(
  graph: Graph,
  tokens: string[],
  sim: SimState,
): SimState {
  if (sim.done) return sim
  const token = tokens[sim.index]
  if (token === undefined) {
    return {
      ...sim,
      done: true,
      accepted: sim.current.some((id) => isAccepting(graph, id)),
    }
  }

  const current = new Set(sim.current)
  const used = graph.transitions.filter(
    (transition) =>
      current.has(transition.from) && transition.symbols.includes(token),
  )

  if (used.length === 0) {
    const step: TraceStep = {
      index: sim.index,
      token,
      from: sim.current,
      to: [],
      transitions: [],
      status: 'stuck',
    }
    return {
      ...sim,
      used: [],
      done: true,
      accepted: false,
      stuck: true,
      trace: [...sim.trace, step],
    }
  }

  const next = existingIds(
    graph,
    epsilonClosure(
      used.map((transition) => transition.to),
      graph.transitions,
    ),
  )
  const nextIndex = sim.index + 1
  const done = nextIndex >= tokens.length
  const accepted = done && next.some((id) => isAccepting(graph, id))
  const step: TraceStep = {
    index: sim.index,
    token,
    from: sim.current,
    to: next,
    transitions: used.map((transition) => transition.id),
    status: 'ok',
  }

  return {
    index: nextIndex,
    current: next,
    used: used.map((transition) => transition.id),
    done,
    accepted,
    stuck: false,
    trace: [...sim.trace, step],
  }
}

/* -------------------------------------------------------------------------- */
/*  Edge geometry                                                              */
/* -------------------------------------------------------------------------- */

function cubicPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const mt = 1 - t
  const a = mt * mt * mt
  const b = 3 * mt * mt * t
  const c = 3 * mt * t * t
  const d = t * t * t
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  }
}

export interface EdgeGeometry {
  d: string
  label: Point
}

/**
 * Compute a curved path between two state centres. When both directions of a
 * pair exist they bow to opposite sides so they never sit on top of each other.
 */
export function getEdgeGeometry(
  from: StateNode,
  to: StateNode,
  reverseExists: boolean,
): EdgeGeometry {
  const radius = STATE_RADIUS

  if (from.id === to.id) {
    const startAngle = (-145 * Math.PI) / 180
    const endAngle = (-35 * Math.PI) / 180
    const start: Point = {
      x: from.x + radius * Math.cos(startAngle),
      y: from.y + radius * Math.sin(startAngle),
    }
    const end: Point = {
      x: from.x + radius * Math.cos(endAngle),
      y: from.y + radius * Math.sin(endAngle),
    }
    const control1: Point = { x: from.x - radius * 1.55, y: from.y - radius - 66 }
    const control2: Point = { x: from.x + radius * 1.55, y: from.y - radius - 66 }
    const mid = cubicPoint(start, control1, control2, end, 0.5)
    return {
      d: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
      label: { x: mid.x, y: mid.y - 2 },
    }
  }

  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy) || 1
  const ux = dx / distance
  const uy = dy / distance
  const nx = -uy
  const ny = ux

  const offset = reverseExists ? 30 : 15
  const start: Point = { x: from.x + ux * (radius + 3), y: from.y + uy * (radius + 3) }
  const end: Point = { x: to.x - ux * (radius + 6), y: to.y - uy * (radius + 6) }
  const reach = Math.min(110, distance * 0.3)
  const control1: Point = {
    x: start.x + ux * reach + nx * offset,
    y: start.y + uy * reach + ny * offset,
  }
  const control2: Point = {
    x: end.x - ux * reach + nx * offset,
    y: end.y - uy * reach + ny * offset,
  }
  const mid = cubicPoint(start, control1, control2, end, 0.5)

  return {
    d: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
    label: { x: mid.x, y: mid.y },
  }
}

/** A simple curve used while the user is still dragging a new transition. */
export function getDraftPath(from: StateNode, pointer: Point): string {
  const dx = pointer.x - from.x
  const dy = pointer.y - from.y
  const distance = Math.hypot(dx, dy)
  if (distance < STATE_RADIUS + 8) return ''
  const ux = dx / distance
  const uy = dy / distance
  const start: Point = {
    x: from.x + ux * (STATE_RADIUS + 3),
    y: from.y + uy * (STATE_RADIUS + 3),
  }
  const end: Point = { x: pointer.x, y: pointer.y }
  const nx = -uy
  const ny = ux
  const reach = Math.min(90, distance * 0.3)
  const offset = 14
  const c1 = { x: start.x + ux * reach + nx * offset, y: start.y + uy * reach + ny * offset }
  const c2 = { x: end.x - ux * reach + nx * offset, y: end.y - uy * reach + ny * offset }
  return `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`
}

/* -------------------------------------------------------------------------- */
/*  Built-in examples                                                          */
/* -------------------------------------------------------------------------- */

function endsWith01(): Graph {
  return {
    states: [
      { id: 'q0', name: 'q0', x: -250, y: 30, initial: true, accepting: false },
      { id: 'q1', name: 'q1', x: 0, y: -125, initial: false, accepting: false },
      { id: 'q2', name: 'q2', x: 250, y: 30, initial: false, accepting: true },
    ],
    transitions: [
      { id: 't1', from: 'q0', to: 'q1', symbols: ['0'] },
      { id: 't2', from: 'q0', to: 'q0', symbols: ['1'] },
      { id: 't3', from: 'q1', to: 'q1', symbols: ['0'] },
      { id: 't4', from: 'q1', to: 'q2', symbols: ['1'] },
      { id: 't5', from: 'q2', to: 'q1', symbols: ['0'] },
      { id: 't6', from: 'q2', to: 'q0', symbols: ['1'] },
    ],
  }
}

function evenOnes(): Graph {
  return {
    states: [
      { id: 'q0', name: 'q0', x: -165, y: 10, initial: true, accepting: true },
      { id: 'q1', name: 'q1', x: 165, y: 10, initial: false, accepting: false },
    ],
    transitions: [
      { id: 't1', from: 'q0', to: 'q0', symbols: ['0'] },
      { id: 't2', from: 'q0', to: 'q1', symbols: ['1'] },
      { id: 't3', from: 'q1', to: 'q0', symbols: ['1'] },
      { id: 't4', from: 'q1', to: 'q1', symbols: ['0'] },
    ],
  }
}

function divisibleBy3(): Graph {
  return {
    states: [
      { id: 'q0', name: 'q0', x: -185, y: 15, initial: true, accepting: true },
      { id: 'q1', name: 'q1', x: 85, y: -125, initial: false, accepting: false },
      { id: 'q2', name: 'q2', x: 85, y: 145, initial: false, accepting: false },
    ],
    transitions: [
      { id: 't1', from: 'q0', to: 'q0', symbols: ['0'] },
      { id: 't2', from: 'q0', to: 'q1', symbols: ['1'] },
      { id: 't3', from: 'q1', to: 'q2', symbols: ['0'] },
      { id: 't4', from: 'q1', to: 'q0', symbols: ['1'] },
      { id: 't5', from: 'q2', to: 'q1', symbols: ['0'] },
      { id: 't6', from: 'q2', to: 'q2', symbols: ['1'] },
    ],
  }
}

export const EXAMPLES: Example[] = [
  {
    id: 'ends-with-01',
    name: 'Strings ending in 01',
    sampleInput: '1101',
    create: endsWith01,
  },
  {
    id: 'even-ones',
    name: 'Even number of 1s',
    sampleInput: '1010',
    create: evenOnes,
  },
  {
    id: 'divisible-by-3',
    name: 'Divisible by 3 (binary)',
    sampleInput: '110',
    create: divisibleBy3,
  },
]

export const DEFAULT_EXAMPLE_ID = 'ends-with-01'
export const DEFAULT_INPUT = '1101'

export function createExample(id: string): Example | undefined {
  return EXAMPLES.find((example) => example.id === id)
}
