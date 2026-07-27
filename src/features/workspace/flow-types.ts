import type {
  AnswerRequestContext,
  BranchDraft,
  Message,
  Relationship,
} from "@/domain/graph/types";
import type { Node } from "@xyflow/react";

export type TurnNodeData = Record<string, unknown> & {
  question: Message;
  response: Message;
  branches: Relationship[];
  branchDraft: BranchDraft | null;
  context: AnswerRequestContext;
  depth: number;
};

export type TurnFlowNode = Node<TurnNodeData, "turn">;
