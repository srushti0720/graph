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
  turns: Record<string, Turn>;
  turnOrder: string[];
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

export interface AnswerRequestContext {
  turnId: string;
  currentQuestion: string;
  ancestors: AnswerContextTurn[];
  branchOrigin?: BranchOriginContext;
}
