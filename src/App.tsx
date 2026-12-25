import { useCallback, useEffect, useRef, useState } from 'react'
import { Canvas } from './components/Canvas'
import { Header } from './components/Header'
import { Inspector } from './components/Inspector'
import { Simulator } from './components/Simulator'
import { useSimulation } from './hooks/useSimulation'
import {
  DEFAULT_EXAMPLE_ID,
  DEFAULT_INPUT,
  EXAMPLES,
  createExample,
  makeId,
  makeUniqueStateName,
  nextStateName,
  symbolsEqual,
} from './lib/automata'
import type { Graph, Selection, StateNode, Tool, TransitionEdge } from './types'

const STORAGE_KEY = 'fsm-studio.v1'

interface StoredState {
  graph: Graph
  input: string
  sampleInput: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStoredGraph(value: unknown): value is Graph {
  if (!isRecord(value)) return false
  if (!Array.isArray(value.states) || !Array.isArray(value.transitions)) {
    return false
  }
  const statesOk = value.states.every(
    (state) =>
      isRecord(state) &&
      typeof state.id === 'string' &&
      typeof state.name === 'string' &&
      typeof state.x === 'number' &&
      Number.isFinite(state.x) &&
      typeof state.y === 'number' &&
      Number.isFinite(state.y) &&
      typeof state.initial === 'boolean' &&
      typeof state.accepting === 'boolean',
  )
  const transitionsOk = value.transitions.every(
    (transition) =>
      isRecord(transition) &&
      typeof transition.id === 'string' &&
      typeof transition.from === 'string' &&
      typeof transition.to === 'string' &&
      Array.isArray(transition.symbols) &&
      transition.symbols.every((symbol) => typeof symbol === 'string'),
  )
  return statesOk && transitionsOk
}

function fallbackState(): StoredState {
  const example =
    createExample(DEFAULT_EXAMPLE_ID) ?? EXAMPLES[0]
  return {
    graph: example.create(),
    input: DEFAULT_INPUT,
    sampleInput: DEFAULT_INPUT,
  }
}

function normalizeGraph(graph: Graph): Graph {
  const states: StateNode[] = graph.states.map((state) => ({
    id: state.id,
    name: state.name,
    x: state.x,
    y: state.y,
    initial: state.initial,
    accepting: state.accepting,
  }))
  const stateIds = new Set(states.map((state) => state.id))
  const transitions: TransitionEdge[] = graph.transitions
    .filter(
      (transition) =>
        stateIds.has(transition.from) &&
        stateIds.has(transition.to) &&
        transition.from !== undefined &&
        transition.to !== undefined,
    )
    .map((transition) => ({
      id: transition.id,
      from: transition.from,
      to: transition.to,
      symbols: transition.symbols.filter(Boolean),
    }))

  // A machine can only have one initial state — keep the first one if stored
  // data was edited by hand.
  let foundInitial = false
  for (const state of states) {
    if (state.initial && !foundInitial) {
      foundInitial = true
    } else if (state.initial) {
      state.initial = false
    }
  }

  return { states, transitions }
}

function readStoredState(): StoredState {
  const fallback = fallbackState()
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || !isStoredGraph(parsed.graph)) return fallback
    return {
      graph: normalizeGraph(parsed.graph),
      input: typeof parsed.input === 'string' ? parsed.input : fallback.input,
      sampleInput:
        typeof parsed.sampleInput === 'string'
          ? parsed.sampleInput
          : fallback.sampleInput,
    }
  } catch {
    return fallback
  }
}

export default function App() {
  const [boot] = useState<StoredState>(readStoredState)
  const [graph, setGraph] = useState<Graph>(boot.graph)
  const [past, setPast] = useState<Graph[]>([])
  const [future, setFuture] = useState<Graph[]>([])
  const [selection, setSelection] = useState<Selection>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [input, setInput] = useState(boot.input)
  const [sampleInput, setSampleInput] = useState(boot.sampleInput)
  const [fitRequest, setFitRequest] = useState(0)
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const {
    tokens,
    sim,
    isRunning,
    validationError,
    step,
    reset,
    toggleRun,
  } = useSimulation(graph, input)

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2800)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  /* --------------------------- History helpers --------------------------- */

  const commit = (updater: Graph | ((current: Graph) => Graph)) => {
    const next = typeof updater === 'function' ? updater(graph) : updater
    if (next === graph) return
    setPast((previous) => [...previous.slice(-49), graph])
    setFuture([])
    setGraph(next)
  }

  const undo = () => {
    if (past.length === 0) return
    const previous = past[past.length - 1]
    setPast(past.slice(0, -1))
    setFuture([graph, ...future].slice(0, 50))
    setGraph(previous)
    setTool('select')
  }

  const redo = () => {
    if (future.length === 0) return
    const next = future[0]
    setFuture(future.slice(1))
    setPast([...past.slice(-49), graph])
    setGraph(next)
    setTool('select')
  }

  /* --------------------------- Machine editing --------------------------- */

  const addStateAt = (x: number, y: number) => {
    const isFirst = graph.states.length === 0
    const newState: StateNode = {
      id: makeId('state'),
      name: nextStateName(graph.states),
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      initial: isFirst,
      accepting: false,
    }
    commit({ ...graph, states: [...graph.states, newState] })
    setSelection({ kind: 'state', id: newState.id })
    setTool('select')
  }

  const connectStates = (fromId: string, toId: string) => {
    const existing = graph.transitions.find(
      (transition) =>
        transition.from === fromId && transition.to === toId,
    )
    if (existing) {
      setSelection({ kind: 'transition', id: existing.id })
      setTool('select')
      notify(
        'That transition already exists — edit its symbols in the Inspector.',
      )
      return
    }
    const transition: TransitionEdge = {
      id: makeId('transition'),
      from: fromId,
      to: toId,
      symbols: ['0'],
    }
    commit({ ...graph, transitions: [...graph.transitions, transition] })
    setSelection({ kind: 'transition', id: transition.id })
    setTool('select')
  }

  const moveStateLive = useCallback((id: string, x: number, y: number) => {
    setGraph((current) => ({
      ...current,
      states: current.states.map((state) =>
        state.id === id ? { ...state, x, y } : state,
      ),
    }))
  }, [])

  const commitStateMove = useCallback((snapshot: Graph) => {
    setPast((previous) => [...previous.slice(-49), snapshot])
    setFuture([])
  }, [])

  const renameState = (id: string, rawName: string): string => {
    const existing = graph.states.find((state) => state.id === id)
    if (!existing) return rawName
    const unique = makeUniqueStateName(rawName, graph.states, id)
    if (unique !== existing.name) {
      commit({
        ...graph,
        states: graph.states.map((state) =>
          state.id === id ? { ...state, name: unique } : state,
        ),
      })
    }
    return unique
  }

  const toggleInitial = (id: string) => {
    commit({
      ...graph,
      states: graph.states.map((state) => ({
        ...state,
        initial: state.id === id ? !state.initial : false,
      })),
    })
  }

  const toggleAccepting = (id: string) => {
    commit({
      ...graph,
      states: graph.states.map((state) =>
        state.id === id ? { ...state, accepting: !state.accepting } : state,
      ),
    })
  }

  const setTransitionSymbols = (id: string, symbols: string[]) => {
    const existing = graph.transitions.find(
      (transition) => transition.id === id,
    )
    if (!existing || symbolsEqual(existing.symbols, symbols)) return
    commit({
      ...graph,
      transitions: graph.transitions.map((transition) =>
        transition.id === id ? { ...transition, symbols } : transition,
      ),
    })
  }

  const deleteSelection = () => {
    if (!selection) return
    if (selection.kind === 'state') {
      commit({
        states: graph.states.filter((state) => state.id !== selection.id),
        transitions: graph.transitions.filter(
          (transition) =>
            transition.from !== selection.id && transition.to !== selection.id,
        ),
      })
    } else {
      commit({
        ...graph,
        transitions: graph.transitions.filter(
          (transition) => transition.id !== selection.id,
        ),
      })
    }
    setSelection(null)
  }

  /* ---------------------------- Global actions --------------------------- */

  const loadExample = (id: string) => {
    const example = createExample(id)
    if (!example) return
    commit(example.create())
    setInput(example.sampleInput)
    setSampleInput(example.sampleInput)
    setSelection(null)
    setTool('select')
    setFitRequest((value) => value + 1)
    notify(`“${example.name}” loaded — try the input “${example.sampleInput}”.`)
  }

  const clearAll = () => {
    if (graph.states.length === 0 && graph.transitions.length === 0) return
    commit({ states: [], transitions: [] })
    setSelection(null)
    setTool('select')
    setFitRequest((value) => value + 1)
    notify('Canvas cleared. Press Undo to bring it back.')
  }

  /* ------------------------------- Effects ------------------------------- */

  // Drop a selection when the selected element disappears (undo, delete, etc.).
  useEffect(() => {
    setSelection((previous) => {
      if (!previous) return previous
      const exists =
        previous.kind === 'state'
          ? graph.states.some((state) => state.id === previous.id)
          : graph.transitions.some(
              (transition) => transition.id === previous.id,
            )
      return exists ? previous : null
    })
  }, [graph])

  // Local autosave.
  useEffect(() => {
    setSaveState('saving')
    const timer = window.setTimeout(() => {
      try {
        const payload: StoredState = { graph, input, sampleInput }
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
      } catch {
        // Storage may be unavailable (private mode, quota). Keep going.
      }
      setSaveState('saved')
    }, 450)
    return () => window.clearTimeout(timer)
  }, [graph, input, sampleInput])

  // Keyboard shortcuts.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      const mod = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()

      if (mod && key === 'z') {
        if (typing) return
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (mod && key === 'y') {
        if (typing) return
        event.preventDefault()
        redo()
        return
      }
      if (typing) return

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection) {
          event.preventDefault()
          deleteSelection()
        }
        return
      }
      if (event.key === 'Escape') {
        setSelection(null)
        setTool('select')
        return
      }
      if (mod || event.altKey) return

      if (key === 'v') setTool('select')
      else if (key === 't') setTool('transition')
      else if (key === 's') setTool('state')
      else if (key === 'h') setTool('pan')
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
    // Handlers read these values from the render in which they were created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [past, future, graph, selection])

  return (
    <div className="app">
      <Header
        examples={EXAMPLES}
        onLoadExample={loadExample}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={undo}
        onRedo={redo}
        canClear={graph.states.length > 0 || graph.transitions.length > 0}
        onClear={clearAll}
        saveState={saveState}
      />

      <main className="workspace">
        <Canvas
          graph={graph}
          tool={tool}
          onToolChange={setTool}
          selection={selection}
          onSelect={setSelection}
          activeStateIds={sim.current}
          activeTransitionIds={sim.used}
          isRunning={isRunning}
          onAddState={addStateAt}
          onConnect={connectStates}
          onMoveState={moveStateLive}
          onMoveEnd={commitStateMove}
          fitRequest={fitRequest}
        />

        <aside className="sidebar">
          <Inspector
            graph={graph}
            selection={selection}
            onSelect={setSelection}
            onRenameState={renameState}
            onToggleInitial={toggleInitial}
            onToggleAccepting={toggleAccepting}
            onSetSymbols={setTransitionSymbols}
            onDeleteSelection={deleteSelection}
          />
          <Simulator
            graph={graph}
            input={input}
            sampleInput={sampleInput}
            tokens={tokens}
            sim={sim}
            isRunning={isRunning}
            validationError={validationError}
            onInputChange={setInput}
            onRunToggle={toggleRun}
            onStep={step}
            onReset={reset}
          />
        </aside>
      </main>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast-dot" aria-hidden="true" />
          {toast}
        </div>
      )}
    </div>
  )
}
