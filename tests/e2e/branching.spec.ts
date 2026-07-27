import { expect, test, type Locator, type Page } from "@playwright/test";

async function dragAcrossPhrase(
  page: Page,
  response: Locator,
  phrase: string,
) {
  let previousBounds = "";
  let stableSamples = 0;
  await expect
    .poll(async () => {
      const bounds = await response.boundingBox();
      const signature = bounds
        ? [bounds.x, bounds.y, bounds.width, bounds.height]
            .map((value) => value.toFixed(1))
            .join(":")
        : "";

      if (signature && signature === previousBounds) {
        stableSamples += 1;
      } else {
        previousBounds = signature;
        stableSamples = 0;
      }

      return stableSamples >= 2;
    })
    .toBe(true);

  const endpoints = await response.evaluate((element, selectedPhrase) => {
    const content = element.textContent ?? "";
    const start = content.indexOf(selectedPhrase);
    if (start < 0) {
      throw new Error(`Phrase not found: ${selectedPhrase}`);
    }

    const end = start + selectedPhrase.length;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let cursor = 0;
    let startNode: Node | null = null;
    let endNode: Node | null = null;
    let startOffset = 0;
    let endOffset = 0;

    while (walker.nextNode()) {
      const node = walker.currentNode;
      const length = node.textContent?.length ?? 0;

      if (!startNode && start >= cursor && start < cursor + length) {
        startNode = node;
        startOffset = start - cursor;
      }
      if (!endNode && end > cursor && end <= cursor + length) {
        endNode = node;
        endOffset = end - cursor;
      }

      cursor += length;
    }

    if (!startNode || !endNode || endOffset === 0) {
      throw new Error("Could not map phrase to DOM text nodes.");
    }

    const startRange = document.createRange();
    startRange.setStart(startNode, startOffset);
    startRange.setEnd(startNode, startOffset + 1);

    const endRange = document.createRange();
    endRange.setStart(endNode, endOffset - 1);
    endRange.setEnd(endNode, endOffset);

    const startRect = startRange.getBoundingClientRect();
    const endRect = endRange.getBoundingClientRect();

    return {
      start: {
        x: startRect.left + 1,
        y: startRect.top + startRect.height / 2,
      },
      end: {
        x: endRect.right - 1,
        y: endRect.top + endRect.height / 2,
      },
      userSelect: window.getComputedStyle(element).userSelect,
    };
  }, phrase);

  expect(endpoints.userSelect).toBe("text");
  await page.mouse.move(endpoints.start.x, endpoints.start.y);
  await page.mouse.down();
  await page.mouse.move(endpoints.end.x, endpoints.end.y, { steps: 16 });
  await page.mouse.up();
}

async function selectPhrase(
  page: Page,
  response: Locator,
  phrase: string,
) {
  await response.evaluate((element, selectedPhrase) => {
    const content = element.textContent ?? "";
    const start = content.indexOf(selectedPhrase);
    if (start < 0) {
      throw new Error(`Phrase not found: ${selectedPhrase}`);
    }

    const end = start + selectedPhrase.length;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let cursor = 0;
    let startNode: Node | null = null;
    let endNode: Node | null = null;
    let startOffset = 0;
    let endOffset = 0;

    while (walker.nextNode()) {
      const node = walker.currentNode;
      const length = node.textContent?.length ?? 0;

      if (!startNode && start >= cursor && start <= cursor + length) {
        startNode = node;
        startOffset = start - cursor;
      }
      if (!endNode && end >= cursor && end <= cursor + length) {
        endNode = node;
        endOffset = end - cursor;
      }

      cursor += length;
    }

    if (!startNode || !endNode) {
      throw new Error("Could not map phrase to DOM text nodes.");
    }

    const range = document.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    element.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }),
    );
  }, phrase);

  await expect(page.getByTestId("branch-composer")).toBeVisible();
}

test("opens a branch composer after a real mouse text selection", async ({
  page,
}) => {
  await page.goto("/");

  const rootInput = page.getByTestId("root-input");
  await rootInput.fill("How can a visual graph improve an AI conversation?");
  await rootInput.press("Enter");

  const rootResponse = page.locator("[data-response-body]").first();
  await expect(rootResponse).toContainText(
    "Complex ideas rarely move in a straight line.",
  );

  await dragAcrossPhrase(
    page,
    rootResponse,
    "Complex ideas rarely move in a straight line.",
  );

  await expect(page.getByTestId("branch-composer")).toBeVisible();
});

async function submitBranch(page: Page, question: string) {
  const input = page.getByTestId("branch-input");
  await input.fill(question);
  await input.press("Enter");
}

test("builds independent branches and a branch of a branch", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      browserErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => browserErrors.push(error.message));

  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Start with one thought." }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/v1-empty-state.png" });
  const rootInput = page.getByTestId("root-input");
  await rootInput.fill("How can a visual graph improve an AI conversation?");
  await rootInput.press("Enter");

  await expect(page.locator("[data-testid^='turn-card-']")).toHaveCount(1);
  await expect(page.locator("[data-response-body]").first()).toContainText(
    "Complex ideas rarely move in a straight line",
  );

  const rootResponse = page.locator("[data-response-body]").first();
  await selectPhrase(page, rootResponse, "local context anchor");
  await page.screenshot({ path: "test-results/v1-branch-composer.png" });
  await submitBranch(page, "Why is this anchor useful?");
  await expect(page.locator("[data-testid^='turn-card-']")).toHaveCount(2);
  await expect(page.locator("[data-response-body]")).toHaveCount(2);
  const firstChildCard = page.locator("[data-testid^='turn-card-']").nth(1);
  await firstChildCard.getByText("Context", { exact: true }).click();
  const contextInspector = firstChildCard.locator(
    "[data-testid^='context-inspector-']",
  );
  await expect(contextInspector).toContainText("Why is this anchor useful?");
  await expect(contextInspector).toContainText("local context anchor");
  await expect(contextInspector).toContainText(
    "How can a visual graph improve an AI conversation?",
  );

  await selectPhrase(
    page,
    rootResponse,
    "several interpretations remain alive at once",
  );
  await submitBranch(page, "What is the benefit of preserving alternatives?");
  await expect(page.locator("[data-testid^='turn-card-']")).toHaveCount(3);
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);

  const firstChildResponse = page.locator("[data-response-body]").nth(1);
  await selectPhrase(
    page,
    firstChildResponse,
    "compact statement of intent",
  );
  await submitBranch(page, "Take this idea one level deeper.");

  await expect(page.locator("[data-testid^='turn-card-']")).toHaveCount(4);
  await expect(page.locator("[data-response-body]")).toHaveCount(4);
  await expect(page.locator(".react-flow__edge")).toHaveCount(3);
  await expect(
    page.getByText("4 turns on this canvas", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      page.locator("[data-testid^='turn-card-']").evaluateAll((cards) =>
        cards.every((card) => {
          const rect = card.getBoundingClientRect();
          return (
            rect.top >= 64 &&
            rect.left >= 24 &&
            rect.right <= window.innerWidth - 24 &&
            rect.bottom <= window.innerHeight - 64
          );
        }),
      ),
    )
    .toBe(true);
  await expect(
    page.locator(
      "[data-nextjs-dialog], .vite-error-overlay, #webpack-dev-server-client-overlay",
    ),
  ).toHaveCount(0);
  expect(browserErrors).toEqual([]);
  await page.screenshot({ path: "test-results/v1-branching-graph.png" });
});
