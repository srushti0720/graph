import { beforeEach, describe, expect, it } from "vitest";

import { hardcodedAnswerProvider } from "@/adapters/answers/hardcoded-answer-provider";
import { setAnswerProvider } from "@/application/answer-provider-registry";
import { buildAnswerContext } from "@/domain/graph/context";
import type { SelectionAnchor, ViewportRect } from "@/domain/graph/types";
import { useWorkspaceStore } from "@/store/workspace-store";

/** Comfortably longer than the store's 50ms delta flush window. */
const STREAM_FLUSH_WAIT_MS = 80;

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
  // Pin the provider so these assertions never depend on whether a model
  // backend happens to be reachable from the machine running the tests.
  setAnswerProvider(hardcodedAnswerProvider);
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

  it("commits streamed deltas in order while the answer is still generating", async () => {
    setAnswerProvider({
      id: "ollama",
      isAvailable: async () => true,
      generate: async (_request, onDelta) => {
        for (const part of ["One. ", "Two. ", "Three."]) {
          onDelta(part);
          await new Promise((resolve) =>
            globalThis.setTimeout(resolve, STREAM_FLUSH_WAIT_MS),
          );
        }
        return "One. Two. Three.";
      },
    });

    const observed: string[] = [];
    const unsubscribe = useWorkspaceStore.subscribe((state) => {
      const turn = Object.values(state.turns)[0];
      const response = turn ? state.messages[turn.responseId] : undefined;
      if (response) {
        observed.push(`${response.status}|${response.content}`);
      }
    });

    const turnId = await useWorkspaceStore.getState().askRoot("Stream this.");
    unsubscribe();

    const turn = useWorkspaceStore.getState().turns[turnId!];
    const response = useWorkspaceStore.getState().messages[turn.responseId];
    expect(response.content).toBe("One. Two. Three.");
    expect(response.status).toBe("complete");

    // Partial text must be readable before the answer settles.
    expect(observed).toContain("generating|One. ");
    expect(observed.at(-1)).toBe("complete|One. Two. Three.");
  });

  it("marks the response as an error when the provider fails", async () => {
    setAnswerProvider({
      id: "remote",
      isAvailable: async () => true,
      generate: async () => {
        throw new Error("The model service could not be reached.");
      },
    });

    const turnId = await useWorkspaceStore.getState().askRoot("Fail this.");
    const state = useWorkspaceStore.getState();
    const response = state.messages[state.turns[turnId!].responseId];

    expect(response.status).toBe("error");
    expect(response.content).toBe("The model service could not be reached.");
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

  it("deletes a turn by merging its branch context and manual connections", async () => {
    const rootTurnId = await useWorkspaceStore
      .getState()
      .askRoot("Build a chain that can be merged.");
    const rootTurn = useWorkspaceStore.getState().turns[rootTurnId!];
    const rootResponse =
      useWorkspaceStore.getState().messages[rootTurn.responseId];
    const rootQuote = "local context anchor";
    const rootStart = rootResponse.content.indexOf(rootQuote);

    useWorkspaceStore.getState().openBranchDraft(
      rootTurn.id,
      {
        sourceResponseId: rootResponse.id,
        startOffset: rootStart,
        endOffset: rootStart + rootQuote.length,
        exactQuote: rootQuote,
      },
      ANCHOR_RECT,
    );
    useWorkspaceStore
      .getState()
      .updateBranchQuestion("This middle card will be deleted.");
    const middleTurnId = await useWorkspaceStore
      .getState()
      .submitBranchDraft();
    const middleTurn =
      useWorkspaceStore.getState().turns[middleTurnId!];
    const middleResponse =
      useWorkspaceStore.getState().messages[middleTurn.responseId];
    const middleQuote = "compact statement of intent";
    const middleStart = middleResponse.content.indexOf(middleQuote);

    useWorkspaceStore.getState().openBranchDraft(
      middleTurn.id,
      {
        sourceResponseId: middleResponse.id,
        startOffset: middleStart,
        endOffset: middleStart + middleQuote.length,
        exactQuote: middleQuote,
      },
      ANCHOR_RECT,
    );
    useWorkspaceStore
      .getState()
      .updateBranchQuestion("Keep this descendant.");
    const leafTurnId = await useWorkspaceStore
      .getState()
      .submitBranchDraft();

    const incomingConnectionId = useWorkspaceStore
      .getState()
      .createNodeConnection(rootTurn.id, middleTurn.id);
    const outgoingConnectionId = useWorkspaceStore
      .getState()
      .createNodeConnection(middleTurn.id, leafTurnId!);
    useWorkspaceStore
      .getState()
      .updateNodeConnectionLabel(incomingConnectionId!, "supports");
    useWorkspaceStore
      .getState()
      .updateNodeConnectionLabel(outgoingConnectionId!, "extends");
    useWorkspaceStore
      .getState()
      .toggleNodeConnection(incomingConnectionId!);
    useWorkspaceStore
      .getState()
      .toggleNodeConnection(outgoingConnectionId!);

    useWorkspaceStore.getState().deleteTurn(middleTurn.id);

    const state = useWorkspaceStore.getState();
    const leafTurn = state.turns[leafTurnId!];
    expect(state.turnOrder).toEqual([rootTurn.id, leafTurn.id]);
    expect(state.turns[middleTurn.id]).toBeUndefined();
    expect(state.messages[middleTurn.questionId]).toBeUndefined();
    expect(state.messages[middleTurn.responseId]).toBeUndefined();
    expect(leafTurn.depth).toBe(1);

    const mergedBranch = Object.values(state.relationships).find(
      (relationship) =>
        relationship.kind === "branch_from" &&
        relationship.targetMessageId === leafTurn.questionId,
    );
    expect(mergedBranch?.sourceMessageId).toBe(rootTurn.responseId);
    expect(mergedBranch?.anchor?.exactQuote).toBe(rootQuote);

    const mergedConnections = Object.values(state.connections);
    expect(mergedConnections).toHaveLength(1);
    expect(mergedConnections[0]).toMatchObject({
      sourceTurnId: rootTurn.id,
      targetTurnId: leafTurn.id,
      label: "supports → extends",
      contextActive: true,
    });

    const mergedContext = buildAnswerContext(state, leafTurn.id);
    expect(mergedContext?.ancestors.map((ancestor) => ancestor.turnId)).toEqual(
      [rootTurn.id],
    );
    expect(mergedContext?.branchOrigin?.selectedPassage).toBe(rootQuote);
    expect(
      buildAnswerContext(state, rootTurn.id)?.linkedContext.turns.map(
        (turn) => turn.turnId,
      ),
    ).toEqual([leafTurn.id]);
  });

  it("promotes branch children to roots when the origin card is deleted", async () => {
    const rootTurnId = await useWorkspaceStore
      .getState()
      .askRoot("Delete this origin.");
    const rootTurn = useWorkspaceStore.getState().turns[rootTurnId!];
    const response =
      useWorkspaceStore.getState().messages[rootTurn.responseId];
    const quote = "local context anchor";
    const startOffset = response.content.indexOf(quote);

    useWorkspaceStore.getState().openBranchDraft(
      rootTurn.id,
      {
        sourceResponseId: response.id,
        startOffset,
        endOffset: startOffset + quote.length,
        exactQuote: quote,
      },
      ANCHOR_RECT,
    );
    useWorkspaceStore
      .getState()
      .updateBranchQuestion("Become a new root.");
    const childTurnId = await useWorkspaceStore
      .getState()
      .submitBranchDraft();

    useWorkspaceStore.getState().deleteTurn(rootTurn.id);

    const state = useWorkspaceStore.getState();
    expect(state.turnOrder).toEqual([childTurnId]);
    expect(state.turns[childTurnId!].depth).toBe(0);
    expect(
      Object.values(state.relationships).filter(
        (relationship) => relationship.kind === "branch_from",
      ),
    ).toHaveLength(0);
    expect(buildAnswerContext(state, childTurnId!)?.ancestors).toEqual([]);
  });
});
