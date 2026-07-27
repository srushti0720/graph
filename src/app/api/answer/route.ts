import { buildChatMessages, type ChatMessage } from "@/application/prompt";
import type { AnswerRequestContext } from "@/domain/graph/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const BASE_URL = (
  process.env.LLM_BASE_URL ?? "https://api.groq.com/openai/v1"
).replace(/\/+$/, "");
const MODEL = process.env.LLM_MODEL ?? "llama-3.3-70b-versatile";

function apiKey(): string | undefined {
  const key = process.env.LLM_API_KEY?.trim();
  return key || undefined;
}

function textResponse(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/**
 * Availability probe used by the client provider. Returns 200 only when a key
 * is configured, which is how the browser learns to fall back.
 */
export async function GET(): Promise<Response> {
  return apiKey()
    ? textResponse(MODEL, 200)
    : textResponse("No model key is configured on the server.", 503);
}

function isContext(value: unknown): value is AnswerRequestContext {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<AnswerRequestContext>;
  return (
    typeof candidate.currentQuestion === "string" &&
    candidate.currentQuestion.trim().length > 0 &&
    Array.isArray(candidate.ancestors) &&
    typeof candidate.linkedContext === "object" &&
    candidate.linkedContext !== null &&
    Array.isArray(candidate.linkedContext.turns) &&
    Array.isArray(candidate.linkedContext.connections)
  );
}

/**
 * Re-emits an OpenAI-compatible SSE stream as bare UTF-8 text deltas, so the
 * browser side needs no SSE parser.
 */
function toTextDeltaStream(
  upstream: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  return upstream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) {
            continue;
          }

          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") {
            continue;
          }

          try {
            const parsed = JSON.parse(payload) as {
              choices?: { delta?: { content?: string } }[];
            };
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              controller.enqueue(encoder.encode(delta));
            }
          } catch {
            // A partial or non-JSON frame; the next chunk completes it.
          }
        }
      },
    }),
  );
}

export async function POST(request: Request): Promise<Response> {
  const key = apiKey();
  if (!key) {
    return textResponse("No model key is configured on the server.", 503);
  }

  let context: unknown;
  try {
    context = ((await request.json()) as { context?: unknown }).context;
  } catch {
    return textResponse("The request body was not valid JSON.", 400);
  }

  if (!isContext(context)) {
    return textResponse("The request did not include a valid context.", 400);
  }

  const messages: ChatMessage[] = buildChatMessages(context);

  let upstream: Response;
  try {
    upstream = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        stream: true,
        temperature: 0.7,
      }),
      signal: request.signal,
    });
  } catch {
    return textResponse("The model service could not be reached.", 502);
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    return textResponse(
      `The model service returned ${upstream.status}. ${detail.slice(0, 300)}`.trim(),
      502,
    );
  }

  return new Response(toTextDeltaStream(upstream.body), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
