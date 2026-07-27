import { beforeEach, describe, expect, it } from "vitest";

import type { SelectionAnchor, ViewportRect } from "@/domain/graph/types";
import { useWorkspaceStore } from "@/store/workspace-store";

const ANCHOR_RECT: ViewportRect = {
  top: 100,
  right: 260,
  bottom: 124,
  left: 120,
  width: 140,
  height: 24,
  x: 120,
  y: 100,
};

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
});

describe("workspace store", () => {
  it("creates a complete question and hardcoded answer pair", async () => {
    const turnId = await useWorkspaceStore
      .getState()
      .askRoot("How should ideas branch?");
    const state = useWorkspaceStore.getState();

    expect(turnId).toBeTruthy();
    expect(state.turnOrder).toEqual([turnId]);

    const turn = state.turns[turnId!];
    expect(state.messages[turn.questionId].content).toBe(
      "How should ideas branch?",
    );
    expect(state.messages[turn.responseId].status).toBe("complete");
    expect(state.messages[turn.responseId].content).toContain(
      "Complex ideas rarely move in a straight line",
    );
  });

  it("creates independent recursive branches with anchored relationships", async () => {
    const rootTurnId = await useWorkspaceStore
      .getState()
      .askRoot("Explain branching conversations.");
    const rootState = useWorkspaceStore.getState();
    const rootTurn = rootState.turns[rootTurnId!];
    const rootResponse = rootState.messages[rootTurn.responseId];
    const quote = "local context anchor";
    const startOffset = rootResponse.content.indexOf(quote);
    const anchor: SelectionAnchor = {
      sourceResponseId: rootResponse.id,
      startOffset,
      endOffset: startOffset + quote.length,
      exactQuote: quote,
    };

    useWorkspaceStore
      .getState()
      .openBranchDraft(rootTurn.id, anchor, ANCHOR_RECT);
    useWorkspaceStore
      .getState()
      .updateBranchQuestion("Why is a local anchor useful?");
    const childTurnId = await useWorkspaceStore
      .getState()
      .submitBranchDraft();

    let state = useWorkspaceStore.getState();
    expect(state.turnOrder).toHaveLength(2);
    const branch = Object.values(state.relationships).find(
      (relationship) =>
        relationship.kind === "branch_from" &&
        relationship.targetMessageId ===
          state.turns[childTurnId!].questionId,
    );
    expect(branch?.anchor).toEqual(anchor);

    const childTurn = state.turns[childTurnId!];
    const childResponse = state.messages[childTurn.responseId];
    expect(childResponse.content).toContain(
      'You branched from “local context anchor”',
    );
    const recursiveQuote = "compact statement of intent";
    const recursiveStart = childResponse.content.indexOf(recursiveQuote);

    useWorkspaceStore.getState().openBranchDraft(
      childTurn.id,
      {
        sourceResponseId: childResponse.id,
        startOffset: recursiveStart,
        endOffset: recursiveStart + recursiveQuote.length,
        exactQuote: recursiveQuote,
      },
      ANCHOR_RECT,
    );
    useWorkspaceStore
      .getState()
      .updateBranchQuestion("Take that idea one level deeper.");
    await useWorkspaceStore.getState().submitBranchDraft();

    state = useWorkspaceStore.getState();
    expect(state.turnOrder).toHaveLength(3);
    expect(
      Object.values(state.relationships).filter(
        (relationship) => relationship.kind === "branch_from",
      ),
    ).toHaveLength(2);
  });

  it("creates, toggles, labels, and deletes directional node connections", async () => {
    const rootTurnId = await useWorkspaceStore
      .getState()
      .askRoot("Connect these ideas.");
    const rootState = useWorkspaceStore.getState();
    const rootTurn = rootState.turns[rootTurnId!];
    const rootResponse = rootState.messages[rootTurn.responseId];
    const quote = "local context anchor";
    const startOffset = rootResponse.content.indexOf(quote);

    useWorkspaceStore.getState().openBranchDraft(
      rootTurn.id,
      {
        sourceResponseId: rootResponse.id,
        startOffset,
        endOffset: startOffset + quote.length,
        exactQuote: quote,
      },
      ANCHOR_RECT,
    );
    useWorkspaceStore
      .getState()
      .updateBranchQuestion("What does this connect to?");
    const childTurnId = await useWorkspaceStore
      .getState()
      .submitBranchDraft();

    const store = useWorkspaceStore.getState();
    const connectionId = store.createNodeConnection(
      rootTurn.id,
      childTurnId!,
      { side: "bottom", offset: 0.72 },
      { side: "top", offset: 0.31 },
    );
    expect(connectionId).toBeTruthy();
    expect(
      store.createNodeConnection(rootTurn.id, childTurnId!),
    ).toBeNull();
    expect(store.createNodeConnection(rootTurn.id, rootTurn.id)).toBeNull();

    useWorkspaceStore
      .getState()
      .updateNodeConnectionLabel(connectionId!, "  supports   this  ");
    useWorkspaceStore.getState().toggleNodeConnection(connectionId!);

    let connection = useWorkspaceStore.getState().connections[connectionId!];
    expect(connection.sourceAnchor).toEqual({
      side: "bottom",
      offset: 0.72,
    });
    expect(connection.targetAnchor).toEqual({
      side: "top",
      offset: 0.31,
    });
    expect(connection.label).toBe("supports this");
    expect(connection.contextActive).toBe(true);

    useWorkspaceStore.getState().deleteNodeConnection(connectionId!);
    connection = useWorkspaceStore.getState().connections[connectionId!];
    expect(connection).toBeUndefined();
  });
});
