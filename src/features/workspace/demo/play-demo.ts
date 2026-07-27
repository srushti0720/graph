import {
  DEMO_SCENARIO,
  DEMO_SEQUENCE,
} from "@/adapters/answers/demo-scenario";
import { replayDelay, replayScale } from "@/application/replay-timing";
import { rangeToSelectionAnchor } from "@/domain/graph/selection";
import type { ViewportRect } from "@/domain/graph/types";
import { useDemoStore } from "@/features/workspace/demo/demo-store";
import { useWorkspaceStore } from "@/store/workspace-store";

const TYPE_MS = 26;
const BEAT_MS = 420;
/** Long enough for the camera's 260ms fitView to finish before measuring. */
const SETTLE_MS = 640;
const READ_MS = 900;

const pause = replayDelay;

async function waitFor<T>(
  read: () => T | null | undefined,
  timeoutMs = 1200,
): Promise<T | null> {
  // Polls on real time, not replay time, so a zeroed replay speed does not turn
  // this into a busy loop.
  const deadline = Date.now() + timeoutMs * replayScale();

  while (Date.now() < deadline) {
    const value = read();
    if (value) {
      return value;
    }
    await new Promise((resolve) => globalThis.setTimeout(resolve, 60));
  }

  return read() ?? null;
}

function toViewportRect(rect: DOMRect): ViewportRect {
  return {
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    x: rect.x,
    y: rect.y,
  };
}

const EMPTY_RECT: ViewportRect = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  width: 0,
  height: 0,
  x: 0,
  y: 0,
};

/**
 * Offsets straight from the stored answer, for when the card has not painted
 * yet. The branch is still anchored correctly; only the popover's position is
 * approximate.
 */
function anchorFromContent(
  responseId: string,
  content: string,
  passage: string,
) {
  const startOffset = content.indexOf(passage);
  if (startOffset < 0) {
    return null;
  }

  return {
    sourceResponseId: responseId,
    startOffset,
    endOffset: startOffset + passage.length,
    exactQuote: passage,
  };
}

/**
 * Builds a DOM range over `passage` inside the rendered answer, so the demo goes
 * through the same anchor path as a real text selection rather than fabricating
 * offsets.
 */
function rangeForPassage(
  container: HTMLElement,
  passage: string,
): Range | null {
  const content = container.textContent ?? "";
  const start = content.indexOf(passage);
  if (start < 0) {
    return null;
  }

  const end = start + passage.length;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let cursor = 0;
  let startNode: Node | null = null;
  let endNode: Node | null = null;
  let startOffset = 0;
  let endOffset = 0;

  while (walker.nextNode()) {
    const node = walker.currentNode;
    const length = node.textContent?.length ?? 0;

    if (!startNode && start >= cursor && start < cursor + length) {
      startNode = node;
      startOffset = start - cursor;
    }
    if (!endNode && end > cursor && end <= cursor + length) {
      endNode = node;
      endOffset = end - cursor;
    }

    cursor += length;
  }

  if (!startNode || !endNode) {
    return null;
  }

  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}

/** Fallback card height, used only if the card has not painted yet. */
const ASSUMED_CARD_HEIGHT = 760;
const CARD_GAP = 90;
const DRAG_STEPS = 24;
const DRAG_STEP_MS = 16;

/**
 * Slides a card down until it clears the full height of another, the way a
 * presenter would drag it aside to make a connector readable.
 */
async function dragTurnBelow(
  turnId: string,
  referenceTurnId: string,
): Promise<void> {
  const state = useWorkspaceStore.getState();
  const turn = state.turns[turnId];
  const reference = state.turns[referenceTurnId];
  if (!turn || !reference) {
    return;
  }

  // offsetHeight is layout height, so the canvas zoom does not distort it.
  const referenceCard = document.querySelector<HTMLElement>(
    `[data-turn-id="${referenceTurnId}"]`,
  );
  const height = referenceCard?.offsetHeight || ASSUMED_CARD_HEIGHT;
  const targetY = reference.position.y + height + CARD_GAP;
  const startY = turn.position.y;
  if (targetY <= startY) {
    return;
  }

  for (let step = 1; step <= DRAG_STEPS; step += 1) {
    const progress = step / DRAG_STEPS;
    const eased = 1 - Math.pow(1 - progress, 3);
    useWorkspaceStore.getState().moveTurn(turnId, {
      x: turn.position.x,
      y: startY + (targetY - startY) * eased,
    });
    await pause(DRAG_STEP_MS);
  }
}

async function typeRootQuestion(question: string): Promise<void> {
  const { setTypedRootQuestion } = useDemoStore.getState();
  for (let index = 1; index <= question.length; index += 1) {
    setTypedRootQuestion(question.slice(0, index));
    await pause(TYPE_MS);
  }
}

async function typeBranchQuestion(question: string): Promise<void> {
  const { updateBranchQuestion } = useWorkspaceStore.getState();
  for (let index = 1; index <= question.length; index += 1) {
    updateBranchQuestion(question.slice(0, index));
    await pause(TYPE_MS);
  }
}

async function openDraftOnPassage(
  sourceTurnId: string,
  passage: string,
): Promise<boolean> {
  const state = useWorkspaceStore.getState();
  const turn = state.turns[sourceTurnId];
  const response = turn ? state.messages[turn.responseId] : undefined;
  if (!turn || !response) {
    return false;
  }

  const container = await waitFor(() =>
    document.querySelector<HTMLElement>(
      `[data-response-id="${response.id}"]`,
    ),
  );

  // Let the camera settle so the popover anchors where the phrase actually is.
  await pause(SETTLE_MS);

  const range = container ? rangeForPassage(container, passage) : null;
  const anchor =
    container && range
      ? rangeToSelectionAnchor(container, range, response.id, response.content)
      : anchorFromContent(response.id, response.content, passage);

  if (!anchor) {
    return false;
  }

  const rect = range
    ? toViewportRect(range.getBoundingClientRect())
    : EMPTY_RECT;
  range?.detach?.();

  useWorkspaceStore.getState().openBranchDraft(sourceTurnId, anchor, rect);
  return Boolean(useWorkspaceStore.getState().branchDraft);
}

/**
 * Replays the recorded conversation end to end: the opening question, two
 * follow-ups branched from different passages of its answer, a manual connection
 * between them, and a follow-up branched from one of those follow-ups.
 */
export async function playDemo(): Promise<void> {
  const demo = useDemoStore.getState();
  if (demo.running) {
    return;
  }

  demo.start();
  let completed = false;

  try {
    useWorkspaceStore.getState().resetWorkspace();
    await pause(BEAT_MS);

    // Scenario index -> the turn id it created.
    const turnIds = new Map<number, string>();

    for (const step of DEMO_SEQUENCE) {
      if (step.kind === "move") {
        const target = turnIds.get(step.turn);
        const reference = turnIds.get(step.below);
        if (!target || !reference) {
          return;
        }

        await pause(READ_MS);
        await dragTurnBelow(target, reference);
        continue;
      }

      if (step.kind === "connect") {
        const source = turnIds.get(step.from);
        const target = turnIds.get(step.to);
        if (!source || !target) {
          return;
        }

        await pause(READ_MS);
        const store = useWorkspaceStore.getState();
        const connectionId = store.createNodeConnection(source, target);
        if (connectionId) {
          store.updateNodeConnectionLabel(connectionId, step.label);
          store.toggleNodeConnection(connectionId);
        }
        continue;
      }

      const recorded = DEMO_SCENARIO[step.turn];
      if (!recorded) {
        return;
      }

      if (step.kind === "root") {
        await typeRootQuestion(recorded.question);
        await pause(BEAT_MS);
        const turnId = await useWorkspaceStore
          .getState()
          .askRoot(recorded.question);
        useDemoStore.getState().setTypedRootQuestion(null);
        if (!turnId) {
          return;
        }
        turnIds.set(step.turn, turnId);
        continue;
      }

      const sourceTurnId = turnIds.get(step.from);
      if (!sourceTurnId || !recorded.branchedFrom) {
        return;
      }

      await pause(READ_MS);
      const opened = await openDraftOnPassage(
        sourceTurnId,
        recorded.branchedFrom,
      );
      if (!opened) {
        return;
      }

      await pause(BEAT_MS);
      await typeBranchQuestion(recorded.question);
      await pause(BEAT_MS);

      const turnId = await useWorkspaceStore.getState().submitBranchDraft();
      if (!turnId) {
        return;
      }
      turnIds.set(step.turn, turnId);
    }

    completed = true;
  } finally {
    useWorkspaceStore.getState().cancelBranchDraft();
    // Hold the finished canvas rather than snapping back to the start screen.
    const demoStore = useDemoStore.getState();
    if (completed) {
      demoStore.finish();
    } else {
      demoStore.reset();
    }
  }
}
