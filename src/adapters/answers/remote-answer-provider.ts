import type {
  AnswerDeltaHandler,
  AnswerProvider,
  AnswerRequest,
} from "@/application/answer-provider";

const ENDPOINT = "/api/answer";
const PROBE_TIMEOUT_MS = 4000;

/**
 * Talks to the app's own /api/answer route, which holds the model key
 * server-side. This is the path deployed visitors use: they never supply a key.
 */
export class RemoteAnswerProvider implements AnswerProvider {
  readonly id = "remote" as const;

  async isAvailable(): Promise<boolean> {
    if (typeof window === "undefined") {
      return false;
    }

    try {
      const response = await fetch(ENDPOINT, {
        method: "GET",
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async generate(
    { context }: AnswerRequest,
    onDelta: AnswerDeltaHandler,
    signal?: AbortSignal,
  ): Promise<string> {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context }),
      ...(signal ? { signal } : {}),
    });

    if (!response.ok || !response.body) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        detail.trim() || `The answer service returned ${response.status}.`,
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let answer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        const delta = decoder.decode(value, { stream: true });
        if (delta) {
          answer += delta;
          onDelta(delta);
        }
      }
    } finally {
      reader.releaseLock();
    }

    return answer;
  }
}

export const remoteAnswerProvider = new RemoteAnswerProvider();
