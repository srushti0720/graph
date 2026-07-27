import type { AnswerRequestContext } from "@/domain/graph/types";

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

const SYSTEM_PROMPT = `You are answering one node in a branching conversation graph, not a linear chat.

The person reading this answer will select a phrase inside it and ask a follow-up anchored to that exact phrase. Write accordingly:

- Answer the current question directly. Lead with the substance, not a preamble.
- Keep the answer self-contained. It will be read on a card beside other cards, often without its ancestors visible.
- Prefer three or four short paragraphs over a long one. Avoid headings and bullet lists unless the question really calls for them.
- Make individual claims quotable: a reader should be able to highlight one sentence and have it mean something on its own.
- Do not restate the question, and do not offer to continue.`;

function branchOriginMessage(
  branchOrigin: NonNullable<AnswerRequestContext["branchOrigin"]>,
): ChatMessage {
  return {
    role: "system",
    content: `This question was branched from a specific passage in your previous answer. The reader highlighted exactly this text:

"""
${branchOrigin.selectedPassage}
"""

Treat that passage as the subject of the question. Where the question is ambiguous, resolve it against the passage rather than against the rest of the conversation.`,
  };
}

function linkedContextMessage(
  linkedContext: AnswerRequestContext["linkedContext"],
): ChatMessage | null {
  if (linkedContext.turns.length === 0) {
    return null;
  }

  const labelByTargetTurnId = new Map(
    linkedContext.connections.map((connection) => [
      connection.targetTurnId,
      connection.label ?? "references",
    ]),
  );

  const sections = linkedContext.turns.map((turn, index) => {
    const relation = labelByTargetTurnId.get(turn.turnId) ?? "references";
    return `[${index + 1}] (${relation})
Q: ${turn.question}
A: ${turn.response}`;
  });

  const truncationNote = linkedContext.truncated
    ? "\n\nMore linked cards exist than are shown here; the list was truncated."
    : "";

  return {
    role: "system",
    content: `The reader has explicitly linked other cards on the canvas into this question's context. These are not ancestors — they are separate lines of thought the reader considers relevant, each labelled with how it relates.

${sections.join("\n\n")}${truncationNote}

Draw on these where they help. Do not summarise them back to the reader.`,
  };
}

/**
 * Projects the graph context assembled by `buildAnswerContext` into
 * OpenAI-shaped chat messages. Pure: no I/O, no environment access.
 */
export function buildChatMessages(
  context: AnswerRequestContext,
): ChatMessage[] {
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
  ];

  for (const ancestor of context.ancestors) {
    messages.push({ role: "user", content: ancestor.question });
    messages.push({ role: "assistant", content: ancestor.response });
  }

  const linked = linkedContextMessage(context.linkedContext);
  if (linked) {
    messages.push(linked);
  }

  if (context.branchOrigin) {
    messages.push(branchOriginMessage(context.branchOrigin));
  }

  messages.push({ role: "user", content: context.currentQuestion });

  return messages;
}
