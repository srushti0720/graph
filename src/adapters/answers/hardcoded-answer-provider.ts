import { findDemoTurn } from "@/adapters/answers/demo-scenario";
import { replayDelay } from "@/application/replay-timing";
import type {
  AnswerDeltaHandler,
  AnswerProvider,
  AnswerRequest,
} from "@/application/answer-provider";

const ROOT_ANSWER = `Complex ideas rarely move in a straight line. A useful first answer gives you a stable starting point while leaving room to investigate the assumptions, examples, and consequences inside it.

When a particular phrase feels important, treat it as a local context anchor. A follow-up attached to that exact passage preserves why the new question was asked more clearly than adding another message to the end of a long transcript.

Branches let several interpretations remain alive at once. You can investigate one claim, return to the original answer, and begin somewhere else without either path overwriting the other.`;

const BRANCH_ANSWERS = [
  `The selected passage works as a compact statement of intent. By carrying it into the next question, the system can distinguish the idea you want to examine from the surrounding explanation.

That distinction becomes increasingly valuable as the graph grows. Each child keeps a visible origin, so returning later does not require reconstructing what you were thinking when the branch began.

The result is context that is both smaller and more precise: the new question, its highlighted source, the source response, and the relevant ancestor path.`,
  `A branch is useful because it preserves alternatives instead of forcing an early choice. One path can test an assumption while another explores an example, and both remain connected to the answer that produced them.

This spatial separation also changes navigation. Moving between ideas becomes a matter of returning to a visible node rather than scrolling through an increasingly ambiguous transcript.

In a full implementation, the same structure can guide model context: walk through the ancestors of the active branch and ignore unrelated siblings.`,
  `Following an idea another level deeper should not make its origin harder to understand. The highlighted phrase remains the semantic link, while the connector provides the spatial link.

Keeping those two links together is what makes recursive branching coherent. Every answer can become a new source, yet each new path still explains exactly where and why it began.

That model scales naturally from this hardcoded prototype to real generation, persistence, and graph navigation without changing the central interaction.`,
];

function shortenSelection(selection: string): string {
  const normalized = selection.replace(/\s+/g, " ").trim();
  return normalized.length > 96
    ? `${normalized.slice(0, 93).trimEnd()}…`
    : normalized;
}

function canonicalAnswer(context: AnswerRequest["context"]): string {
  const selectedPassage = context.branchOrigin?.selectedPassage;
  if (!selectedPassage) {
    return ROOT_ANSWER;
  }

  const depth = context.ancestors.length;
  const body = BRANCH_ANSWERS[(depth - 1) % BRANCH_ANSWERS.length];
  return `You branched from “${shortenSelection(selectedPassage)}”

${body}`;
}

const WORDS_PER_CHUNK = 2;
const CHUNK_DELAY_MS = 22;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

const chunkDelay = () => replayDelay(CHUNK_DELAY_MS);

/**
 * Replays a recorded answer at reading pace, so a demo looks like live
 * generation rather than text appearing all at once.
 */
async function streamRecordedAnswer(
  answer: string,
  onDelta: AnswerDeltaHandler,
): Promise<string> {
  const pieces = answer.split(/(\s+)/).filter(Boolean);

  for (let index = 0; index < pieces.length; index += WORDS_PER_CHUNK * 2) {
    onDelta(pieces.slice(index, index + WORDS_PER_CHUNK * 2).join(""));
    await chunkDelay();
  }

  return answer;
}

/**
 * The offline floor: used by tests, for demos, and whenever no model backend is
 * reachable.
 *
 * A question recorded in the demo scenario is replayed token by token. Anything
 * else falls back to generic placeholder prose emitted as a single delta, which
 * keeps the unit and end-to-end suites deterministic.
 */
export class HardcodedAnswerProvider implements AnswerProvider {
  readonly id = "hardcoded" as const;

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async generate(
    { context }: AnswerRequest,
    onDelta: AnswerDeltaHandler,
  ): Promise<string> {
    const recorded = findDemoTurn(
      context.currentQuestion,
      context.branchOrigin?.selectedPassage,
    );

    if (recorded) {
      await delay(320);
      return streamRecordedAnswer(recorded.answer, onDelta);
    }

    await delay(260);
    const answer = canonicalAnswer(context);
    onDelta(answer);
    return answer;
  }
}

export const hardcodedAnswerProvider = new HardcodedAnswerProvider();
