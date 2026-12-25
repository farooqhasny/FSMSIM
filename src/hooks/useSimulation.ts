import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Graph, SimState } from '../types'
import {
  initialSimulation,
  simulationError,
  stepSimulation,
  tokenizeInput,
} from '../lib/automata'

export const SIMULATION_STEP_MS = 760

export function useSimulation(graph: Graph, input: string) {
  const tokens = useMemo(() => tokenizeInput(input), [input])
  const validationError = useMemo(() => simulationError(graph), [graph])
  const [sim, setSim] = useState<SimState>(() => initialSimulation(graph, tokens))
  const [isRunning, setIsRunning] = useState(false)

  // Any edit to the machine or its input rewinds the simulation.
  useEffect(() => {
    setSim(initialSimulation(graph, tokens))
    setIsRunning(false)
  }, [graph, tokens])

  // Advance automatically while playing.
  useEffect(() => {
    if (!isRunning) return
    if (validationError || sim.done) {
      setIsRunning(false)
      return
    }
    const timer = window.setTimeout(() => {
      setSim((previous) => stepSimulation(graph, tokens, previous))
    }, SIMULATION_STEP_MS)
    return () => window.clearTimeout(timer)
  }, [isRunning, sim, graph, tokens, validationError])

  const step = useCallback(() => {
    if (validationError) return
    setIsRunning(false)
    setSim((previous) => stepSimulation(graph, tokens, previous))
  }, [graph, tokens, validationError])

  const reset = useCallback(() => {
    setIsRunning(false)
    setSim(initialSimulation(graph, tokens))
  }, [graph, tokens])

  const toggleRun = useCallback(() => {
    if (validationError) return
    if (isRunning) {
      setIsRunning(false)
      return
    }
    if (sim.done) {
      setSim(initialSimulation(graph, tokens))
    }
    // With no symbols there is nothing to animate — show the result at once.
    if (tokens.length === 0) {
      setIsRunning(false)
      return
    }
    setIsRunning(true)
  }, [graph, isRunning, sim.done, tokens, validationError])

  return {
    tokens,
    sim,
    isRunning,
    validationError,
    step,
    reset,
    toggleRun,
  }
}
