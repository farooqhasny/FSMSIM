import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import {
  CirclePlus,
  Hand,
  Maximize2,
  Minus,
  MousePointer2,
  MoveUpRight,
  Plus,
} from 'lucide-react'
import type { Camera, Graph, Selection, Tool } from '../types'
import {
  STATE_RADIUS,
  clamp,
  formatSymbols,
  getDraftPath,
  getEdgeGeometry,
  type Point,
} from '../lib/automata'

interface CanvasProps {
  graph: Graph
  tool: Tool
  onToolChange: (tool: Tool) => void
  selection: Selection
  onSelect: (selection: Selection) => void
  activeStateIds: string[]
  activeTransitionIds: string[]
  isRunning: boolean
  onAddState: (x: number, y: number) => void
  onConnect: (fromId: string, toId: string) => void
  onMoveState: (id: string, x: number, y: number) => void
  onMoveEnd: (snapshot: Graph) => void
  fitRequest: number
}

type DragState =
  | {
      kind: 'move'
      id: string
      startWorld: Point
      origin: Point
      snapshot: Graph
      moved: boolean
    }
  | {
      kind: 'pan'
      startClientX: number
      startClientY: number
      camera: Camera
    }
  | {
      kind: 'connect'
      fromId: string
      pointerId: number
      start: Point
      moved: boolean
    }

interface ConnectDraft {
  fromId: string
  x: number
  y: number
  targetId: string | null
}

const TOOL_META: Array<{
  id: Tool
  label: string
  shortcut: string
  icon: typeof MousePointer2
}> = [
  { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
  { id: 'transition', label: 'Transition', shortcut: 'T', icon: MoveUpRight },
  { id: 'state', label: 'Add state', shortcut: 'S', icon: CirclePlus },
  { id: 'pan', label: 'Pan', shortcut: 'H', icon: Hand },
]

const TOOL_HINTS: Record<Tool, string> = {
  select: 'Double-click the canvas to add a state · Drag states to move them',
  transition: 'Drag from one state to another to create a transition',
  state: 'Click anywhere on the canvas to place a state',
  pan: 'Drag to move around the canvas',
}

const MIN_ZOOM = 0.3
const MAX_ZOOM = 2.5
const GRID_SIZE = 24

function findStateAt(point: Point, graph: Graph) {
  for (let index = graph.states.length - 1; index >= 0; index -= 1) {
    const state = graph.states[index]
    const dx = point.x - state.x
    const dy = point.y - state.y
    if (dx * dx + dy * dy <= (STATE_RADIUS + 3) ** 2) return state
  }
  return null
}

function displayName(name: string): string {
  const clean = name.trim() || '?'
  return clean.length > 8 ? `${clean.slice(0, 7)}…` : clean
}

export function Canvas({
  graph,
  tool,
  onToolChange,
  selection,
  onSelect,
  activeStateIds,
  activeTransitionIds,
  isRunning,
  onAddState,
  onConnect,
  onMoveState,
  onMoveEnd,
  fitRequest,
}: CanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const lastAddAt = useRef(0)
  const fittedOnce = useRef(false)
  const lastFitRequest = useRef(fitRequest)

  const [size, setSize] = useState({ width: 0, height: 0 })
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 1 })
  const [draft, setDraft] = useState<ConnectDraft | null>(null)
  const [isPanning, setIsPanning] = useState(false)

  const activeStates = useMemo(() => new Set(activeStateIds), [activeStateIds])
  const activeEdges = useMemo(
    () => new Set(activeTransitionIds),
    [activeTransitionIds],
  )

  const stateById = useMemo(
    () => new Map(graph.states.map((state) => [state.id, state])),
    [graph.states],
  )

  const renderedEdges = useMemo(() => {
    const pairs = new Set(
      graph.transitions.map((transition) => `${transition.from}->${transition.to}`),
    )
    return graph.transitions.flatMap((transition) => {
      const from = stateById.get(transition.from)
      const to = stateById.get(transition.to)
      if (!from || !to) return []
      const reverseExists =
        transition.from !== transition.to &&
        pairs.has(`${transition.to}->${transition.from}`)
      return [
        {
          transition,
          from,
          to,
          label: transition.symbols.length
            ? formatSymbols(transition.symbols)
            : '∅',
          geometry: getEdgeGeometry(from, to, reverseExists),
        },
      ]
    })
  }, [graph.transitions, stateById])

  /* ----------------------------- Measurement ----------------------------- */

  useEffect(() => {
    const element = wrapperRef.current
    if (!element) return
    const update = () => {
      const rect = element.getBoundingClientRect()
      setSize({
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  /* ------------------------------ Viewport ------------------------------- */

  const fitView = useCallback(() => {
    const element = wrapperRef.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    const width = rect.width
    const height = rect.height
    if (width === 0 || height === 0) return

    if (graph.states.length === 0) {
      setCamera({ x: 0, y: 0, zoom: 1 })
      return
    }

    const selfLoopIds = new Set(
      graph.transitions
        .filter((transition) => transition.from === transition.to)
        .map((transition) => transition.from),
    )
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const state of graph.states) {
      // Tight bounds around the state, its self-loop and its initial arrow.
      minX = Math.min(minX, state.x - (state.initial ? 82 : 56))
      maxX = Math.max(maxX, state.x + 56)
      minY = Math.min(minY, state.y - (selfLoopIds.has(state.id) ? 98 : 50))
      maxY = Math.max(maxY, state.y + 50)
    }

    const graphWidth = Math.max(maxX - minX, 180)
    const graphHeight = Math.max(maxY - minY, 160)
    const compact = width < 600
    const padX = width < 480 ? 14 : clamp(width * 0.055, 32, 64)
    const padTop = compact ? 74 : 96
    const padBottom = compact ? 100 : 84
    const availableWidth = Math.max(120, width - padX * 2)
    const availableHeight = Math.max(140, height - padTop - padBottom)
    const zoom = clamp(
      Math.min(availableWidth / graphWidth, availableHeight / graphHeight),
      0.32,
      1.15,
    )
    const offsetY = (padTop - padBottom) / 2
    setCamera({
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2 - offsetY / zoom,
      zoom,
    })
  }, [graph])

  useEffect(() => {
    if (fittedOnce.current || size.width === 0 || size.height === 0) return
    fittedOnce.current = true
    fitView()
  }, [fitView, size.height, size.width])

  useEffect(() => {
    if (fitRequest === lastFitRequest.current) return
    lastFitRequest.current = fitRequest
    fitView()
  }, [fitRequest, fitView])

  const toWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const svg = svgRef.current
      if (!svg) return { x: 0, y: 0 }
      const rect = svg.getBoundingClientRect()
      return {
        x:
          camera.x +
          (clientX - rect.left - rect.width / 2) / camera.zoom,
        y:
          camera.y +
          (clientY - rect.top - rect.height / 2) / camera.zoom,
      }
    },
    [camera],
  )

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = svg.getBoundingClientRect()
      const factor = Math.exp(-event.deltaY * 0.0015)
      setCamera((previous) => {
        const zoom = clamp(previous.zoom * factor, MIN_ZOOM, MAX_ZOOM)
        const screenX = event.clientX - rect.left - rect.width / 2
        const screenY = event.clientY - rect.top - rect.height / 2
        const worldX = previous.x + screenX / previous.zoom
        const worldY = previous.y + screenY / previous.zoom
        return {
          x: worldX - screenX / zoom,
          y: worldY - screenY / zoom,
          zoom,
        }
      })
    }
    svg.addEventListener('wheel', handleWheel, { passive: false })
    return () => svg.removeEventListener('wheel', handleWheel)
  }, [])

  const zoomBy = (factor: number) => {
    setCamera((previous) => ({
      ...previous,
      zoom: clamp(previous.zoom * factor, MIN_ZOOM, MAX_ZOOM),
    }))
  }

  const resetZoom = () => {
    setCamera((previous) => ({ ...previous, zoom: 1 }))
  }

  /* ----------------------------- Interaction ----------------------------- */

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 && event.button !== 1) return
    // Commit any in-progress Inspector edit before the selection changes.
    const activeElement = document.activeElement
    if (
      activeElement instanceof HTMLElement &&
      (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA')
    ) {
      activeElement.blur()
    }
    const svg = svgRef.current
    if (!svg) return

    if (event.button === 1 || tool === 'pan') {
      event.preventDefault()
      svg.setPointerCapture(event.pointerId)
      dragRef.current = {
        kind: 'pan',
        startClientX: event.clientX,
        startClientY: event.clientY,
        camera,
      }
      setIsPanning(true)
      return
    }

    const point = toWorld(event.clientX, event.clientY)
    const state = findStateAt(point, graph)
    const edgeElement = (event.target as Element).closest?.(
      '[data-transition-id]',
    )
    const edgeId = edgeElement?.getAttribute('data-transition-id') ?? null

    if (tool === 'select') {
      if (state) {
        onSelect({ kind: 'state', id: state.id })
        dragRef.current = {
          kind: 'move',
          id: state.id,
          startWorld: point,
          origin: { x: state.x, y: state.y },
          snapshot: graph,
          moved: false,
        }
        svg.setPointerCapture(event.pointerId)
      } else if (edgeId) {
        onSelect({ kind: 'transition', id: edgeId })
      } else {
        onSelect(null)
      }
      return
    }

    if (tool === 'state') {
      if (state) {
        onSelect({ kind: 'state', id: state.id })
        onToolChange('select')
      } else {
        onAddState(point.x, point.y)
        lastAddAt.current = performance.now()
        onToolChange('select')
      }
      return
    }

    if (tool === 'transition') {
      if (state) {
        onSelect(null)
        dragRef.current = {
          kind: 'connect',
          fromId: state.id,
          pointerId: event.pointerId,
          start: point,
          moved: false,
        }
        setDraft({
          fromId: state.id,
          x: point.x,
          y: point.y,
          targetId: state.id,
        })
        svg.setPointerCapture(event.pointerId)
      } else if (edgeId) {
        onSelect({ kind: 'transition', id: edgeId })
        onToolChange('select')
      } else {
        onSelect(null)
      }
    }
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag) return

    if (drag.kind === 'move') {
      const point = toWorld(event.clientX, event.clientY)
      const dx = point.x - drag.startWorld.x
      const dy = point.y - drag.startWorld.y
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 2) return
        drag.moved = true
      }
      onMoveState(
        drag.id,
        Math.round((drag.origin.x + dx) * 10) / 10,
        Math.round((drag.origin.y + dy) * 10) / 10,
      )
      return
    }

    if (drag.kind === 'pan') {
      const dx = event.clientX - drag.startClientX
      const dy = event.clientY - drag.startClientY
      setCamera({
        x: drag.camera.x - dx / drag.camera.zoom,
        y: drag.camera.y - dy / drag.camera.zoom,
        zoom: drag.camera.zoom,
      })
      return
    }

    const point = toWorld(event.clientX, event.clientY)
    if (
      !drag.moved &&
      Math.hypot(point.x - drag.start.x, point.y - drag.start.y) > 4
    ) {
      drag.moved = true
    }
    const target = findStateAt(point, graph)
    setDraft({
      fromId: drag.fromId,
      x: point.x,
      y: point.y,
      targetId: target?.id ?? null,
    })
  }

  const releaseCapture = (pointerId: number) => {
    const svg = svgRef.current
    if (svg?.hasPointerCapture(pointerId)) {
      svg.releasePointerCapture(pointerId)
    }
  }

  // Escape cancels a connection that is still being dragged.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const drag = dragRef.current
      if (drag?.kind !== 'connect') return
      dragRef.current = null
      const svg = svgRef.current
      if (svg?.hasPointerCapture(drag.pointerId)) {
        svg.releasePointerCapture(drag.pointerId)
      }
      setDraft(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    releaseCapture(event.pointerId)

    if (!drag) return

    if (drag.kind === 'move') {
      if (drag.moved) onMoveEnd(drag.snapshot)
      return
    }

    if (drag.kind === 'pan') {
      setIsPanning(false)
      return
    }

    const point = toWorld(event.clientX, event.clientY)
    const target = findStateAt(point, graph)
    setDraft(null)
    // A plain click should not create a self-loop — require a real drag.
    if (target && drag.moved) onConnect(drag.fromId, target.id)
  }

  const handlePointerCancel = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    releaseCapture(event.pointerId)
    setDraft(null)
    setIsPanning(false)
    if (drag?.kind === 'move' && drag.moved) onMoveEnd(drag.snapshot)
  }

  const handleDoubleClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (tool !== 'select') return
    if (performance.now() - lastAddAt.current < 450) return
    const edgeElement = (event.target as Element).closest?.(
      '[data-transition-id]',
    )
    if (edgeElement) return
    const point = toWorld(event.clientX, event.clientY)
    const state = findStateAt(point, graph)
    if (state) return
    onAddState(point.x, point.y)
    lastAddAt.current = performance.now()
  }

  /* ------------------------------- Render ------------------------------- */

  const viewWidth = Math.max(size.width, 1) / camera.zoom
  const viewHeight = Math.max(size.height, 1) / camera.zoom
  const viewX = camera.x - viewWidth / 2
  const viewY = camera.y - viewHeight / 2

  const draftSource = draft ? stateById.get(draft.fromId) : undefined
  const draftTarget = draft?.targetId
    ? stateById.get(draft.targetId)
    : undefined
  let draftPath = ''
  if (draft && draftSource) {
    if (draftTarget) {
      const reverseExists =
        draftSource.id !== draftTarget.id &&
        graph.transitions.some(
          (transition) =>
            transition.from === draftTarget.id &&
            transition.to === draftSource.id,
        )
      draftPath = getEdgeGeometry(
        draftSource,
        draftTarget,
        reverseExists,
      ).d
    } else {
      draftPath = getDraftPath(draftSource, { x: draft.x, y: draft.y })
    }
  }

  const hint = draft
    ? draft.targetId
      ? draft.targetId === draft.fromId
        ? 'Release to create a self-loop'
        : 'Release to connect to this state'
      : 'Drag onto a state to connect · Esc to cancel'
    : graph.states.length === 0 && tool === 'select'
      ? 'Double-click the canvas or choose Add state to place your first state'
      : TOOL_HINTS[tool]

  return (
    <div className="canvas-card" ref={wrapperRef}>
      <svg
        ref={svgRef}
        className={`canvas-svg tool-${tool} ${isPanning ? 'is-panning' : ''} ${
          draft ? 'is-connecting' : ''
        }`}
        viewBox={`${viewX} ${viewY} ${viewWidth} ${viewHeight}`}
        preserveAspectRatio="xMidYMid meet"
        role="application"
        aria-label="Finite state machine canvas. Use the toolbar to select, connect, or add states."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(event) => event.preventDefault()}
      >
        <defs>
          <pattern
            id="dot-grid"
            width={GRID_SIZE}
            height={GRID_SIZE}
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1.2" cy="1.2" r="1.05" fill="#243252" />
          </pattern>

          <linearGradient id="active-state" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>

          <marker
            id="arrow-default"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M 0 0.7 L 10 5 L 0 9.3 z" fill="#5b6d97" />
          </marker>
          <marker
            id="arrow-selected"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="9.5"
            markerHeight="9.5"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M 0 0.7 L 10 5 L 0 9.3 z" fill="#a78bfa" />
          </marker>
          <marker
            id="arrow-active"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="10"
            markerHeight="10"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M 0 0.7 L 10 5 L 0 9.3 z" fill="#22d3ee" />
          </marker>
          <marker
            id="arrow-initial"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M 0 0.7 L 10 5 L 0 9.3 z" fill="#fbbf24" />
          </marker>
          <marker
            id="arrow-draft"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M 0 0.7 L 10 5 L 0 9.3 z" fill="#a78bfa" />
          </marker>
        </defs>

        <rect
          x={viewX}
          y={viewY}
          width={viewWidth}
          height={viewHeight}
          fill="url(#dot-grid)"
          pointerEvents="none"
        />

        {/* Transitions */}
        <g className="edges-layer">
          {renderedEdges.map(({ transition, from, to, label, geometry }) => {
            const isSelected =
              selection?.kind === 'transition' &&
              selection.id === transition.id
            const isActive = activeEdges.has(transition.id)
            const labelWidth = Math.max(32, label.length * 7.6 + 20)
            const markerEnd = isActive
              ? 'url(#arrow-active)'
              : isSelected
                ? 'url(#arrow-selected)'
                : 'url(#arrow-default)'
            const edgeClass = [
              'edge',
              isSelected ? 'is-selected' : '',
              isActive ? 'is-active' : '',
              isActive && isRunning ? 'is-flowing' : '',
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <g
                key={transition.id}
                data-transition-id={transition.id}
                className={edgeClass}
              >
                <title>
                  {`${from.name} → ${to.name}: ${label}`}
                </title>
                <path
                  className="edge-line"
                  d={geometry.d}
                  markerEnd={markerEnd}
                />
                <path className="edge-hit" d={geometry.d} />
                <g
                  className="edge-label"
                  transform={`translate(${geometry.label.x}, ${geometry.label.y})`}
                >
                  <rect
                    className="edge-label-bg"
                    x={-labelWidth / 2}
                    y={-12}
                    width={labelWidth}
                    height={24}
                    rx={12}
                  />
                  <text
                    className="edge-label-text"
                    textAnchor="middle"
                    dominantBaseline="central"
                    y={0.5}
                  >
                    {label}
                  </text>
                </g>
              </g>
            )
          })}
        </g>

        {/* Connection being dragged */}
        {draft && draftPath && (
          <g className="draft-layer" pointerEvents="none">
            <path
              className="draft-edge"
              d={draftPath}
              markerEnd="url(#arrow-draft)"
            />
            {!draft.targetId && (
              <circle
                className="draft-cursor"
                cx={draft.x}
                cy={draft.y}
                r={4}
              />
            )}
          </g>
        )}

        {/* States */}
        <g className="states-layer">
          {graph.states.map((state) => {
            const isSelected =
              selection?.kind === 'state' && selection.id === state.id
            const isActive = activeStates.has(state.id)
            const isConnectSource = draft?.fromId === state.id
            const isConnectTarget = draft?.targetId === state.id
            const classes = [
              'node',
              isSelected ? 'is-selected' : '',
              isActive ? 'is-active' : '',
              isConnectSource ? 'is-connect-source' : '',
              isConnectTarget ? 'is-connect-target' : '',
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <g
                key={state.id}
                data-state-id={state.id}
                className={classes}
                transform={`translate(${state.x}, ${state.y})`}
              >
                <title>
                  {`${state.name}${state.initial ? ' · initial' : ''}${
                    state.accepting ? ' · accepting' : ''
                  }`}
                </title>

                {state.initial && (
                  <g className="node-initial" aria-hidden="true">
                    <circle
                      className="initial-dot"
                      cx={-STATE_RADIUS - 38}
                      cy={0}
                      r={2.6}
                    />
                    <line
                      className="initial-line"
                      x1={-STATE_RADIUS - 34}
                      y1={0}
                      x2={-STATE_RADIUS - 2}
                      y2={0}
                      markerEnd="url(#arrow-initial)"
                    />
                  </g>
                )}

                {isActive && (
                  <circle
                    className="node-halo"
                    r={STATE_RADIUS + 9}
                    aria-hidden="true"
                  />
                )}

                {isConnectSource && (
                  <circle
                    className="node-connect-ring is-source"
                    r={STATE_RADIUS + 8}
                    aria-hidden="true"
                  />
                )}

                {isConnectTarget && (
                  <circle
                    className="node-connect-ring is-target"
                    r={STATE_RADIUS + 13}
                    aria-hidden="true"
                  />
                )}

                {isSelected && (
                  <circle
                    className="node-selection"
                    r={STATE_RADIUS + 9}
                    aria-hidden="true"
                  />
                )}

                <circle className="node-fill" r={STATE_RADIUS} />

                {state.accepting && (
                  <circle
                    className="node-accept-ring"
                    r={STATE_RADIUS - 6}
                    aria-hidden="true"
                  />
                )}

                <text
                  className="node-label"
                  textAnchor="middle"
                  dominantBaseline="central"
                  y={0.5}
                  aria-hidden="true"
                >
                  {displayName(state.name)}
                </text>
              </g>
            )
          })}
        </g>
      </svg>

      <div className="tool-dock" role="toolbar" aria-label="Canvas tools">
        {TOOL_META.map(({ id, label, shortcut, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`tool-button ${tool === id ? 'is-active' : ''}`}
            aria-pressed={tool === id}
            title={`${label} (${shortcut})`}
            onClick={() => onToolChange(id)}
          >
            <Icon size={16} strokeWidth={2.1} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="canvas-info" aria-hidden="true">
        <span>
          <strong>{graph.states.length}</strong>{' '}
          {graph.states.length === 1 ? 'state' : 'states'}
        </span>
        <i />
        <span>
          <strong>{graph.transitions.length}</strong>{' '}
          {graph.transitions.length === 1 ? 'transition' : 'transitions'}
        </span>
      </div>

      <div className="canvas-hint" role="status" aria-live="polite">
        <span>{hint}</span>
        <span className="hint-extra">Scroll to zoom</span>
      </div>

      <div className="zoom-dock" role="group" aria-label="Zoom controls">
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.2)}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          className="zoom-value"
          onClick={resetZoom}
          aria-label="Reset zoom to 100 percent"
          title="Reset zoom"
        >
          {Math.round(camera.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus size={15} />
        </button>
        <span className="zoom-divider" />
        <button
          type="button"
          onClick={fitView}
          aria-label="Fit diagram to view"
          title="Fit diagram to view"
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  )
}
