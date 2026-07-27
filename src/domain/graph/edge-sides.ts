import type {
  CanvasPosition,
  ConnectionSide,
  NodeConnection,
} from "@/domain/graph/types";

export type { ConnectionSide } from "@/domain/graph/types";

export interface FacingSides {
  source: ConnectionSide;
  target: ConnectionSide;
}

export function getFacingSides(
  source: CanvasPosition,
  target: CanvasPosition,
): FacingSides {
  const deltaX = target.x - source.x;
  const deltaY = target.y - source.y;

  if (Math.abs(deltaY) > Math.abs(deltaX)) {
    return deltaY < 0
      ? { source: "top", target: "bottom" }
      : { source: "bottom", target: "top" };
  }

  return deltaX < 0
    ? { source: "left", target: "right" }
    : { source: "right", target: "left" };
}

export function routeNodeConnection(
  connection: NodeConnection,
  sourcePosition: CanvasPosition,
  targetPosition: CanvasPosition,
): NodeConnection {
  const sides = getFacingSides(sourcePosition, targetPosition);
  return {
    ...connection,
    sourceAnchor: {
      side: sides.source,
      offset: connection.sourceAnchor?.offset ?? 0.5,
    },
    targetAnchor: {
      side: sides.target,
      offset: connection.targetAnchor?.offset ?? 0.5,
    },
  };
}
