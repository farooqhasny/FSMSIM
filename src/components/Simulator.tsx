import {
  useEffect,
  useMemo,
  useRef,
  type ComponentType,
} from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CircleDot,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  X,
  XCircle,
} from 'lucide-react'
import type { Graph, SimState, TraceStep } from '../types'

interface SimulatorProps {
  graph: Graph
  input: string
  sampleInput: string
  tokens: string[]
  sim: SimState
  isRunning: boolean
  validationError: string | null
  onInputChange: (value: string) => void
  onRunToggle: () => void
  onStep: () => void
  onReset: () => void
}

type Tone = 'idle' | 'running' | 'paused' | 'accepted' | 'rejected'

interface StatusInfo {
  tone: Tone
  label: string
  detail: string
  icon: ComponentType<{ size?: number; className?: string }>
}

function listNames(ids: string[], nameOf: (id: string) => string): string {
  if (ids.length === 0) return '—'
  return ids.map(nameOf).join(', ')
}

function describeStep(step: TraceStep, graph: Graph): string {
  const nameOf = (id: string) =>
    graph.states.find((state) => state.id === id)?.name ?? '?'
  if (step.status === 'stuck') {
    return `No transition on “${step.token}” from ${listNames(step.from, nameOf)}`
  }
  const transitions = step.transitions.map((id) => {
    const transition = graph.transitions.find((edge) => edge.id === id)
    if (!transition) return '?'
    return `${nameOf(transition.from)} → ${nameOf(transition.to)}`
  })
  return transitions.join('  ·  ')
}

export function Simulator({
  graph,
  input,
  sampleInput,
  tokens,
  sim,
  isRunning,
  validationError,
  onInputChange,
  onRunToggle,
  onStep,
  onReset,
}: SimulatorProps) {
  const traceRef = useRef<HTMLDivElement>(null)

  const nameOf = (id: string) =>
    graph.states.find((state) => state.id === id)?.name ?? '?'

  const status: StatusInfo = useMemo(() => {
    const total = tokens.length

    if (validationError) {
      return {
        tone: 'idle',
        label: 'Simulator unavailable',
        detail: validationError,
        icon: AlertCircle,
      }
    }

    if (sim.done) {
      if (sim.accepted) {
        const acceptingCurrent = sim.current.filter((id) =>
          graph.states.some((state) => state.id === id && state.accepting),
        )
        return {
          tone: 'accepted',
          label: 'Accepted',
          detail:
            total === 0
              ? `Empty input is accepted — ${listNames(acceptingCurrent, nameOf)} ${
                  acceptingCurrent.length === 1 ? 'is' : 'are'
                } accepting.`
              : `Input ends in accepting ${
                  acceptingCurrent.length === 1 ? 'state' : 'states'
                } ${listNames(acceptingCurrent, nameOf)}.`,
          icon: CheckCircle2,
        }
      }

      const lastStep = sim.trace[sim.trace.length - 1]
      if (sim.stuck && lastStep) {
        return {
          tone: 'rejected',
          label: 'Rejected',
          detail: `Stuck on “${lastStep.token}” — no transition from ${listNames(
            lastStep.from,
            nameOf,
          )}.`,
          icon: XCircle,
        }
      }

      return {
        tone: 'rejected',
        label: 'Rejected',
        detail:
          total === 0
            ? `Empty input ends in ${listNames(sim.current, nameOf)}, which ${
                sim.current.length === 1 ? 'is' : 'are'
              } not accepting.`
            : `Input ends in ${listNames(sim.current, nameOf)}, which ${
                sim.current.length === 1 ? 'is' : 'are'
              } not accepting.`,
        icon: XCircle,
      }
    }

    if (isRunning) {
      return {
        tone: 'running',
        label: 'Running',
        detail: `Reading symbol ${Math.min(sim.index + 1, total)} of ${total}…`,
        icon: LoaderCircle,
      }
    }

    if (sim.index > 0) {
      return {
        tone: 'paused',
        label: 'Paused',
        detail: `${sim.index} of ${total} ${
          total === 1 ? 'symbol' : 'symbols'
        } read. Resume or step to continue.`,
        icon: Pause,
      }
    }

    const initialNames = listNames(
      graph.states.filter((state) => state.initial).map((state) => state.id),
      nameOf,
    )
    return {
      tone: 'idle',
      label: 'Ready',
      detail: `${total} ${total === 1 ? 'symbol' : 'symbols'} queued · starting at ${initialNames}.`,
      icon: CircleDot,
    }
  }, [graph, isRunning, nameOf, sim, tokens.length, validationError])

  const StatusIcon = status.icon
  const total = tokens.length
  const canReset = sim.index > 0 || sim.trace.length > 0 || isRunning

  useEffect(() => {
    const element = traceRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [sim.trace.length])

  const runLabel = isRunning
    ? 'Pause'
    : sim.done
      ? 'Run again'
      : sim.index > 0
        ? 'Resume'
        : 'Run'

  return (
    <section className="simulator" aria-label="Simulator">
      <div className="section-heading compact">
        <div>
          <span className="eyebrow">Simulator</span>
          <h2>Test your machine</h2>
        </div>
        <span className="sim-badge" title="Simulation step interval">
          <span className={`sim-badge-dot ${isRunning ? 'is-running' : ''}`} />
          {isRunning ? 'Live' : 'Step mode'}
        </span>
      </div>

      {validationError ? (
        <div className="sim-unavailable" role="status">
          <div className="sim-unavailable-icon" aria-hidden="true">
            <AlertCircle size={20} />
          </div>
          <div>
            <h3>Nothing to simulate yet</h3>
            <p>{validationError}</p>
            <p className="sim-unavailable-tip">
              Tip: select a state on the canvas, then switch on{' '}
              <b>Initial</b> in the Inspector.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="field sim-input-field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="sim-input">
                Input string
              </label>
              <button
                type="button"
                className="sample-input-button"
                onClick={() => onInputChange(sampleInput)}
                title="Insert the example input"
              >
                Try “{sampleInput}”
              </button>
            </div>
            <div className="sim-input-wrap">
              <input
                id="sim-input"
                className="text-input mono sim-input"
                value={input}
                onChange={(event) => onInputChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    onRunToggle()
                  }
                }}
                placeholder="e.g. 1101"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              <span className="sim-token-count">
                {total} {total === 1 ? 'symbol' : 'symbols'}
              </span>
            </div>
            <p className="field-hint">
              Characters are symbols; spaces or commas split tokens.
            </p>
          </div>

          <div className="sim-controls">
            <button
              type="button"
              className={`btn btn-primary run-button ${
                isRunning ? 'is-running' : ''
              }`}
              onClick={onRunToggle}
              title="Run or pause the simulation"
            >
              {isRunning ? (
                <Pause size={15} fill="currentColor" aria-hidden="true" />
              ) : (
                <Play size={15} fill="currentColor" aria-hidden="true" />
              )}
              <span>{runLabel}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onStep}
              disabled={sim.done || isRunning}
              title="Step through one symbol"
            >
              <StepForward size={15} aria-hidden="true" />
              <span>Step</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary reset-button"
              onClick={onReset}
              disabled={!canReset}
              title="Reset the simulation"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>

          <div
            className={`sim-status tone-${status.tone}`}
            role="status"
            aria-live="polite"
          >
            <span className="status-icon" aria-hidden="true">
              <StatusIcon
                size={19}
                className={status.tone === 'running' ? 'spin' : undefined}
              />
            </span>
            <div className="status-copy">
              <strong>{status.label}</strong>
              <p>{status.detail}</p>
            </div>
          </div>

          <div className="active-row">
            <span className="field-label">Active states</span>
            <div className="active-chips">
              {sim.current.length === 0 ? (
                <span className="no-active">None</span>
              ) : (
                sim.current.map((id) => (
                  <span key={id} className="active-chip">
                    <i aria-hidden="true" />
                    {nameOf(id)}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="trace-head">
            <span className="field-label">Trace</span>
            <span className="count-badge">{sim.trace.length}</span>
          </div>
          <div className="trace-list" ref={traceRef} aria-live="polite">
            {sim.trace.length === 0 ? (
              <div className="trace-empty">
                <span className="trace-empty-icon" aria-hidden="true">
                  <StepForward size={16} />
                </span>
                <p>
                  No steps yet. Press <b>Run</b> or <b>Step</b> to trace the
                  input.
                </p>
              </div>
            ) : (
              <ol className="trace-steps">
                {sim.trace.map((step) => (
                  <li
                    key={`${step.index}-${step.token}-${step.status}`}
                    className={`trace-step ${
                      step.status === 'stuck' ? 'is-error' : ''
                    }`}
                  >
                    <span className="trace-index">{step.index + 1}</span>
                    <span className="trace-token">{step.token}</span>
                    <span
                      className="trace-text"
                      title={describeStep(step, graph)}
                    >
                      {describeStep(step, graph)}
                    </span>
                    <span className="trace-result" aria-hidden="true">
                      {step.status === 'stuck' ? (
                        <X size={13} strokeWidth={2.6} />
                      ) : (
                        <Check size={13} strokeWidth={2.6} />
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </section>
  )
}
