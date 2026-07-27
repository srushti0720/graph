import type { CanvasPosition, Turn } from "@/domain/graph/types";

const HORIZONTAL_GAP = 560;
const VERTICAL_GAP = 540;
const CARD_COLLISION_WIDTH = 470;
const CARD_COLLISION_HEIGHT = 470;
const ROW_SEQUENCE = [0, 1, -1, 2, -2, 3, -3, 4, -4];

function collides(candidate: CanvasPosition, existingTurns: Turn[]): boolean {
  return existingTurns.some(
    ({ position }) =>
      Math.abs(position.x - candidate.x) < CARD_COLLISION_WIDTH &&
      Math.abs(position.y - candidate.y) < CARD_COLLISION_HEIGHT,
  );
}

export function placeChild(
  parent: Turn,
  existingTurns: Turn[],
): CanvasPosition {
  for (let column = 1; column <= 4; column += 1) {
    for (const row of ROW_SEQUENCE) {
      const candidate = {
        x: parent.position.x + HORIZONTAL_GAP * column,
        y: parent.position.y + VERTICAL_GAP * row,
      };

      if (!collides(candidate, existingTurns)) {
        return candidate;
      }
    }
  }

  return {
    x: parent.position.x + HORIZONTAL_GAP,
    y: parent.position.y + VERTICAL_GAP * existingTurns.length,
  };
}
