import type {
  AnswerContextTurn,
  AnswerRequestContext,
  GraphSnapshot,
  Relationship,
  Turn,
} from "@/domain/graph/types";

function findParentRelationship(
  snapshot: GraphSnapshot,
  turn: Turn,
): Relationship | undefined {
  return Object.values(snapshot.relationships).find(
    (relationship) =>
      relationship.kind === "branch_from" &&
      relationship.targetMessageId === turn.questionId,
  );
}

function toContextTurn(
  snapshot: GraphSnapshot,
  turn: Turn,
): AnswerContextTurn | null {
  const question = snapshot.messages[turn.questionId];
  const response = snapshot.messages[turn.responseId];

  if (!question || !response) {
    return null;
  }

  return {
    turnId: turn.id,
    question: question.content,
    response: response.content,
  };
}

export function buildAnswerContext(
  snapshot: GraphSnapshot,
  turnId: string,
): AnswerRequestContext | null {
  const activeTurn = snapshot.turns[turnId];
  const currentQuestion = activeTurn
    ? snapshot.messages[activeTurn.questionId]
    : undefined;

  if (!activeTurn || !currentQuestion) {
    return null;
  }

  const turnsByResponseId = new Map(
    Object.values(snapshot.turns).map((turn) => [turn.responseId, turn]),
  );
  const ancestors: AnswerContextTurn[] = [];
  const visitedTurnIds = new Set([activeTurn.id]);
  let branchOrigin: AnswerRequestContext["branchOrigin"];
  let cursor = activeTurn;

  while (true) {
    const parentRelationship = findParentRelationship(snapshot, cursor);
    if (!parentRelationship) {
      break;
    }

    if (!branchOrigin && parentRelationship.anchor) {
      branchOrigin = {
        selectedPassage: parentRelationship.anchor.exactQuote,
        sourceResponseId: parentRelationship.sourceMessageId,
      };
    }

    const parentTurn = turnsByResponseId.get(
      parentRelationship.sourceMessageId,
    );
    if (!parentTurn || visitedTurnIds.has(parentTurn.id)) {
      break;
    }

    visitedTurnIds.add(parentTurn.id);
    const contextTurn = toContextTurn(snapshot, parentTurn);
    if (!contextTurn) {
      break;
    }

    ancestors.unshift(contextTurn);
    cursor = parentTurn;
  }

  return {
    turnId: activeTurn.id,
    currentQuestion: currentQuestion.content,
    ancestors,
    ...(branchOrigin ? { branchOrigin } : {}),
  };
}
