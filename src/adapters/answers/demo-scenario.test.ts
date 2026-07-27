import { describe, expect, it } from "vitest";

import { DEMO_SCENARIO, findDemoTurn } from "@/adapters/answers/demo-scenario";
import { hardcodedAnswerProvider } from "@/adapters/answers/hardcoded-answer-provider";
import type { AnswerRequestContext } from "@/domain/graph/types";

const [rootTurn, branchTurn] = DEMO_SCENARIO;

describe("demo scenario", () => {
  it("matches a recorded question exactly", () => {
    expect(findDemoTurn(rootTurn.question)).toBe(rootTurn);
  });

  it("ignores case, spacing, and trailing punctuation", () => {
    expect(
      findDemoTurn("  what MAKES a good   branching conversation interface  "),
    ).toBe(rootTurn);
  });

  it("returns nothing for an unrecorded question", () => {
    expect(findDemoTurn("Something nobody recorded.")).toBeUndefined();
  });

  it("returns nothing for a blank question", () => {
    expect(findDemoTurn("   ")).toBeUndefined();
  });
});

describe("hardcoded provider with a recorded answer", () => {
  it("streams the recorded answer in multiple deltas", async () => {
    const context: AnswerRequestContext = {
      turnId: "turn-1",
      currentQuestion: branchTurn.question,
      ancestors: [],
      branchOrigin: {
        selectedPassage: "decision fatigue",
        sourceResponseId: "response-root",
      },
      linkedContext: { turns: [], connections: [], truncated: false },
    };

    const deltas: string[] = [];
    const answer = await hardcodedAnswerProvider.generate({ context }, (d) =>
      deltas.push(d),
    );

    expect(answer).toBe(branchTurn.answer);
    expect(deltas.join("")).toBe(branchTurn.answer);
    expect(deltas.length).toBeGreaterThan(10);
  });

  it("falls back to a single-delta placeholder for unrecorded questions", async () => {
    const context: AnswerRequestContext = {
      turnId: "turn-1",
      currentQuestion: "A question that was never recorded.",
      ancestors: [],
      linkedContext: { turns: [], connections: [], truncated: false },
    };

    const deltas: string[] = [];
    const answer = await hardcodedAnswerProvider.generate({ context }, (d) =>
      deltas.push(d),
    );

    expect(deltas).toEqual([answer]);
    expect(answer).toContain("Complex ideas rarely move in a straight line");
  });
});
