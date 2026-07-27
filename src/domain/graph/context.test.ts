import { describe, expect, it } from "vitest";

import {
  buildAnswerContext,
  MAX_LINKED_CONTEXT_TURNS,
} from "@/domain/graph/context";
import type {
  GraphSnapshot,
  Message,
  NodeConnection,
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

function connection(
  id: string,
  sourceTurnId: string,
  targetTurnId: string,
  contextActive = true,
  label?: string,
): NodeConnection {
  return {
    id,
    sourceTurnId,
    targetTurnId,
    contextActive,
    createdAt: Number(id.replace(/\D/g, "")) || 0,
    ...(label ? { label } : {}),
  };
}

function snapshot(
  turnIds: string[],
  relationships: Relationship[] = [],
  connections: NodeConnection[] = [],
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
    connections: Object.fromEntries(
      connections.map((item) => [item.id, item]),
    ),
  };
}

describe("buildAnswerContext", () => {
  it("returns only the current question for a root turn", () => {
    expect(buildAnswerContext(snapshot(["root"]), "root")).toEqual({
      turnId: "root",
      currentQuestion: "Question root",
      ancestors: [],
      linkedContext: {
        turns: [],
        connections: [],
        truncated: false,
      },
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
    expect(context?.linkedContext.turns).toEqual([]);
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
      linkedContext: {
        turns: [],
        connections: [],
        truncated: false,
      },
    });
    expect(buildAnswerContext(graph, "missing")).toBeNull();
  });

  it("recursively follows active outgoing connections in breadth-first order", () => {
    const graph = snapshot(
      ["root", "first", "second", "deep", "inactive", "incoming"],
      [],
      [
        connection("c-1", "root", "first", true, "supports"),
        connection("c-2", "root", "second"),
        connection("c-3", "first", "deep", true, "leads to"),
        connection("c-4", "root", "inactive", false),
        connection("c-5", "incoming", "root"),
      ],
    );

    const context = buildAnswerContext(graph, "root");
    expect(context?.linkedContext.turns.map(({ turnId }) => turnId)).toEqual([
      "first",
      "second",
      "deep",
    ]);
    expect(context?.linkedContext.connections.map(({ label }) => label)).toEqual(
      ["supports", undefined, "leads to"],
    );
    expect(context?.linkedContext.turns.map(({ turnId }) => turnId)).not.toEqual(
      expect.arrayContaining(["inactive", "incoming"]),
    );
  });

  it("deduplicates cycles and turns already present in ancestor context", () => {
    const graph = snapshot(
      ["root", "child", "linked"],
      [branch("b-1", "root", "child", "selected words")],
      [
        connection("c-1", "root", "linked"),
        connection("c-2", "linked", "root"),
        connection("c-3", "linked", "child"),
      ],
    );

    const context = buildAnswerContext(graph, "child", "root");
    expect(context?.linkedContext.turns.map(({ turnId }) => turnId)).toEqual([
      "linked",
    ]);
    expect(context?.linkedContext.truncated).toBe(false);
  });

  it("limits linked turns and reports truncation", () => {
    const turnIds = Array.from({ length: 14 }, (_, index) => `turn-${index}`);
    const connections = turnIds.slice(0, -1).map((sourceId, index) =>
      connection(`c-${index + 1}`, sourceId, turnIds[index + 1]),
    );

    const context = buildAnswerContext(
      snapshot(turnIds, [], connections),
      "turn-0",
    );
    expect(context?.linkedContext.turns).toHaveLength(
      MAX_LINKED_CONTEXT_TURNS,
    );
    expect(context?.linkedContext.truncated).toBe(true);
    expect(
      context?.linkedContext.turns.at(-1)?.turnId,
    ).toBe(`turn-${MAX_LINKED_CONTEXT_TURNS}`);
  });
});
