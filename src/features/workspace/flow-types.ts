import type {
  AnswerRequestContext,
  BranchDraft,
  Message,
  NodeConnection,
  NodeConnectionAnchor,
  Relationship,
} from "@/domain/graph/types";
import type { ConnectionSide } from "@/domain/graph/edge-sides";
import type { Node } from "@xyflow/react";

export type TurnNodeData = Record<string, unknown> & {
  question: Message;
  response: Message;
  branches: Relationship[];
  branchDraft: BranchDraft | null;
  context: AnswerRequestContext;
  connections: NodeConnection[];
  incomingConnections: NodeConnection[];
  connectionGestureSource: boolean;
  connectionGestureTarget: boolean;
  onConnectionStart: (
    sourceTurnId: string,
    sourceAnchor: NodeConnectionAnchor,
    sourcePoint: { x: number; y: number },
  ) => void;
  onConnectionMove: (point: { x: number; y: number }) => void;
  onConnectionEnd: (point: { x: number; y: number }) => void;
  onConnectionCancel: () => void;
  branchSides: Record<string, ConnectionSide>;
  incomingBranchSide: ConnectionSide | null;
  depth: number;
};

export type TurnFlowNode = Node<TurnNodeData, "turn">;
