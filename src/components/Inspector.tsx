import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronRight,
  Flag,
  Trash2,
  Workflow,
} from 'lucide-react'
import type { Graph, Selection, StateNode, TransitionEdge } from '../types'
import {
  formatSymbols,
  parseSymbols,
} from '../lib/automata'

interface InspectorProps {
  graph: Graph
  selection: Selection
  onSelect: (selection: Selection) => void
  onRenameState: (id: string, rawName: string) => string
  onToggleInitial: (id: string) => void
  onToggleAccepting: (id: string) => void
  onSetSymbols: (id: string, symbols: string[]) => void
  onDeleteSelection: () => void
}

export function Inspector({
  graph,
  selection,
  onSelect,
  onRenameState,
  onToggleInitial,
  onToggleAccepting,
  onSetSymbols,
  onDeleteSelection,
}: InspectorProps) {
  const selectedState =
    selection?.kind === 'state'
      ? graph.states.find((state) => state.id === selection.id)
      : undefined
  const selectedTransition =
    selection?.kind === 'transition'
      ? graph.transitions.find(
          (transition) => transition.id === selection.id,
        )
      : undefined

  if (selectedState) {
    return (
      <section className="inspector" aria-label="State inspector">
        <StateInspector
          key={selectedState.id}
          state={selectedState}
          graph={graph}
          onSelect={onSelect}
          onRenameState={onRenameState}
          onToggleInitial={onToggleInitial}
          onToggleAccepting={onToggleAccepting}
          onDeleteSelection={onDeleteSelection}
        />
      </section>
    )
  }

  if (selectedTransition) {
    const from = graph.states.find(
      (state) => state.id === selectedTransition.from,
    )
    const to = graph.states.find(
      (state) => state.id === selectedTransition.to,
    )
    if (from && to) {
      return (
        <section className="inspector" aria-label="Transition inspector">
          <TransitionInspector
            key={selectedTransition.id}
            transition={selectedTransition}
            from={from}
            to={to}
            onSelect={onSelect}
            onSetSymbols={onSetSymbols}
            onDeleteSelection={onDeleteSelection}
          />
        </section>
      )
    }
  }

  return (
    <section className="inspector" aria-label="Machine overview">
      <MachineOverview graph={graph} onSelect={onSelect} />
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/*  Overview                                                                   */
/* -------------------------------------------------------------------------- */

function MachineOverview({
  graph,
  onSelect,
}: {
  graph: Graph
  onSelect: (selection: Selection) => void
}) {
  const acceptingCount = graph.states.filter((state) => state.accepting).length

  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Inspector</span>
          <h2>Machine overview</h2>
        </div>
      </div>

      {graph.states.length === 0 ? (
        <div className="empty-machine">
          <div className="empty-icon" aria-hidden="true">
            <Workflow size={22} />
          </div>
          <h3>Start your first machine</h3>
          <p>
            Build a finite state machine right on the canvas, then test it
            below.
          </p>
          <ol className="quick-steps">
            <li>
              <span>1</span>
              <div>
                <strong>Add a state</strong>
                <small>Double-click the canvas, or press S and click.</small>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>Connect states</strong>
                <small>Press T, then drag from one state to another.</small>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Run your machine</strong>
                <small>Enter an input string in the simulator below.</small>
              </div>
            </li>
          </ol>
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <div className="stat-card">
              <span>States</span>
              <strong>{graph.states.length}</strong>
            </div>
            <div className="stat-card">
              <span>Transitions</span>
              <strong>{graph.transitions.length}</strong>
            </div>
            <div className="stat-card">
              <span>Accepting</span>
              <strong>{acceptingCount}</strong>
            </div>
          </div>

          <div className="field-label-row">
            <span className="field-label">States</span>
            <span className="count-badge">{graph.states.length}</span>
          </div>
          <div className="state-list">
            {graph.states.map((state) => (
              <button
                key={state.id}
                type="button"
                className="state-row"
                onClick={() => onSelect({ kind: 'state', id: state.id })}
              >
                <span className="state-row-name">{state.name}</span>
                <span className="state-row-tags">
                  {state.initial && (
                    <span className="tag tag-initial">initial</span>
                  )}
                  {state.accepting && (
                    <span className="tag tag-accept">accepting</span>
                  )}
                </span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className="overview-note">
            Select a state or transition on the canvas to edit its properties.
          </p>
        </>
      )}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/*  State                                                                      */
/* -------------------------------------------------------------------------- */

function StateInspector({
  state,
  graph,
  onSelect,
  onRenameState,
  onToggleInitial,
  onToggleAccepting,
  onDeleteSelection,
}: {
  state: StateNode
  graph: Graph
  onSelect: (selection: Selection) => void
  onRenameState: (id: string, rawName: string) => string
  onToggleInitial: (id: string) => void
  onToggleAccepting: (id: string) => void
  onDeleteSelection: () => void
}) {
  const [nameDraft, setNameDraft] = useState(state.name)
  const skipBlur = useRef(false)

  useEffect(() => {
    setNameDraft(state.name)
  }, [state.name])

  const connections = graph.transitions.filter(
    (transition) =>
      transition.from === state.id || transition.to === state.id,
  )

  const stateName = (id: string) =>
    graph.states.find((candidate) => candidate.id === id)?.name ?? '?'

  const commitName = () => {
    if (skipBlur.current) {
      skipBlur.current = false
      setNameDraft(state.name)
      return
    }
    const finalName = onRenameState(state.id, nameDraft)
    setNameDraft(finalName)
  }

  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Inspector</span>
          <h2>State</h2>
        </div>
        <button
          type="button"
          className="icon-button is-danger"
          onClick={onDeleteSelection}
          aria-label="Delete state"
          title="Delete state (Backspace)"
        >
          <Trash2 size={16} />
        </button>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="state-name">
          Label
        </label>
        <input
          id="state-name"
          className="text-input mono"
          value={nameDraft}
          onChange={(event) => setNameDraft(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur()
            } else if (event.key === 'Escape') {
              skipBlur.current = true
              event.currentTarget.blur()
            }
          }}
          maxLength={18}
          placeholder="e.g. q0"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <div className="toggle-grid">
        <button
          type="button"
          role="switch"
          aria-checked={state.initial}
          className={`toggle-card toggle-initial ${
            state.initial ? 'is-on' : ''
          }`}
          onClick={() => onToggleInitial(state.id)}
        >
          <span className="toggle-icon" aria-hidden="true">
            <Flag size={16} />
          </span>
          <span className="toggle-copy">
            <span className="toggle-title">Initial</span>
            <span className="toggle-sub">Starts here</span>
          </span>
          <span className="toggle-check" aria-hidden="true">
            <Check size={12} strokeWidth={3} />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={state.accepting}
          className={`toggle-card toggle-accept ${
            state.accepting ? 'is-on' : ''
          }`}
          onClick={() => onToggleAccepting(state.id)}
        >
          <span className="toggle-icon" aria-hidden="true">
            <BadgeCheck size={16} />
          </span>
          <span className="toggle-copy">
            <span className="toggle-title">Accepting</span>
            <span className="toggle-sub">Accepts here</span>
          </span>
          <span className="toggle-check" aria-hidden="true">
            <Check size={12} strokeWidth={3} />
          </span>
        </button>
      </div>

      <div className="field-label-row connections-heading">
        <span className="field-label">Connections</span>
        <span className="count-badge">{connections.length}</span>
      </div>

      {connections.length === 0 ? (
        <p className="empty-note">
          No transitions yet. Choose <b>Transition</b> and drag from this state
          to another.
        </p>
      ) : (
        <div className="connection-list">
          {connections.map((transition) => (
            <button
              key={transition.id}
              type="button"
              className="connection-row"
              onClick={() =>
                onSelect({ kind: 'transition', id: transition.id })
              }
            >
              <span className="connection-route">
                <span>{stateName(transition.from)}</span>
                <ArrowRight size={12} aria-hidden="true" />
                <span>{stateName(transition.to)}</span>
              </span>
              <span className="connection-symbols">
                {formatSymbols(transition.symbols) || '∅'}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/*  Transition                                                                 */
/* -------------------------------------------------------------------------- */

function TransitionInspector({
  transition,
  from,
  to,
  onSelect,
  onSetSymbols,
  onDeleteSelection,
}: {
  transition: TransitionEdge
  from: StateNode
  to: StateNode
  onSelect: (selection: Selection) => void
  onSetSymbols: (id: string, symbols: string[]) => void
  onDeleteSelection: () => void
}) {
  const initialFormatted = formatSymbols(transition.symbols)
  const [draft, setDraft] = useState(initialFormatted)
  const lastSent = useRef(initialFormatted)

  // Keep the input in sync with undo/redo and external edits without
  // clobbering a partially typed list such as "0, ".
  useEffect(() => {
    const formatted = formatSymbols(transition.symbols)
    if (formatted !== lastSent.current) {
      lastSent.current = formatted
      setDraft(formatted)
    }
  }, [transition.symbols])

  const handleChange = (value: string) => {
    setDraft(value)
    const parsed = parseSymbols(value)
    lastSent.current = formatSymbols(parsed)
    onSetSymbols(transition.id, parsed)
  }

  const handleBlur = () => {
    const formatted = formatSymbols(transition.symbols)
    lastSent.current = formatted
    setDraft(formatted)
  }

  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Inspector</span>
          <h2>
            Transition
            {from.id === to.id && <span className="self-loop-tag">Self-loop</span>}
          </h2>
        </div>
        <button
          type="button"
          className="icon-button is-danger"
          onClick={onDeleteSelection}
          aria-label="Delete transition"
          title="Delete transition (Backspace)"
        >
          <Trash2 size={16} />
        </button>
      </div>

      <div className="route-box">
        <button
          type="button"
          className="route-state"
          onClick={() => onSelect({ kind: 'state', id: from.id })}
          title={`Edit ${from.name}`}
        >
          {from.name}
        </button>
        <ArrowRight size={16} className="route-arrow" aria-hidden="true" />
        <button
          type="button"
          className="route-state"
          onClick={() => onSelect({ kind: 'state', id: to.id })}
          title={`Edit ${to.name}`}
        >
          {to.name}
        </button>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="transition-symbols">
          Input symbols
        </label>
        <input
          id="transition-symbols"
          className="text-input mono"
          value={draft}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={handleBlur}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.currentTarget.blur()
            }
          }}
          placeholder="e.g. 0, 1 or ε"
          autoComplete="off"
          spellCheck={false}
        />
        <p className="field-hint">
          Separate symbols with commas. Use{' '}
          <code className="inline-code">ε</code> for an epsilon transition.
        </p>
      </div>
    </>
  )
}
