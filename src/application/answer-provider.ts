import type { AnswerRequestContext } from "@/domain/graph/types";

export interface AnswerRequest {
  context: AnswerRequestContext;
}

export type AnswerProviderId = "hardcoded" | "ollama" | "remote";

/** Receives incremental text as the model produces it. */
export type AnswerDeltaHandler = (delta: string) => void;

export interface AnswerProvider {
  readonly id: AnswerProviderId;
  /** Cheap reachability probe used to pick a provider at startup. */
  isAvailable(): Promise<boolean>;
  /**
   * Streams the answer through `onDelta` and resolves with the complete text.
   * Providers that cannot stream emit a single delta.
   */
  generate(
    request: AnswerRequest,
    onDelta: AnswerDeltaHandler,
    signal?: AbortSignal,
  ): Promise<string>;
}
