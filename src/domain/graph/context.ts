import type {
  AnswerContextTurn,
  AnswerRequestContext,
  ContextConnection,
  GraphSnapshot,
  NodeConnection,
  Relationship,
  Turn,
} from "@/domain/graph/types";

export const MAX_LINKED_CONTEXT_TURNS = 12;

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

function compareConnections(left: NodeConnection, right: NodeConnection) {
  return left.createdAt - right.createdAt || left.id.localeCompare(right.id);
}

function buildLinkedContext(
  snapshot: GraphSnapshot,
  sourceTurnId: string,
  excludedTurnIds: Set<string>,
): AnswerRequestContext["linkedContext"] {
  if (!snapshot.turns[sourceTurnId]) {
    return { turns: [], connections: [], truncated: false };
  }

  const outgoingBySource = new Map<string, NodeConnection[]>();
  for (const connection of Object.values(snapshot.connections)) {
    if (!connection.contextActive) {
      continue;
    }

    const outgoing = outgoingBySource.get(connection.sourceTurnId) ?? [];
    outgoing.push(connection);
    outgoingBySource.set(connection.sourceTurnId, outgoing);
  }

  for (const outgoing of outgoingBySource.values()) {
    outgoing.sort(compareConnections);
  }

  const queue = [sourceTurnId];
  const traversedTurnIds = new Set<string>();
  const includedTurnIds = new Set(excludedTurnIds);
  const linkedTurns: AnswerContextTurn[] = [];
  const contextConnections: ContextConnection[] = [];
  let truncated = false;

  while (queue.length > 0 && !truncated) {
    const currentTurnId = queue.shift()!;
    if (traversedTurnIds.has(currentTurnId)) {
      continue;
    }

    traversedTurnIds.add(currentTurnId);
    const outgoing = outgoingBySource.get(currentTurnId) ?? [];

    for (const connection of outgoing) {
      const targetTurn = snapshot.turns[connection.targetTurnId];
      if (!targetTurn) {
        continue;
      }

      if (!includedTurnIds.has(targetTurn.id)) {
        if (linkedTurns.length >= MAX_LINKED_CONTEXT_TURNS) {
          truncated = true;
          break;
        }

        const contextTurn = toContextTurn(snapshot, targetTurn);
        if (!contextTurn) {
          continue;
        }

        includedTurnIds.add(targetTurn.id);
        linkedTurns.push(contextTurn);
      }

      contextConnections.push({
        connectionId: connection.id,
        sourceTurnId: connection.sourceTurnId,
        targetTurnId: connection.targetTurnId,
        ...(connection.label ? { label: connection.label } : {}),
      });

      if (!traversedTurnIds.has(targetTurn.id)) {
        queue.push(targetTurn.id);
      }
    }
  }

  return {
    turns: linkedTurns,
    connections: contextConnections,
    truncated,
  };
}

export function buildAnswerContext(
  snapshot: GraphSnapshot,
  turnId: string,
  linkedSourceTurnId = turnId,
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
    linkedContext: buildLinkedContext(
      snapshot,
      linkedSourceTurnId,
      new Set([activeTurn.id, ...ancestors.map((ancestor) => ancestor.turnId)]),
    ),
  };
}
