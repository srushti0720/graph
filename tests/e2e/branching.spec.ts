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

test("routes branch endpoints to the nearest horizontal or vertical sides", async ({
  page,
}) => {
  await page.goto("/");
  const rootInput = page.getByTestId("root-input");
  await rootInput.fill("Show me a branch that can move.");
  await rootInput.press("Enter");

  const rootCard = page.locator("[data-testid^='turn-card-']").first();
  const rootResponse = rootCard.locator("[data-response-body]");
  await expect(rootResponse).toContainText("local context anchor");
  await selectPhrase(page, rootResponse, "local context anchor");
  await submitBranch(page, "Move this branch around.");

  const cards = page.locator("[data-testid^='turn-card-']");
  await expect(cards).toHaveCount(2);
  const childCard = cards.nth(1);
  await expect(
    rootCard.locator(
      "[data-testid^='branch-source-right-'][data-active='true']",
    ),
  ).toHaveCount(1);
  await expect(
    childCard.locator(
      "[data-testid^='branch-target-left-'][data-active='true']",
    ),
  ).toHaveCount(1);

  const rootBox = await rootCard.boundingBox();
  const childBox = await childCard.boundingBox();
  const childHeader = await childCard
    .locator(".turn-drag-handle")
    .boundingBox();
  if (!rootBox || !childBox || !childHeader) {
    throw new Error("Could not measure turn cards for dragging.");
  }

  const startX = childHeader.x + childHeader.width / 2;
  const startY = childHeader.y + childHeader.height / 2;
  const endX = Math.max(32, rootBox.x - childBox.width / 2);

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(endX, startY, { steps: 18 });
  await page.mouse.up();

  await expect(
    rootCard.locator(
      "[data-testid^='branch-source-left-'][data-active='true']",
    ),
  ).toHaveCount(1);
  await expect(
    childCard.locator(
      "[data-testid^='branch-target-right-'][data-active='true']",
    ),
  ).toHaveCount(1);

  const rootBoxAfterHorizontalMove = await rootCard.boundingBox();
  const childHeaderForDownMove = await childCard
    .locator(".turn-drag-handle")
    .boundingBox();
  if (!rootBoxAfterHorizontalMove || !childHeaderForDownMove) {
    throw new Error("Could not measure turn cards for vertical dragging.");
  }

  await page.mouse.move(
    childHeaderForDownMove.x + childHeaderForDownMove.width / 2,
    childHeaderForDownMove.y + childHeaderForDownMove.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    rootBoxAfterHorizontalMove.x + rootBoxAfterHorizontalMove.width / 2,
    Math.min(
      900,
      rootBoxAfterHorizontalMove.y +
        rootBoxAfterHorizontalMove.height +
        180,
    ),
    { steps: 18 },
  );
  await page.mouse.up();

  await expect(
    rootCard.locator(
      "[data-testid^='branch-source-bottom-'][data-active='true']",
    ),
  ).toHaveCount(1);
  await expect(
    childCard.locator(
      "[data-testid^='branch-target-top-'][data-active='true']",
    ),
  ).toHaveCount(1);

  const rootBoxAfterDownMove = await rootCard.boundingBox();
  const childHeaderForUpMove = await childCard
    .locator(".turn-drag-handle")
    .boundingBox();
  if (!rootBoxAfterDownMove || !childHeaderForUpMove) {
    throw new Error("Could not measure turn cards for upward dragging.");
  }

  await page.mouse.move(
    childHeaderForUpMove.x + childHeaderForUpMove.width / 2,
    childHeaderForUpMove.y + childHeaderForUpMove.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    rootBoxAfterDownMove.x + rootBoxAfterDownMove.width / 2,
    60,
    { steps: 24 },
  );
  await page.mouse.up();

  await expect(
    rootCard.locator(
      "[data-testid^='branch-source-top-'][data-active='true']",
    ),
  ).toHaveCount(1);
  await expect(
    childCard.locator(
      "[data-testid^='branch-target-bottom-'][data-active='true']",
    ),
  ).toHaveCount(1);
});

async function submitBranch(page: Page, question: string) {
  const input = page.getByTestId("branch-input");
  await input.fill(question);
  await input.press("Enter");
}

async function dragConnection(
  page: Page,
  sourceCard: Locator,
  targetCard: Locator,
) {
  const source = sourceCard.locator(
    "[data-testid^='connection-zone-right-']",
  );
  const target = targetCard.locator(
    "[data-testid^='connection-zone-left-']",
  );
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  await source.hover();
  await expect(
    sourceCard.locator("[data-testid^='connection-outline-']"),
  ).toHaveAttribute("data-active", "true");
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!sourceBox || !targetBox) {
    throw new Error("Could not measure card connection edges.");
  }

  await page.mouse.move(
    sourceBox.x + sourceBox.width / 2,
    sourceBox.y + sourceBox.height * 0.32,
  );
  await page.mouse.down();
  await expect(page.getByTestId("connection-preview")).toBeVisible();
  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    targetBox.y + targetBox.height * 0.68,
    { steps: 20 },
  );
  await expect(
    targetCard.locator("[data-testid^='connection-outline-']"),
  ).toHaveAttribute("data-active", "true");
  await page.mouse.up();

  return {
    sourcePoint: {
      x: sourceBox.x + sourceBox.width / 2,
      y: sourceBox.y + sourceBox.height * 0.32,
    },
    targetPoint: {
      x: targetBox.x + targetBox.width / 2,
      y: targetBox.y + targetBox.height * 0.68,
    },
  };
}

async function clickConnectionLine(page: Page) {
  const point = await page
    .locator("[data-testid^='manual-edge-hit-']")
    .evaluate((element) => {
      const path = element as SVGPathElement;
      const localPoint = path.getPointAtLength(path.getTotalLength() * 0.12);
      const matrix = path.getScreenCTM();
      if (!matrix) {
        throw new Error("Connection path has no screen transform.");
      }

      const screenPoint = new DOMPoint(localPoint.x, localPoint.y).matrixTransform(
        matrix,
      );
      const hitTarget = document.elementFromPoint(
        screenPoint.x,
        screenPoint.y,
      );
      return {
        x: screenPoint.x,
        y: screenPoint.y,
        hitTestId:
          hitTarget instanceof Element
            ? hitTarget.getAttribute("data-testid") ??
              `${hitTarget.tagName}.${hitTarget.getAttribute("class") ?? ""}:${
                hitTarget === path ? "same" : "other"
              }:${hitTarget.getAttribute("d") ?? ""}`
            : "none",
      };
    });

  if (!point.hitTestId.includes("manual-edge-hit")) {
    throw new Error(`Connection hit area missed: ${point.hitTestId}`);
  }
  await page.mouse.click(point.x, point.y);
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

test("creates, labels, activates, and deletes a manual connection", async ({
  page,
}) => {
  await page.goto("/");
  const rootInput = page.getByTestId("root-input");
  await rootInput.fill("How do these ideas relate?");
  await rootInput.press("Enter");

  const rootCard = page.locator("[data-testid^='turn-card-']").first();
  const rootResponse = rootCard.locator("[data-response-body]");
  await expect(rootResponse).toContainText("local context anchor");
  await selectPhrase(page, rootResponse, "local context anchor");
  await submitBranch(page, "What is connected to this idea?");

  const cards = page.locator("[data-testid^='turn-card-']");
  await expect(cards).toHaveCount(2);
  const childCard = cards.nth(1);
  const connectionPoints = await dragConnection(page, rootCard, childCard);

  const manualEdge = page.locator(
    "[data-testid^='manual-edge-']:not([data-testid^='manual-edge-hit-'])",
  );
  await expect(manualEdge).toHaveCount(1);
  await expect(manualEdge).toHaveAttribute("data-context-active", "false");
  await expect
    .poll(async () => {
      const sourceAnchor = await rootCard
        .locator("[data-testid^='connection-source-']")
        .boundingBox();
      const targetAnchor = await childCard
        .locator("[data-testid^='connection-target-']")
        .boundingBox();
      if (!sourceAnchor || !targetAnchor) {
        return Number.POSITIVE_INFINITY;
      }

      return Math.max(
        Math.abs(
          sourceAnchor.x +
            sourceAnchor.width / 2 -
            connectionPoints.sourcePoint.x,
        ),
        Math.abs(
          sourceAnchor.y +
            sourceAnchor.height / 2 -
            connectionPoints.sourcePoint.y,
        ),
        Math.abs(
          targetAnchor.x +
            targetAnchor.width / 2 -
            connectionPoints.targetPoint.x,
        ),
        Math.abs(
          targetAnchor.y +
            targetAnchor.height / 2 -
            connectionPoints.targetPoint.y,
        ),
      );
    })
    .toBeLessThan(3);

  const rootBoxForManualRoute = await rootCard.boundingBox();
  const childHeaderForManualRoute = await childCard
    .locator(".turn-drag-handle")
    .boundingBox();
  if (!rootBoxForManualRoute || !childHeaderForManualRoute) {
    throw new Error("Could not measure cards for manual edge routing.");
  }

  await page.mouse.move(
    childHeaderForManualRoute.x + childHeaderForManualRoute.width / 2,
    childHeaderForManualRoute.y + childHeaderForManualRoute.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    rootBoxForManualRoute.x + rootBoxForManualRoute.width / 2,
    Math.min(
      900,
      rootBoxForManualRoute.y + rootBoxForManualRoute.height + 180,
    ),
    { steps: 18 },
  );
  await page.mouse.up();

  await expect(
    rootCard.locator("[data-testid^='connection-source-']"),
  ).toHaveAttribute("data-side", "bottom");
  await expect(
    childCard.locator("[data-testid^='connection-target-']"),
  ).toHaveAttribute("data-side", "top");

  const rootBoxForReset = await rootCard.boundingBox();
  const childHeaderForReset = await childCard
    .locator(".turn-drag-handle")
    .boundingBox();
  if (!rootBoxForReset || !childHeaderForReset) {
    throw new Error("Could not restore cards after manual edge routing.");
  }

  await page.mouse.move(
    childHeaderForReset.x + childHeaderForReset.width / 2,
    childHeaderForReset.y + childHeaderForReset.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    Math.min(1320, rootBoxForReset.x + rootBoxForReset.width + 330),
    rootBoxForReset.y + 34,
    { steps: 18 },
  );
  await page.mouse.up();

  await expect(
    rootCard.locator("[data-testid^='connection-source-']"),
  ).toHaveAttribute("data-side", "right");
  await expect(
    childCard.locator("[data-testid^='connection-target-']"),
  ).toHaveAttribute("data-side", "left");

  await rootCard.getByText("Context", { exact: true }).click();
  await expect(rootCard.getByText("No active linked context")).toBeVisible();
  await rootCard.getByText("Context", { exact: true }).click();

  const edgeEditorButton = page.locator(
    "[data-testid^='connection-editor-']",
  );
  await edgeEditorButton.click();
  await page.getByTestId("connection-label-input").fill("supports");
  await page.getByRole("button", { name: "Save label" }).click();
  await expect(edgeEditorButton).toContainText("supports");

  await clickConnectionLine(page);
  await expect(manualEdge).toHaveAttribute("data-context-active", "true");

  await rootCard.getByText("Context", { exact: true }).click();
  const contextInspector = rootCard.locator(
    "[data-testid^='context-inspector-']",
  );
  await expect(contextInspector).toContainText("In context");
  await expect(contextInspector).toContainText(
    "What is connected to this idea?",
  );
  await rootCard.getByText("Context", { exact: true }).click();

  await edgeEditorButton.click();
  await page
    .getByTestId("connection-editor-popover")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(manualEdge).toHaveCount(0);
});

test("deletes a middle card and merges its branches and connections", async ({
  page,
}) => {
  await page.goto("/");
  const rootInput = page.getByTestId("root-input");
  await rootInput.fill("Create a chain I can simplify.");
  await rootInput.press("Enter");

  const cards = page.locator("[data-testid^='turn-card-']");
  const rootCard = cards.nth(0);
  const rootResponse = rootCard.locator("[data-response-body]");
  await expect(rootResponse).toContainText("local context anchor");
  await selectPhrase(page, rootResponse, "local context anchor");
  await submitBranch(page, "This is the middle card.");

  const middleCard = cards.nth(1);
  const middleResponse = middleCard.locator("[data-response-body]");
  await expect(middleResponse).toContainText("compact statement of intent");
  await selectPhrase(page, middleResponse, "compact statement of intent");
  await submitBranch(page, "This descendant must survive.");

  await expect(cards).toHaveCount(3);
  const leafCard = cards.nth(2);
  const leafCardTestId = await leafCard.getAttribute("data-testid");
  if (!leafCardTestId) {
    throw new Error("Leaf card has no stable test id.");
  }
  await dragConnection(page, rootCard, middleCard);
  await dragConnection(page, middleCard, leafCard);
  await expect(
    page.locator(
      "[data-testid^='manual-edge-']:not([data-testid^='manual-edge-hit-'])",
    ),
  ).toHaveCount(2);
  await expect(
    page.getByText("Select any phrase to branch", { exact: true }),
  ).toHaveCount(0);

  await middleCard.getByTestId(/^delete-turn-/).click();
  await expect(page.getByTestId("delete-turn-dialog")).toBeVisible();
  await expect(page.getByTestId("delete-turn-dialog")).toContainText(
    "merged into the surrounding graph",
  );
  await page.getByTestId("confirm-delete-turn").click();

  await expect(cards).toHaveCount(2);
  await expect(page.getByText("This is the middle card.")).toHaveCount(0);
  const survivingLeafCard = page.getByTestId(leafCardTestId);
  await expect(survivingLeafCard).toContainText(
    "This descendant must survive.",
  );
  await expect(
    survivingLeafCard.getByText("Depth 1", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(
      "[data-testid^='manual-edge-']:not([data-testid^='manual-edge-hit-'])",
    ),
  ).toHaveCount(1);
});
