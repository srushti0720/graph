import { hardcodedAnswerProvider } from "@/adapters/answers/hardcoded-answer-provider";
import { createId } from "@/domain/graph/id";
import { placeChild } from "@/domain/graph/layout";
import { buildAnswerContext } from "@/domain/graph/context";
import type {
  BranchDraft,
  CanvasPosition,
  GraphSnapshot,
  Message,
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

interface WorkspaceActions {
  askRoot: (question: string) => Promise<string | null>;
  openBranchDraft: (
    sourceTurnId: string,
    anchor: SelectionAnchor,
    anchorRect: ViewportRect,
  ) => void;
  updateBranchQuestion: (question: string) => void;
  cancelBranchDraft: () => void;
  submitBranchDraft: () => Promise<string | null>;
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
    : "The hardcoded response could not be generated.";
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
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

    try {
      const context = buildAnswerContext(get(), built.turn.id);
      if (!context) {
        throw new Error("The answer context could not be built.");
      }
      const content = await hardcodedAnswerProvider.generate({ context });

      set((state) => ({
        messages: {
          ...state.messages,
          [built.response.id]: {
            ...state.messages[built.response.id],
            content,
            status: "complete",
          },
        },
      }));
    } catch (error) {
      set((state) => ({
        messages: {
          ...state.messages,
          [built.response.id]: {
            ...state.messages[built.response.id],
            content: errorMessage(error),
            status: "error",
          },
        },
      }));
    }

    return built.turn.id;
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

    try {
      const context = buildAnswerContext(get(), built.turn.id);
      if (!context) {
        throw new Error("The answer context could not be built.");
      }
      const content = await hardcodedAnswerProvider.generate({ context });

      set((current) => ({
        messages: {
          ...current.messages,
          [built.response.id]: {
            ...current.messages[built.response.id],
            content,
            status: "complete",
          },
        },
      }));
    } catch (error) {
      set((current) => ({
        messages: {
          ...current.messages,
          [built.response.id]: {
            ...current.messages[built.response.id],
            content: errorMessage(error),
            status: "error",
          },
        },
      }));
    }

    return built.turn.id;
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
}));
