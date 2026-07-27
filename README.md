# graph

A conversation you can move through. Ask a question on an infinite canvas, then
select any phrase in the answer to open a follow-up anchored to that exact
passage. Each follow-up becomes its own card, so several readings of the same
answer can stay alive at once instead of overwriting each other in a transcript.

Cards can also be wired together by dragging from one card's edge to another's.
An activated connection feeds that card's question and answer into the context of
everything downstream of it, which is how unrelated branches get to inform one
another.

## Running it

```bash
npm install && npm run dev
```

Out of the box you get canned answers. To get real ones, pick a backend below.

## Demo mode

```bash
npm run demo
```

Pins the hardcoded provider, so nothing touches Ollama, a key, or the network.

**Play demo**, next to the wordmark, replays a recorded conversation hands-free:
it types the opening question, branches two follow-ups from different passages of
the answer, draws a labelled connection between them, then branches a third
follow-up out of one of those. Roughly 30 seconds end to end. Pressing it again
resets the canvas and starts over.

You can also just type. Questions recorded in
[`src/adapters/answers/demo-scenario.ts`](src/adapters/answers/demo-scenario.ts)
replay their real answers at reading pace; anything else falls back to generic
placeholder prose. Matching ignores case, spacing, and trailing punctuation, so
retyping a question slightly differently still works on stage.

To record your own conversation, ask the questions with a live provider, then run
the console snippet at the top of `demo-scenario.ts` and paste the result in.
`DEMO_SEQUENCE` in the same file controls what Play demo does; the connection is
created before the last branch on purpose, because a branch inherits the active
connections of the card it grows from.

## Answer backends

The app resolves one provider per page load, probing in this order:

1. **Ollama** — reachable at `http://localhost:11434`
2. **`/api/answer`** — the app's own route, when a server key is configured
3. **Hardcoded** — built-in canned answers, so the canvas always works

Pin one explicitly with `NEXT_PUBLIC_ANSWER_PROVIDER=ollama|remote|hardcoded`.
See [`.env.example`](.env.example) for every setting.

### Ollama — free and unmetered

The browser talks to Ollama directly, so there is no key and no rate limit.

```bash
ollama pull llama3.2
OLLAMA_ORIGINS="http://localhost:3000" ollama serve
```

The `OLLAMA_ORIGINS` part is required — without it the browser's CORS check
rejects the request.

### Cloud fallback — what deployed visitors use

`src/app/api/answer/route.ts` proxies any OpenAI-compatible endpoint, holding the
key server-side. Visitors never supply a key of their own. Set `LLM_API_KEY`
(plus `LLM_BASE_URL` / `LLM_MODEL` to switch away from the Groq default).

## Deploying to Vercel

Set `LLM_API_KEY`, and optionally `LLM_BASE_URL` and `LLM_MODEL`, in the project's
environment variables. That is all — the route streams from the Node runtime with
`maxDuration = 60`.

**Ollama does not work from a Vercel deployment**, and cannot be made to. A
serverless function runs in Vercel's cloud and has no route to a visitor's
`localhost`. The only Ollama path is browser → the visitor's own machine, which
requires them to be running Ollama with your deployed URL in `OLLAMA_ORIGINS`.
Even then Chrome's Private Network Access check may refuse an `https://` page
reaching `http://localhost`, because Ollama does not send
`Access-Control-Allow-Private-Network`. When that happens the probe fails and the
cloud route takes over, which is the intended outcome. Local development over
`http://localhost:3000` is unaffected.

## Architecture

Stored conversation data is kept separate from the React Flow representation:

```
domain messages + relationships → turn-card projection → React Flow nodes/edges
```

- `src/domain/graph` — messages, relationships, selection anchors, layout, and
  `buildAnswerContext`, which walks a card's ancestors and its activated
  connections to assemble what the model should see. No React, fully unit-tested.
- `src/application` — the `AnswerProvider` seam, the registry that picks one, and
  `prompt.ts`, which projects graph context into chat messages.
- `src/adapters/answers` — the hardcoded, Ollama, and remote providers.
- `src/store/workspace-store.ts` — Zustand commands (`askRoot`, `submitBranchDraft`,
  `deleteTurn`, …). Streamed deltas are buffered ~50ms before committing, since
  every commit re-renders the canvas.
- `src/features/workspace` — the canvas, turn cards, and composers.

## Tests

```bash
npm run typecheck && npm run lint
npm test
npm run test:e2e
```

Both suites pin the hardcoded provider, so they never depend on a model being
reachable. `docs/v1-plan.md` is the original V1 spec, kept for history.
