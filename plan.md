The repository is empty, so V1 can start cleanly as a polished, modular prototype. No files have been changed yet.

## Proposed V1 stack

- Next.js + React + TypeScript
- React Flow for the infinite canvas, custom HTML nodes, connectors, pan, zoom, and dragging. The UI-library skill does not cover graph canvases, so this is the one recommendation outside its curated list. [React Flow custom nodes](https://reactflow.dev/learn/customization/custom-nodes)
- Zustand for normalized graph and interaction state
- Base UI Popover for the selection-anchored follow-up composer; it supports virtual anchors such as a text range rectangle. [Base UI Popover](https://base-ui.com/react/components/popover)
- Motion only for interruptible spatial transitions
- CSS Modules, design tokens, and `clsx` for bespoke styling
- Vitest and Playwright for unit and interaction tests

## Architecture

Keep stored conversation data separate from the React Flow representation.

```text
Domain messages and relationships
            ↓
Turn-card projection
            ↓
React Flow nodes and edges
```

Questions and answers remain separate domain records, but V1 visually combines each pair into the answer card shown in the whiteboard.

```ts
type Message = {
  id: string
  role: "user" | "assistant"
  content: string
  status: "complete" | "generating" | "error"
}

type Relationship = {
  id: string
  sourceMessageId: string
  targetMessageId: string
  kind: "response_to" | "branch_from"
  anchor?: SelectionAnchor
}

type SelectionAnchor = {
  sourceResponseId: string
  startOffset: number
  endOffset: number
  exactQuote: string
}

type CanvasLayout = {
  turnId: string
  x: number
  y: number
}
```

The hardcoded behavior should live behind an asynchronous provider:

```ts
interface AnswerProvider {
  generate(request: AnswerRequest): Promise<string>
}
```

V1 uses `HardcodedAnswerProvider`. A future server-backed provider can replace it without changing the canvas or branching components.

## Implementation sequence

### 1. Project foundation

- Scaffold Next.js with strict TypeScript.
- Add linting, formatting, unit testing, and Playwright.
- Establish color, typography, spacing, radius, shadow, and motion tokens.
- Build a full-viewport workspace shell with no conventional page chrome.

Result: an empty, responsive canvas application with a clean test baseline.

### 2. Graph domain and store

- Create normalized collections for messages, relationships, anchors, and layouts.
- Implement commands rather than modifying arrays directly:
  - `askRoot()`
  - `createBranch()`
  - `completeAnswer()`
  - `moveTurn()`
  - `cancelBranchDraft()`
- Keep temporary selection and composer state separate from persisted graph state.
- Add selectors that project question-response pairs into canvas turn cards.

Result: graph behavior can be tested without rendering the UI.

### 3. Infinite canvas

- Add React Flow with custom `TurnCard` nodes and branch edges.
- Use design-tool navigation:
  - Scroll or middle-drag to pan
  - Pinch or command-scroll to zoom
  - Drag cards by their header
- Prevent canvas dragging inside response text so native text selection works.
- Put the initial composer at the viewport center.
- Add subtle dot-grid texture and restrained zoom controls.

Result: the user can pan, zoom, and move cards without interfering with selectable text.

### 4. Initial question and answer

- Build the centered, auto-growing composer.
- Submit with Enter; use Shift+Enter for a newline.
- Convert the composer into a turn card.
- Call the hardcoded answer provider asynchronously.
- Show a short generating state before rendering the hardcoded response.
- Use realistic multi-paragraph content so text selection can be properly tested.

Result: initial input → hardcoded response works entirely on the canvas.

### 5. Text-selection branching

- Listen for selections made entirely inside an assistant response.
- Convert the browser range into stable character offsets and an exact quote.
- Visually mark the selected passage.
- Open a non-modal follow-up composer beside the selection using its bounding rectangle as a virtual anchor.
- Focus the composer immediately.
- Escape cancels it; clicking elsewhere dismisses an empty draft.
- Card movement and canvas panning temporarily pause while selecting text.

Result: every valid passage can open its own spatially anchored composer.

### 6. Per-highlight child branches

- Submitting a follow-up creates:
  - A new user message
  - A `branch_from` relationship containing the anchor
  - A hardcoded assistant response
  - A new canvas turn card
- Keep the source passage visibly highlighted after submission.
- Attach the connector near the highlighted passage, not generically to the center of the parent card.
- Place children in deterministic open positions around the parent.
- Give every highlight and draft its own ID so multiple branches from one response remain independent.
- Enable selection and branching inside every child answer recursively.

Result: root → branch → branch-of-branch works, including two different highlights from the same response.

### 7. UI craft pass

The UI skills materially shape this phase:

- The follow-up composer grows from the selected passage rather than appearing as a generic modal.
- Card dragging tracks the pointer directly and remains interruptible.
- New child cards appear in the direction of their connector.
- Routine keyboard actions remain instant.
- Small popup transitions stay around 160–200 ms.
- Buttons receive immediate press feedback around `scale(0.97)`.
- No `transition: all`, scale-from-zero, decorative bounce, or long animations.
- Reduced-motion mode replaces spatial movement with short fades.
- System typography, comfortable answer leading, clear focus rings, and high-contrast highlights.
- Motion communicates lineage and state; it does not decorate the canvas.

### 8. Verification

Unit tests:

- Selection offset serialization
- Graph command behavior
- Independent branch creation
- Child placement
- Question-response projection

End-to-end tests:

1. Submit the initial question.
2. Receive the first hardcoded answer.
3. Highlight one passage and create a branch.
4. Highlight a second passage in the original answer and create another.
5. Highlight text inside a child answer and branch again.
6. Move cards, pan, and zoom.
7. Confirm every connector and highlight still references the correct source.
8. Verify keyboard behavior, dismissal, focus, and reduced motion.

## V1 completion criteria

V1 is complete when a desktop user can:

- Start from a centered input on an infinite canvas.
- Receive a hardcoded answer.
- Select text in any answer.
- Create an independent follow-up from each selection.
- Receive a new hardcoded answer for every follow-up.
- Repeat the process recursively.
- Pan, zoom, and reposition cards without breaking selection.
- Visually understand exactly which passage produced each branch.

Deferred intentionally: real LLM calls, authentication, server persistence, collaboration, semantic zoom, minimap, search, branch merging, and automatic large-graph layout.