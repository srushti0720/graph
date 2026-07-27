import { describe, expect, it } from "vitest";

import { buildChatMessages } from "@/application/prompt";
import type { AnswerRequestContext } from "@/domain/graph/types";

function context(
  overrides: Partial<AnswerRequestContext> = {},
): AnswerRequestContext {
  return {
    turnId: "turn-1",
    currentQuestion: "Why does the anchor matter?",
    ancestors: [],
    linkedContext: { turns: [], connections: [], truncated: false },
    ...overrides,
  };
}

describe("buildChatMessages", () => {
  it("puts a system prompt first and the current question last", () => {
    const messages = buildChatMessages(context());

    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe("system");
    expect(messages.at(-1)).toEqual({
      role: "user",
      content: "Why does the anchor matter?",
    });
  });

  it("replays ancestors as alternating user and assistant turns", () => {
    const messages = buildChatMessages(
      context({
        ancestors: [
          { turnId: "turn-root", question: "What is a graph?", response: "A." },
          { turnId: "turn-mid", question: "Why branch?", response: "B." },
        ],
      }),
    );

    expect(messages.slice(1, 5)).toEqual([
      { role: "user", content: "What is a graph?" },
      { role: "assistant", content: "A." },
      { role: "user", content: "Why branch?" },
      { role: "assistant", content: "B." },
    ]);
  });

  it("states the highlighted passage right before the question", () => {
    const messages = buildChatMessages(
      context({
        branchOrigin: {
          selectedPassage: "a local context anchor",
          sourceResponseId: "response-1",
        },
      }),
    );

    const branchNote = messages.at(-2);
    expect(branchNote?.role).toBe("system");
    expect(branchNote?.content).toContain("a local context anchor");
    expect(branchNote?.content).toContain("highlighted");
  });

  it("labels linked context turns with their connection label", () => {
    const messages = buildChatMessages(
      context({
        linkedContext: {
          turns: [
            {
              turnId: "turn-linked",
              question: "What about cost?",
              response: "It is cheap.",
            },
          ],
          connections: [
            {
              connectionId: "connection-1",
              sourceTurnId: "turn-1",
              targetTurnId: "turn-linked",
              label: "contradicts",
            },
          ],
          truncated: false,
        },
      }),
    );

    const linked = messages.find(
      (message) =>
        message.role === "system" && message.content.includes("What about cost?"),
    );
    expect(linked?.content).toContain("(contradicts)");
    expect(linked?.content).toContain("It is cheap.");
    expect(linked?.content).not.toContain("truncated");
  });

  it("falls back to 'references' and notes truncation", () => {
    const messages = buildChatMessages(
      context({
        linkedContext: {
          turns: [
            { turnId: "turn-linked", question: "Q?", response: "A." },
          ],
          connections: [
            {
              connectionId: "connection-1",
              sourceTurnId: "turn-1",
              targetTurnId: "turn-linked",
            },
          ],
          truncated: true,
        },
      }),
    );

    const linked = messages.find(
      (message) => message.role === "system" && message.content.includes("[1]"),
    );
    expect(linked?.content).toContain("(references)");
    expect(linked?.content).toContain("truncated");
  });

  it("omits the linked context block when nothing is linked", () => {
    const messages = buildChatMessages(context());

    expect(
      messages.some((message) => message.content.includes("linked other cards")),
    ).toBe(false);
  });
});
