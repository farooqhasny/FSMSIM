import { ChevronDown, Eraser, Redo2, Sparkles, Undo2 } from 'lucide-react'
import type { Example } from '../types'

interface HeaderProps {
  examples: Example[]
  onLoadExample: (id: string) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  canClear: boolean
  onClear: () => void
  saveState: 'saved' | 'saving'
}

export function Header({
  examples,
  onLoadExample,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  canClear,
  onClear,
  saveState,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none">
            <circle cx="10" cy="20" r="4.2" stroke="white" strokeWidth="2.2" />
            <circle cx="22" cy="11.5" r="4.6" fill="white" />
            <path
              d="M13.7 17.2 L17.4 14.2"
              stroke="white"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M16 13.8 L18.6 13.3 L18.1 15.9"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="brand-copy">
          <h1 className="brand-name">FSM Studio</h1>
          <span className="brand-tag">Finite State Machine Lab</span>
        </div>
      </div>

      <div className="header-actions">
        <span
          className={`save-status ${saveState === 'saving' ? 'is-saving' : ''}`}
          aria-live="polite"
        >
          <i aria-hidden="true" />
          {saveState === 'saving' ? 'Saving…' : 'Saved locally'}
        </span>

        <div className="history-group">
          <button
            type="button"
            className="icon-button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 size={17} />
          </button>
        </div>

        <span className="header-divider" aria-hidden="true" />

        <label className="example-picker">
          <Sparkles size={14} aria-hidden="true" />
          <select
            value=""
            onChange={(event) => {
              if (event.target.value) onLoadExample(event.target.value)
            }}
            aria-label="Load an example machine"
            title="Load an example machine"
          >
            <option value="" disabled>
              Load example…
            </option>
            {examples.map((example) => (
              <option key={example.id} value={example.id}>
                {example.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>

        <button
          type="button"
          className="btn btn-ghost clear-button"
          onClick={onClear}
          disabled={!canClear}
          title="Clear the canvas"
        >
          <Eraser size={15} aria-hidden="true" />
          <span>Clear</span>
        </button>
      </div>
    </header>
  )
}
