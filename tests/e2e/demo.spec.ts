import { expect, test } from "@playwright/test";

test("sizes the large play button to the composer", async ({ page }) => {
  await page.goto("/");

  const button = await page.getByTestId("play-demo-large").boundingBox();
  const composer = await page.locator("form").boundingBox();
  if (!button || !composer) {
    throw new Error("Could not measure the composer row.");
  }

  expect(button.height).toBeCloseTo(composer.height, 0);
  expect(button.y).toBeCloseTo(composer.y, 0);
});

test("plays the recorded demo into a four-card graph", async ({ page }) => {
  await page.goto("/");

  await page.getByTestId("play-demo").click();

  const cards = page.locator("[data-testid^='turn-card-']");
  await expect(cards).toHaveCount(4, { timeout: 60_000 });

  // The canvas freezes on its final state; the panel offers the way back.
  const backButton = page.getByTestId("demo-back");
  await expect(backButton).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("play-demo")).toHaveCount(0);

  // The opening question, two follow-ups from it, one follow-up of a follow-up.
  await expect(page.locator("[data-turn-id][data-depth='0']")).toHaveCount(1);
  await expect(page.locator("[data-turn-id][data-depth='1']")).toHaveCount(2);
  await expect(page.locator("[data-turn-id][data-depth='2']")).toHaveCount(1);

  // Both root follow-ups stay anchored to the passage that produced them.
  const rootCard = page.locator("[data-turn-id][data-depth='0']");
  await expect(rootCard.locator("[data-highlight-id]")).toHaveCount(2);
  await expect(rootCard).toContainText("decision fatigue");
  await expect(rootCard).toContainText("intuitive navigation");

  // Three branch connectors plus the one manual connection.
  await expect(page.locator(".react-flow__edge")).toHaveCount(4);

  const manualEdge = page.locator(
    "[data-testid^='manual-edge-']:not([data-testid^='manual-edge-hit-'])",
  );
  await expect(manualEdge).toHaveCount(1);
  await expect(manualEdge).toHaveAttribute("data-context-active", "true");
  await expect(page.locator("[data-testid^='connection-editor-']")).toContainText(
    "informs",
  );

  // The moved sibling clears the card above it, so the connector is readable.
  const siblings = page.locator("[data-turn-id][data-depth='1']");
  const upper = await siblings.nth(0).boundingBox();
  const lower = await siblings.nth(1).boundingBox();
  if (!upper || !lower) {
    throw new Error("Could not measure the sibling cards.");
  }
  expect(lower.y).toBeGreaterThan(upper.y + upper.height);

  await backButton.click();
  await expect(page.getByTestId("root-input")).toBeVisible();
  await expect(cards).toHaveCount(0);
  await expect(page.getByTestId("play-demo-large")).toBeVisible();
});
