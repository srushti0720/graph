import { hardcodedAnswerProvider } from "@/adapters/answers/hardcoded-answer-provider";
import { ollamaAnswerProvider } from "@/adapters/answers/ollama-answer-provider";
import { remoteAnswerProvider } from "@/adapters/answers/remote-answer-provider";
import type {
  AnswerProvider,
  AnswerProviderId,
} from "@/application/answer-provider";

const PROVIDERS: Record<AnswerProviderId, AnswerProvider> = {
  hardcoded: hardcodedAnswerProvider,
  ollama: ollamaAnswerProvider,
  remote: remoteAnswerProvider,
};

/** Probed in order when no provider is pinned. */
const AUTO_ORDER: AnswerProviderId[] = ["ollama", "remote"];

function pinnedProvider(): AnswerProvider | null {
  const configured = process.env.NEXT_PUBLIC_ANSWER_PROVIDER?.trim();
  if (!configured || configured === "auto") {
    return null;
  }

  return PROVIDERS[configured as AnswerProviderId] ?? null;
}

let override: AnswerProvider | null = null;
let resolution: Promise<AnswerProvider> | null = null;

async function resolve(): Promise<AnswerProvider> {
  const pinned = pinnedProvider();
  if (pinned) {
    return pinned;
  }

  for (const id of AUTO_ORDER) {
    const provider = PROVIDERS[id];
    if (await provider.isAvailable()) {
      return provider;
    }
  }

  return hardcodedAnswerProvider;
}

/**
 * Forces a provider, bypassing probing. Tests use this to stay deterministic
 * regardless of whether Ollama happens to be running on the machine.
 */
export function setAnswerProvider(provider: AnswerProvider | null): void {
  override = provider;
  resolution = null;
}

/** Resolves the active provider, probing at most once per page load. */
export function getAnswerProvider(): Promise<AnswerProvider> {
  if (override) {
    return Promise.resolve(override);
  }

  resolution ??= resolve().catch(() => hardcodedAnswerProvider);
  return resolution;
}
