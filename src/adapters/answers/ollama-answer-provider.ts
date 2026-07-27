import type {
  AnswerDeltaHandler,
  AnswerProvider,
  AnswerRequest,
} from "@/application/answer-provider";
import { buildChatMessages } from "@/application/prompt";

const BASE_URL = (
  process.env.NEXT_PUBLIC_OLLAMA_URL ?? "http://localhost:11434"
).replace(/\/+$/, "");
const CONFIGURED_MODEL = process.env.NEXT_PUBLIC_OLLAMA_MODEL?.trim();
const PROBE_TIMEOUT_MS = 1200;

interface OllamaChatChunk {
  message?: { content?: string };
  done?: boolean;
  error?: string;
}

let discoveredModel: string | null = null;

async function listModels(): Promise<string[]> {
  const response = await fetch(`${BASE_URL}/api/tags`, {
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });

  if (!response.ok) {
    return [];
  }

  const body = (await response.json()) as {
    models?: { name?: string }[];
  };
  return (body.models ?? [])
    .map((model) => model.name)
    .filter((name): name is string => Boolean(name));
}

/**
 * An explicitly configured model always wins, so a missing one surfaces as a
 * clear error rather than being silently swapped. Otherwise the first pulled
 * model is used, which means a stock `ollama serve` works with no configuration.
 */
async function resolveModel(): Promise<string> {
  if (CONFIGURED_MODEL) {
    return CONFIGURED_MODEL;
  }

  discoveredModel ??= (await listModels())[0] ?? null;
  if (!discoveredModel) {
    throw new Error(
      "Ollama is running but has no models. Pull one first, for example `ollama pull llama3.2`.",
    );
  }

  return discoveredModel;
}

/**
 * Talks to Ollama from the browser, so generation is unmetered and needs no key.
 *
 * Ollama must be started with the app origin allowed, e.g.
 * `OLLAMA_ORIGINS="http://localhost:3000" ollama serve`. From an https:// origin
 * Chrome's Private Network Access check may still refuse the request; the probe
 * fails in that case and the registry falls back to the remote provider.
 */
export class OllamaAnswerProvider implements AnswerProvider {
  readonly id = "ollama" as const;

  async isAvailable(): Promise<boolean> {
    if (typeof window === "undefined") {
      return false;
    }

    try {
      const models = await listModels();
      if (models.length === 0) {
        return false;
      }

      discoveredModel ??= models[0];
      return true;
    } catch {
      return false;
    }
  }

  async generate(
    { context }: AnswerRequest,
    onDelta: AnswerDeltaHandler,
    signal?: AbortSignal,
  ): Promise<string> {
    const model = await resolveModel();
    const response = await fetch(`${BASE_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: buildChatMessages(context),
        stream: true,
      }),
      ...(signal ? { signal } : {}),
    });

    if (!response.ok || !response.body) {
      throw new Error(
        `Ollama returned ${response.status}. Is "${model}" pulled and is ${BASE_URL} allowed via OLLAMA_ORIGINS?`,
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let answer = "";

    const consumeLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return;
      }

      let chunk: OllamaChatChunk;
      try {
        chunk = JSON.parse(trimmed) as OllamaChatChunk;
      } catch {
        return;
      }

      if (chunk.error) {
        throw new Error(chunk.error);
      }

      const delta = chunk.message?.content;
      if (delta) {
        answer += delta;
        onDelta(delta);
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          consumeLine(line);
        }
      }

      consumeLine(buffer);
    } finally {
      reader.releaseLock();
    }

    return answer;
  }
}

export const ollamaAnswerProvider = new OllamaAnswerProvider();
