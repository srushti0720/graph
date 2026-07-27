import { describe, expect, it } from "vitest";

import {
  rangeToSelectionAnchor,
  rangesOverlap,
} from "@/domain/graph/selection";

describe("rangeToSelectionAnchor", () => {
  it("serializes a text range into stable response offsets", () => {
    const content = "A useful answer contains several possible directions.";
    const container = document.createElement("div");
    container.textContent = content;
    document.body.append(container);

    const textNode = container.firstChild;
    expect(textNode).not.toBeNull();

    const start = content.indexOf("several");
    const end = start + "several possible directions".length;
    const range = document.createRange();
    range.setStart(textNode!, start);
    range.setEnd(textNode!, end);

    expect(
      rangeToSelectionAnchor(container, range, "response-1", content),
    ).toEqual({
      sourceResponseId: "response-1",
      startOffset: start,
      endOffset: end,
      exactQuote: "several possible directions",
    });
  });

  it("trims whitespace from the stored anchor", () => {
    const content = "Before   selected passage   after";
    const container = document.createElement("div");
    container.textContent = content;
    document.body.append(container);
    const textNode = container.firstChild!;

    const range = document.createRange();
    range.setStart(textNode, content.indexOf("  selected"));
    range.setEnd(textNode, content.indexOf("   after") + 2);

    const anchor = rangeToSelectionAnchor(
      container,
      range,
      "response-2",
      content,
    );

    expect(anchor?.exactQuote).toBe("selected passage");
  });
});

describe("rangesOverlap", () => {
  it("detects intersecting selections but not adjacent selections", () => {
    expect(
      rangesOverlap(
        { startOffset: 4, endOffset: 12 },
        { startOffset: 10, endOffset: 18 },
      ),
    ).toBe(true);
    expect(
      rangesOverlap(
        { startOffset: 4, endOffset: 12 },
        { startOffset: 12, endOffset: 18 },
      ),
    ).toBe(false);
  });
});

