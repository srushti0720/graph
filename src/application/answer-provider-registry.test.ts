import { afterEach, describe, expect, it, vi } from "vitest";

import { hardcodedAnswerProvider } from "@/adapters/answers/hardcoded-answer-provider";
import { ollamaAnswerProvider } from "@/adapters/answers/ollama-answer-provider";
import { remoteAnswerProvider } from "@/adapters/answers/remote-answer-provider";
import {
  getAnswerProvider,
  setAnswerProvider,
} from "@/application/answer-provider-registry";

afterEach(() => {
  setAnswerProvider(null);
  vi.restoreAllMocks();
});

describe("answer provider registry", () => {
  it("prefers Ollama when it is reachable", async () => {
    vi.spyOn(ollamaAnswerProvider, "isAvailable").mockResolvedValue(true);
    const remoteProbe = vi.spyOn(remoteAnswerProvider, "isAvailable");

    setAnswerProvider(null);
    await expect(getAnswerProvider()).resolves.toBe(ollamaAnswerProvider);
    expect(remoteProbe).not.toHaveBeenCalled();
  });

  it("falls back to the server route when Ollama is unreachable", async () => {
    vi.spyOn(ollamaAnswerProvider, "isAvailable").mockResolvedValue(false);
    vi.spyOn(remoteAnswerProvider, "isAvailable").mockResolvedValue(true);

    setAnswerProvider(null);
    await expect(getAnswerProvider()).resolves.toBe(remoteAnswerProvider);
  });

  it("falls back to hardcoded answers when nothing is reachable", async () => {
    vi.spyOn(ollamaAnswerProvider, "isAvailable").mockResolvedValue(false);
    vi.spyOn(remoteAnswerProvider, "isAvailable").mockResolvedValue(false);

    setAnswerProvider(null);
    await expect(getAnswerProvider()).resolves.toBe(hardcodedAnswerProvider);
  });

  it("falls back to hardcoded answers when a probe throws", async () => {
    vi.spyOn(ollamaAnswerProvider, "isAvailable").mockRejectedValue(
      new Error("network down"),
    );

    setAnswerProvider(null);
    await expect(getAnswerProvider()).resolves.toBe(hardcodedAnswerProvider);
  });

  it("skips probing entirely once a provider is pinned", async () => {
    const ollamaProbe = vi.spyOn(ollamaAnswerProvider, "isAvailable");

    setAnswerProvider(hardcodedAnswerProvider);
    await expect(getAnswerProvider()).resolves.toBe(hardcodedAnswerProvider);
    expect(ollamaProbe).not.toHaveBeenCalled();
  });
});
