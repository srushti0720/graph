import { describe, expect, it } from "vitest";

import { buildAnswerContext } from "@/domain/graph/context";
import type {
  GraphSnapshot,
  Message,
  Relationship,
  Turn,
} from "@/domain/graph/types";

function message(
  id: string,
  role: Message["role"],
  content: string,
): Message {
  return { id, role, content, status: "complete", createdAt: 0 };
}

function turn(id: string, depth: number): Turn {
  return {
    id,
    questionId: `q-${id}`,
    responseId: `r-${id}`,
    position: { x: 0, y: 0 },
    depth,
    createdAt: depth,
  };
}

function branch(
  id: string,
  sourceTurnId: string,
  targetTurnId: string,
  quote: string,
): Relationship {
  return {
    id,
    kind: "branch_from",
    sourceMessageId: `r-${sourceTurnId}`,
    targetMessageId: `q-${targetTurnId}`,
    anchor: {
      sourceResponseId: `r-${sourceTurnId}`,
      startOffset: 0,
      endOffset: quote.length,
      exactQuote: quote,
    },
  };
}

function snapshot(
  turnIds: string[],
  relationships: Relationship[] = [],
): GraphSnapshot {
  const turns = Object.fromEntries(
    turnIds.map((id, depth) => [id, turn(id, depth)]),
  );
  const messages = Object.fromEntries(
    turnIds.flatMap((id) => [
      [`q-${id}`, message(`q-${id}`, "user", `Question ${id}`)],
      [`r-${id}`, message(`r-${id}`, "assistant", `Answer ${id}`)],
    ]),
  );

  return {
    messages,
    turns,
    turnOrder: turnIds,
    relationships: Object.fromEntries(
      relationships.map((relationship) => [relationship.id, relationship]),
    ),
  };
}

describe("buildAnswerContext", () => {
  it("returns only the current question for a root turn", () => {
    expect(buildAnswerContext(snapshot(["root"]), "root")).toEqual({
      turnId: "root",
      currentQuestion: "Question root",
      ancestors: [],
    });
  });

  it("includes the selected passage and source turn for a branch", () => {
    const context = buildAnswerContext(
      snapshot(
        ["root", "child"],
        [branch("b-1", "root", "child", "selected words")],
      ),
      "child",
    );

    expect(context?.branchOrigin).toEqual({
      selectedPassage: "selected words",
      sourceResponseId: "r-root",
    });
    expect(context?.ancestors).toEqual([
      {
        turnId: "root",
        question: "Question root",
        response: "Answer root",
      },
    ]);
  });

  it("returns an ordered root-to-parent path and excludes siblings", () => {
    const context = buildAnswerContext(
      snapshot(
        ["root", "child", "sibling", "grandchild"],
        [
          branch("b-1", "root", "child", "first quote"),
          branch("b-2", "root", "sibling", "sibling quote"),
          branch("b-3", "child", "grandchild", "deep quote"),
        ],
      ),
      "grandchild",
    );

    expect(context?.ancestors.map(({ turnId }) => turnId)).toEqual([
      "root",
      "child",
    ]);
    expect(context?.ancestors.map(({ turnId }) => turnId)).not.toContain(
      "sibling",
    );
    expect(context?.branchOrigin?.selectedPassage).toBe("deep quote");
  });

  it("returns safe partial context for broken links", () => {
    const graph = snapshot(
      ["child"],
      [branch("broken", "missing", "child", "orphaned quote")],
    );

    expect(buildAnswerContext(graph, "child")).toEqual({
      turnId: "child",
      currentQuestion: "Question child",
      ancestors: [],
      branchOrigin: {
        selectedPassage: "orphaned quote",
        sourceResponseId: "r-missing",
      },
    });
    expect(buildAnswerContext(graph, "missing")).toBeNull();
  });
});
