export type MessageRole = "user" | "assistant";
export type MessageStatus = "generating" | "complete" | "error";

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  createdAt: number;
}

export interface SelectionAnchor {
  sourceResponseId: string;
  startOffset: number;
  endOffset: number;
  exactQuote: string;
}

export type RelationshipKind = "response_to" | "branch_from";

export interface Relationship {
  id: string;
  sourceMessageId: string;
  targetMessageId: string;
  kind: RelationshipKind;
  anchor?: SelectionAnchor;
  accentIndex?: number;
}

export interface CanvasPosition {
  x: number;
  y: number;
}

export interface Turn {
  id: string;
  questionId: string;
  responseId: string;
  position: CanvasPosition;
  depth: number;
  createdAt: number;
}

export interface ViewportRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
  x: number;
  y: number;
}

export interface BranchDraft {
  id: string;
  sourceTurnId: string;
  anchor: SelectionAnchor;
  anchorRect: ViewportRect;
  question: string;
  accentIndex: number;
}

export interface GraphSnapshot {
  messages: Record<string, Message>;
  relationships: Record<string, Relationship>;
  connections: Record<string, NodeConnection>;
  turns: Record<string, Turn>;
  turnOrder: string[];
}

export type ConnectionSide = "left" | "right" | "top" | "bottom";

export interface NodeConnectionAnchor {
  side: ConnectionSide;
  offset: number;
}

export interface NodeConnection {
  id: string;
  sourceTurnId: string;
  targetTurnId: string;
  sourceAnchor?: NodeConnectionAnchor;
  targetAnchor?: NodeConnectionAnchor;
  label?: string;
  contextActive: boolean;
  createdAt: number;
}

export interface AnswerContextTurn {
  turnId: string;
  question: string;
  response: string;
}

export interface BranchOriginContext {
  selectedPassage: string;
  sourceResponseId: string;
}

export interface ContextConnection {
  connectionId: string;
  sourceTurnId: string;
  targetTurnId: string;
  label?: string;
}

export interface LinkedContext {
  turns: AnswerContextTurn[];
  connections: ContextConnection[];
  truncated: boolean;
}

export interface AnswerRequestContext {
  turnId: string;
  currentQuestion: string;
  ancestors: AnswerContextTurn[];
  branchOrigin?: BranchOriginContext;
  linkedContext: LinkedContext;
}
