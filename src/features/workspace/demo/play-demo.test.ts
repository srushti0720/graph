import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { hardcodedAnswerProvider } from "@/adapters/answers/hardcoded-answer-provider";
import { DEMO_SCENARIO } from "@/adapters/answers/demo-scenario";
import { setAnswerProvider } from "@/application/answer-provider-registry";
import { setReplaySpeed } from "@/application/replay-timing";
import { useDemoStore } from "@/features/workspace/demo/demo-store";
import { playDemo } from "@/features/workspace/demo/play-demo";
import { useWorkspaceStore } from "@/store/workspace-store";

const [root, branchOne, branchTwo, branchThree] = DEMO_SCENARIO;

beforeEach(() => {
  // Same code paths, without waiting out stage pacing.
  setReplaySpeed(0);
  setAnswerProvider(hardcodedAnswerProvider);
  useWorkspaceStore.getState().resetWorkspace();
  useDemoStore.getState().reset();
});

afterAll(() => {
  setReplaySpeed(1);
});

describe("playDemo", () => {
  it("builds the staged graph and clears its running flag", async () => {
    await playDemo();

    const state = useWorkspaceStore.getState();
    const turns = state.turnOrder.map((id) => state.turns[id]);

    expect(turns).toHaveLength(4);
    expect(useDemoStore.getState().running).toBe(false);
    // Holds the finished canvas instead of returning to the start screen.
    expect(useDemoStore.getState().finished).toBe(true);
    expect(useDemoStore.getState().typedRootQuestion).toBeNull();
    expect(state.branchDraft).toBeNull();

    const questions = turns.map((turn) => state.messages[turn.questionId].content);
    expect(questions).toEqual([
      root.question,
      branchOne.question,
      branchTwo.question,
      branchThree.question,
    ]);

    // Every answer is the recorded one, fully streamed and settled.
    const answers = turns.map((turn) => state.messages[turn.responseId]);
    expect(answers.map((message) => message.status)).toEqual([
      "complete",
      "complete",
      "complete",
      "complete",
    ]);
    expect(answers.map((message) => message.content)).toEqual([
      root.answer,
      branchOne.answer,
      branchTwo.answer,
      branchThree.answer,
    ]);
  }, 120_000);

  it("branches twice from the root and once from a follow-up", async () => {
    await playDemo();

    const state = useWorkspaceStore.getState();
    const turns = state.turnOrder.map((id) => state.turns[id]);
    const [rootTurn, firstTurn, secondTurn, thirdTurn] = turns;

    expect(turns.map((turn) => turn.depth)).toEqual([0, 1, 1, 2]);

    const branchBy = new Map(
      Object.values(state.relationships)
        .filter((relationship) => relationship.kind === "branch_from")
        .map((relationship) => [relationship.targetMessageId, relationship]),
    );

    expect(branchBy.size).toBe(3);
    expect(branchBy.get(firstTurn.questionId)?.sourceMessageId).toBe(
      rootTurn.responseId,
    );
    expect(branchBy.get(secondTurn.questionId)?.sourceMessageId).toBe(
      rootTurn.responseId,
    );
    // The third grows out of the first, not the root.
    expect(branchBy.get(thirdTurn.questionId)?.sourceMessageId).toBe(
      firstTurn.responseId,
    );

    // Each branch is anchored to the passage it was recorded against.
    expect(branchBy.get(firstTurn.questionId)?.anchor?.exactQuote).toBe(
      branchOne.branchedFrom,
    );
    expect(branchBy.get(secondTurn.questionId)?.anchor?.exactQuote).toBe(
      branchTwo.branchedFrom,
    );
    expect(branchBy.get(thirdTurn.questionId)?.anchor?.exactQuote).toBe(
      branchThree.branchedFrom,
    );
  }, 120_000);

  it("creates one active labelled connection between the two follow-ups", async () => {
    await playDemo();

    const state = useWorkspaceStore.getState();
    const turns = state.turnOrder.map((id) => state.turns[id]);
    const connections = Object.values(state.connections);

    expect(connections).toHaveLength(1);
    expect(connections[0]).toMatchObject({
      sourceTurnId: turns[1].id,
      targetTurnId: turns[2].id,
      label: "informs",
      contextActive: true,
    });
  }, 120_000);

  it("slides the second follow-up clear of its sibling", async () => {
    await playDemo();

    const state = useWorkspaceStore.getState();
    const turns = state.turnOrder.map((id) => state.turns[id]);
    const [, first, second] = turns;

    // Same column, but pushed well below where placeChild first put it.
    expect(second.position.x).toBe(first.position.x);
    expect(second.position.y).toBeGreaterThan(first.position.y + 700);
  }, 120_000);

  it("ignores a second press while already running", async () => {
    const first = playDemo();
    await playDemo();
    await first;

    expect(useWorkspaceStore.getState().turnOrder).toHaveLength(4);
  }, 120_000);
});
