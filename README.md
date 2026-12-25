# FSM Studio

An interactive **finite state machine editor and simulator** that runs in the browser. Draw states, connect them with transitions using the mouse, then run input strings step by step with live highlighting on the diagram.

Built with React, TypeScript and Vite. The canvas is hand-drawn SVG — no graph library required.

## Run it

```bash
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

```bash
npm run build    # type-check and create a production build in dist/
npm run preview  # preview the production build
```

## Features

- **Mouse-first diagram editor**
  - Double-click the canvas (or use **Add state**) to create states.
  - Drag states to move them; edges follow automatically.
  - Use **Transition** and drag from one state to another to create a transition. Release on the same state to make a self-loop.
  - Curved, labelled edges; opposite-direction edges arc apart; parallel transitions for the same state pair are merged into one editable transition.
  - Select, edit, delete, undo and redo with the keyboard or header buttons.
  - Scroll to zoom, use **Fit** to frame the diagram, and drag with **Pan** (or the middle mouse button) to move around.
- **Inspector**
  - Rename states, toggle **Initial** / **Accepting**, and jump to any connected transition.
  - Edit a transition's output/input symbols, jump to its source or target state, or delete it.
  - When nothing is selected, shows machine stats and a clickable list of states.
- **Simulator**
  - **Run / Pause**, **Step** and **Reset**, with adjustable input.
  - Live cyan highlights for active states and the transitions taken.
  - Step-by-step trace and a plain-language result (accepted, rejected, or stuck on a missing transition).
  - Supports deterministic machines, nondeterministic machines (all matching transitions are followed) and epsilon (`ε`) transitions.
  - Sample input button for quick experiments.
- **Quality-of-life**
  - Three built-in examples: strings ending in `01`, even number of `1`s, and binary numbers divisible by 3.
  - Automatic local persistence in `localStorage`.
  - Responsive layout for desktop, tablet and phone.
  - Self-hosted fonts and icons, no external network requests at runtime.

## Using the canvas

| Action | How |
| --- | --- |
| Add a state | Double-click empty canvas, or press `S` / **Add state** and click. The first state becomes the initial state automatically. |
| Move a state | With **Select** active, drag a state. |
| Create a transition | Press `T` / **Transition**, then drag from the source state onto the target state. Drag back onto the source for a self-loop. |
| Select a state / transition | Click it. Transitions can be selected by clicking the line or its label. |
| Delete selection | `Delete` / `Backspace`, or the trash button in the Inspector. |
| Pan | **Pan** tool (`H`), middle-mouse drag, or drag with the Pan tool. |
| Zoom | Scroll wheel, the `+` / `−` controls, or `Fit` to reframe. |
| Edit properties | Use the Inspector panel on the right. |
| Run simulation | Press `Enter` in the input field, or click **Run**. |

## Input conventions

- **Transition symbols** are separated by commas, spaces or semicolons. For example `0, 1` or `a b`. Use `ε` (or `eps` / `epsilon`) for an epsilon transition.
- **Input strings** are read one character at a time: `1101` means the four symbols `1`, `1`, `0`, `1`. To use multi-letter symbols, separate them with spaces or commas: `go, stop, go`.
- Empty input is evaluated too — it is accepted when an accepting state is reachable from the initial state using only epsilon transitions.
- With nondeterminism, the active set can contain several states. The input is accepted when at least one active state is accepting after the last symbol.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `V` | Select tool |
| `T` | Transition tool |
| `S` | Add state tool |
| `H` | Pan tool |
| `Delete` / `Backspace` | Delete the selected state or transition |
| `Esc` | Cancel the current selection / connection, or leave a text field |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` or `Ctrl + Y` | Redo |
| `Enter` (in simulator input) | Run / pause |
| `Enter` (in a property field) | Apply the edit |

## Project structure

```
src/
  App.tsx                 app state, history, persistence, shortcuts
  components/
    Canvas.tsx            SVG canvas, drawing, hit-testing, pan & zoom
    Header.tsx            brand, undo/redo, examples, clear
    Inspector.tsx         state / transition / overview inspector
    Simulator.tsx         input controls, status, trace
  hooks/
    useSimulation.ts      simulation state machine and auto-play timer
  lib/
    automata.ts           pure graph helpers, tokenizer, simulator, examples
  types.ts
  styles.css
```

## Simulator semantics

The simulator computes an epsilon closure of the initial state, then for each input token follows every transition from the active set whose symbol matches. The result set is epsilon-closed again. If no transition matches, the run is rejected as stuck. At the end, the input is accepted if any active state is accepting.
