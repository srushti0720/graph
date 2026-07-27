import { describe, expect, it } from "vitest";

import { placeChild } from "@/domain/graph/layout";
import type { Turn } from "@/domain/graph/types";

function makeTurn(id: string, x: number, y: number): Turn {
  return {
    id,
    questionId: `question-${id}`,
    responseId: `response-${id}`,
    position: { x, y },
    depth: 0,
    createdAt: 0,
  };
}

describe("placeChild", () => {
  it("places the first child to the right of its parent", () => {
    const parent = makeTurn("root", 0, 0);

    expect(placeChild(parent, [parent])).toEqual({ x: 560, y: 0 });
  });

  it("moves subsequent children into open rows", () => {
    const parent = makeTurn("root", 0, 0);
    const firstChild = makeTurn("first", 560, 0);

    expect(placeChild(parent, [parent, firstChild])).toEqual({
      x: 560,
      y: 540,
    });
  });
});
