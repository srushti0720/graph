import { getAnswerProvider } from "@/application/answer-provider-registry";
import { createId } from "@/domain/graph/id";
import { placeChild } from "@/domain/graph/layout";
import { buildAnswerContext } from "@/domain/graph/context";
import type {
  BranchDraft,
  CanvasPosition,
  GraphSnapshot,
  Message,
  NodeConnection,
  NodeConnectionAnchor,
  Relationship,
  SelectionAnchor,
  Turn,
  ViewportRect,
} from "@/domain/graph/types";
import { create } from "zustand";

interface BuiltTurn {
  question: Message;
  response: Message;
  responseRelationship: Relationship;
  turn: Turn;
}

/**
 * Streaming deltas are buffered for this long before being committed. Every
 * commit re-renders the canvas, so writing once per token would stutter on a
 * graph of any size.
 */
const STREAM_FLUSH_MS = 50;

interface WorkspaceActions {
  askRoot: (question: string) => Promise<string | null>;
  appendResponseChunk: (responseId: string, delta: string) => void;
  openBranchDraft: (
    sourceTurnId: string,
    anchor: SelectionAnchor,
    anchorRect: ViewportRect,
  ) => void;
  updateBranchQuestion: (question: string) => void;
  cancelBranchDraft: () => void;
  submitBranchDraft: () => Promise<string | null>;
  createNodeConnection: (
    sourceTurnId: string,
    targetTurnId: string,
    sourceAnchor?: NodeConnectionAnchor,
    targetAnchor?: NodeConnectionAnchor,
  ) => string | null;
  toggleNodeConnection: (connectionId: string) => void;
  updateNodeConnectionLabel: (
    connectionId: string,
    label: string,
  ) => void;
  deleteNodeConnection: (connectionId: string) => void;
  deleteTurn: (turnId: string) => void;
  moveTurn: (turnId: string, position: CanvasPosition) => void;
  resetWorkspace: () => void;
}

export interface WorkspaceState extends GraphSnapshot, WorkspaceActions {
  branchDraft: BranchDraft | null;
  lastCreatedTurnId: string | null;
  nextAccentIndex: number;
}

const EMPTY_GRAPH: GraphSnapshot = {
  messages: {},
  relationships: {},
  connections: {},
  turns: {},
  turnOrder: [],
};

function buildTurn(
  questionContent: string,
  position: CanvasPosition,
  depth: number,
): BuiltTurn {
  const createdAt = Date.now();
  const question: Message = {
    id: createId("question"),
    role: "user",
    content: questionContent,
    status: "complete",
    createdAt,
  };
  const response: Message = {
    id: createId("response"),
    role: "assistant",
    content: "",
    status: "generating",
    createdAt: createdAt + 1,
  };
  const responseRelationship: Relationship = {
    id: createId("relationship"),
    sourceMessageId: question.id,
    targetMessageId: response.id,
    kind: "response_to",
  };
  const turn: Turn = {
    id: createId("turn"),
    questionId: question.id,
    responseId: response.id,
    position,
    depth,
    createdAt,
  };

  return { question, response, responseRelationship, turn };
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "This answer could not be generated.";
}

function mergeConnectionLabels(
  incoming: NodeConnection,
  outgoing: NodeConnection,
): string | undefined {
  const labels = [incoming.label, outgoing.label].filter(
    (label): label is string => Boolean(label),
  );
  const uniqueLabels = [...new Set(labels)];
  return uniqueLabels.length > 0 ? uniqueLabels.join(" → ") : undefined;
}

function recalculateTurnDepths(
  turns: Record<string, Turn>,
  relationships: Record<string, Relationship>,
): Record<string, Turn> {
  const turnByQuestionId = new Map(
    Object.values(turns).map((turn) => [turn.questionId, turn]),
  );
  const turnByResponseId = new Map(
    Object.values(turns).map((turn) => [turn.responseId, turn]),
  );
  const parentByTurnId = new Map<string, string>();

  for (const relationship of Object.values(relationships)) {
    if (relationship.kind !== "branch_from") {
      continue;
    }

    const child = turnByQuestionId.get(relationship.targetMessageId);
    const parent = turnByResponseId.get(relationship.sourceMessageId);
    if (child && parent && child.id !== parent.id) {
      parentByTurnId.set(child.id, parent.id);
    }
  }

  const depthCache = new Map<string, number>();
  function resolveDepth(turnId: string, path = new Set<string>()): number {
    const cached = depthCache.get(turnId);
    if (cached !== undefined) {
      return cached;
    }

    const parentId = parentByTurnId.get(turnId);
    if (!parentId || path.has(turnId)) {
      depthCache.set(turnId, 0);
      return 0;
    }

    const nextPath = new Set(path);
    nextPath.add(turnId);
    const depth = resolveDepth(parentId, nextPath) + 1;
    depthCache.set(turnId, depth);
    return depth;
  }

  return Object.fromEntries(
    Object.values(turns).map((turn) => [
      turn.id,
      { ...turn, depth: resolveDepth(turn.id) },
    ]),
  );
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => {
  /**
   * Streams one answer into `responseId`, then settles the message as either
   * `complete` or `error`. Shared by the root question and every branch.
   */
  async function runGeneration(
    responseId: string,
    turnId: string,
    linkedSourceTurnId: string,
  ): Promise<void> {
    let pending = "";
    let flushHandle: ReturnType<typeof setTimeout> | null = null;

    function flush() {
      flushHandle = null;
      if (!pending) {
        return;
      }

      const delta = pending;
      pending = "";
      get().appendResponseChunk(responseId, delta);
    }

    function discardPendingFlush() {
      if (flushHandle !== null) {
        globalThis.clearTimeout(flushHandle);
        flushHandle = null;
      }
      pending = "";
    }

    function settle(content: string, status: "complete" | "error") {
      // Write text and status together so the card never exposes finished
      // content while still reporting `generating`.
      discardPendingFlush();
      set((state) => {
        const message = state.messages[responseId];
        if (!message) {
          return state;
        }

        return {
          messages: {
            ...state.messages,
            [responseId]: { ...message, content, status },
          },
        };
      });
    }

    try {
      const context = buildAnswerContext(get(), turnId, linkedSourceTurnId);
      if (!context) {
        throw new Error("The answer context could not be built.");
      }

      const provider = await getAnswerProvider();
      const content = await provider.generate({ context }, (delta) => {
        pending += delta;
        flushHandle ??= globalThis.setTimeout(flush, STREAM_FLUSH_MS);
      });

      settle(content, "complete");
    } catch (error) {
      settle(errorMessage(error), "error");
    }
  }

  return {
    ...EMPTY_GRAPH,
    branchDraft: null,
    lastCreatedTurnId: null,
    nextAccentIndex: 0,

    askRoot: async (question) => {
      const cleanedQuestion = question.trim();
      if (!cleanedQuestion || get().turnOrder.length > 0) {
        return null;
      }

      const built = buildTurn(cleanedQuestion, { x: 0, y: 0 }, 0);

      set((state) => ({
        messages: {
          ...state.messages,
          [built.question.id]: built.question,
          [built.response.id]: built.response,
        },
        relationships: {
          ...state.relationships,
          [built.responseRelationship.id]: built.responseRelationship,
        },
        turns: { ...state.turns, [built.turn.id]: built.turn },
        turnOrder: [...state.turnOrder, built.turn.id],
        lastCreatedTurnId: built.turn.id,
      }));

      await runGeneration(built.response.id, built.turn.id, built.turn.id);
      return built.turn.id;
    },

    appendResponseChunk: (responseId, delta) => {
      set((state) => {
        const message = state.messages[responseId];
        // A late flush must not reopen a message that already settled.
        if (!message || message.status !== "generating" || !delta) {
          return state;
        }

        return {
          messages: {
            ...state.messages,
            [responseId]: { ...message, content: message.content + delta },
          },
        };
      });
    },

    openBranchDraft: (sourceTurnId, anchor, anchorRect) => {
      const sourceTurn = get().turns[sourceTurnId];
      const response = sourceTurn
        ? get().messages[sourceTurn.responseId]
        : undefined;

      if (!sourceTurn || response?.status !== "complete") {
        return;
      }

      set((state) => ({
        branchDraft: {
          id: createId("draft"),
          sourceTurnId,
          anchor,
          anchorRect,
          question: "",
          accentIndex: state.nextAccentIndex,
        },
        nextAccentIndex: state.nextAccentIndex + 1,
      }));
    },

    updateBranchQuestion: (question) => {
      set((state) => ({
        branchDraft: state.branchDraft
          ? { ...state.branchDraft, question }
          : null,
      }));
    },

    cancelBranchDraft: () => {
      set({ branchDraft: null });
    },

    submitBranchDraft: async () => {
      const state = get();
      const draft = state.branchDraft;
      const cleanedQuestion = draft?.question.trim() ?? "";

      if (!draft || !cleanedQuestion) {
        return null;
      }

      const sourceTurn = state.turns[draft.sourceTurnId];
      if (!sourceTurn) {
        set({ branchDraft: null });
        return null;
      }

      const built = buildTurn(
        cleanedQuestion,
        placeChild(sourceTurn, Object.values(state.turns)),
        sourceTurn.depth + 1,
      );
      const branchRelationship: Relationship = {
        id: createId("relationship"),
        sourceMessageId: sourceTurn.responseId,
        targetMessageId: built.question.id,
        kind: "branch_from",
        anchor: draft.anchor,
        accentIndex: draft.accentIndex,
      };

      set((current) => ({
        messages: {
          ...current.messages,
          [built.question.id]: built.question,
          [built.response.id]: built.response,
        },
        relationships: {
          ...current.relationships,
          [built.responseRelationship.id]: built.responseRelationship,
          [branchRelationship.id]: branchRelationship,
        },
        turns: { ...current.turns, [built.turn.id]: built.turn },
        turnOrder: [...current.turnOrder, built.turn.id],
        branchDraft: null,
        lastCreatedTurnId: built.turn.id,
      }));

      await runGeneration(built.response.id, built.turn.id, sourceTurn.id);
      return built.turn.id;
    },

    createNodeConnection: (
      sourceTurnId,
      targetTurnId,
      sourceAnchor,
      targetAnchor,
    ) => {
      const state = get();
      if (
        sourceTurnId === targetTurnId ||
        !state.turns[sourceTurnId] ||
        !state.turns[targetTurnId] ||
        Object.values(state.connections).some(
          (connection) =>
            connection.sourceTurnId === sourceTurnId &&
            connection.targetTurnId === targetTurnId,
        )
      ) {
        return null;
      }

      const connection: NodeConnection = {
        id: createId("connection"),
        sourceTurnId,
        targetTurnId,
        sourceAnchor,
        targetAnchor,
        contextActive: false,
        createdAt: Date.now(),
      };

      set((current) => ({
        connections: {
          ...current.connections,
          [connection.id]: connection,
        },
      }));
      return connection.id;
    },

    toggleNodeConnection: (connectionId) => {
      set((state) => {
        const connection = state.connections[connectionId];
        if (!connection) {
          return state;
        }

        return {
          connections: {
            ...state.connections,
            [connectionId]: {
              ...connection,
              contextActive: !connection.contextActive,
            },
          },
        };
      });
    },

    updateNodeConnectionLabel: (connectionId, label) => {
      const cleanedLabel = label.replace(/\s+/g, " ").trim().slice(0, 80);
      set((state) => {
        const connection = state.connections[connectionId];
        if (!connection) {
          return state;
        }

        const updated = { ...connection };
        if (cleanedLabel) {
          updated.label = cleanedLabel;
        } else {
          delete updated.label;
        }

        return {
          connections: {
            ...state.connections,
            [connectionId]: updated,
          },
        };
      });
    },

    deleteNodeConnection: (connectionId) => {
      set((state) => {
        if (!state.connections[connectionId]) {
          return state;
        }

        const connections = { ...state.connections };
        delete connections[connectionId];
        return { connections };
      });
    },

    deleteTurn: (turnId) => {
      set((state) => {
        const deletedTurn = state.turns[turnId];
        if (!deletedTurn) {
          return state;
        }

        const incomingBranch = Object.values(state.relationships).find(
          (relationship) =>
            relationship.kind === "branch_from" &&
            relationship.targetMessageId === deletedTurn.questionId,
        );
        const parentTurn = incomingBranch
          ? Object.values(state.turns).find(
              (turn) => turn.responseId === incomingBranch.sourceMessageId,
            )
          : undefined;

        const relationships: Record<string, Relationship> = {};
        for (const relationship of Object.values(state.relationships)) {
          if (
            relationship.sourceMessageId === deletedTurn.questionId ||
            relationship.targetMessageId === deletedTurn.responseId ||
            relationship.targetMessageId === deletedTurn.questionId
          ) {
            continue;
          }

          if (
            relationship.kind === "branch_from" &&
            relationship.sourceMessageId === deletedTurn.responseId
          ) {
            if (!parentTurn) {
              continue;
            }

            const mergedRelationship: Relationship = {
              ...relationship,
              sourceMessageId: parentTurn.responseId,
            };
            if (incomingBranch?.anchor) {
              mergedRelationship.anchor = incomingBranch.anchor;
            } else {
              delete mergedRelationship.anchor;
            }
            relationships[mergedRelationship.id] = mergedRelationship;
            continue;
          }

          if (relationship.sourceMessageId === deletedTurn.responseId) {
            continue;
          }

          relationships[relationship.id] = relationship;
        }

        const incomingConnections = Object.values(state.connections).filter(
          (connection) => connection.targetTurnId === turnId,
        );
        const outgoingConnections = Object.values(state.connections).filter(
          (connection) => connection.sourceTurnId === turnId,
        );
        const connections = Object.fromEntries(
          Object.values(state.connections)
            .filter(
              (connection) =>
                connection.sourceTurnId !== turnId &&
                connection.targetTurnId !== turnId,
            )
            .map((connection) => [connection.id, connection]),
        );
        const connectionByPair = new Map(
          Object.values(connections).map((connection) => [
            `${connection.sourceTurnId}:${connection.targetTurnId}`,
            connection,
          ]),
        );

        for (const incoming of incomingConnections) {
          for (const outgoing of outgoingConnections) {
            const sourceTurnId = incoming.sourceTurnId;
            const targetTurnId = outgoing.targetTurnId;
            if (
              sourceTurnId === targetTurnId ||
              sourceTurnId === turnId ||
              targetTurnId === turnId ||
              !state.turns[sourceTurnId] ||
              !state.turns[targetTurnId]
            ) {
              continue;
            }

            const pairKey = `${sourceTurnId}:${targetTurnId}`;
            const existing = connectionByPair.get(pairKey);
            const mergedLabel = mergeConnectionLabels(incoming, outgoing);
            const contextActive =
              incoming.contextActive && outgoing.contextActive;

            if (existing) {
              const updated: NodeConnection = {
                ...existing,
                contextActive: existing.contextActive || contextActive,
                ...(existing.label || !mergedLabel
                  ? {}
                  : { label: mergedLabel }),
              };
              connections[updated.id] = updated;
              connectionByPair.set(pairKey, updated);
              continue;
            }

            const mergedConnection: NodeConnection = {
              id: createId("connection"),
              sourceTurnId,
              targetTurnId,
              sourceAnchor: incoming.sourceAnchor,
              targetAnchor: outgoing.targetAnchor,
              ...(mergedLabel ? { label: mergedLabel } : {}),
              contextActive,
              createdAt: Date.now(),
            };
            connections[mergedConnection.id] = mergedConnection;
            connectionByPair.set(pairKey, mergedConnection);
          }
        }

        const messages = { ...state.messages };
        delete messages[deletedTurn.questionId];
        delete messages[deletedTurn.responseId];

        const turns = { ...state.turns };
        delete turns[turnId];
        const turnOrder = state.turnOrder.filter((id) => id !== turnId);

        return {
          messages,
          relationships,
          connections,
          turns: recalculateTurnDepths(turns, relationships),
          turnOrder,
          branchDraft:
            state.branchDraft?.sourceTurnId === turnId
              ? null
              : state.branchDraft,
          lastCreatedTurnId:
            state.lastCreatedTurnId === turnId
              ? (turnOrder.at(-1) ?? null)
              : state.lastCreatedTurnId,
        };
      });
    },

    moveTurn: (turnId, position) => {
      set((state) => {
        const turn = state.turns[turnId];
        if (!turn) {
          return state;
        }

        return {
          turns: {
            ...state.turns,
            [turnId]: { ...turn, position },
          },
        };
      });
    },

    resetWorkspace: () => {
      set({
        ...EMPTY_GRAPH,
        branchDraft: null,
        lastCreatedTurnId: null,
        nextAccentIndex: 0,
      });
    },
  };
});
