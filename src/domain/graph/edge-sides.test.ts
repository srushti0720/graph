import { describe, expect, it } from "vitest";

import {
  getFacingSides,
  routeNodeConnection,
} from "@/domain/graph/edge-sides";
import type { NodeConnection } from "@/domain/graph/types";

describe("getFacingSides", () => {
  it("faces right when the target is to the right", () => {
    expect(
      getFacingSides({ x: 0, y: 0 }, { x: 500, y: 300 }),
    ).toEqual({
      source: "right",
      target: "left",
    });
  });

  it("flips both endpoints when the target moves left", () => {
    expect(
      getFacingSides({ x: 500, y: 0 }, { x: -100, y: 300 }),
    ).toEqual({
      source: "left",
      target: "right",
    });
  });

  it("faces down when the target is below", () => {
    expect(
      getFacingSides({ x: 100, y: 0 }, { x: 140, y: 500 }),
    ).toEqual({
      source: "bottom",
      target: "top",
    });
  });

  it("faces up when the target is above", () => {
    expect(
      getFacingSides({ x: 100, y: 500 }, { x: 140, y: 0 }),
    ).toEqual({
      source: "top",
      target: "bottom",
    });
  });
});

describe("routeNodeConnection", () => {
  const connection: NodeConnection = {
    id: "connection-1",
    sourceTurnId: "source",
    targetTurnId: "target",
    sourceAnchor: { side: "right", offset: 0.28 },
    targetAnchor: { side: "left", offset: 0.74 },
    contextActive: false,
    createdAt: 1,
  };

  it.each([
    {
      name: "right",
      target: { x: 600, y: 20 },
      sourceSide: "right",
      targetSide: "left",
    },
    {
      name: "left",
      target: { x: -600, y: 20 },
      sourceSide: "left",
      targetSide: "right",
    },
    {
      name: "below",
      target: { x: 20, y: 600 },
      sourceSide: "bottom",
      targetSide: "top",
    },
    {
      name: "above",
      target: { x: 20, y: -600 },
      sourceSide: "top",
      targetSide: "bottom",
    },
  ])(
    "routes $name while preserving the saved along-edge offsets",
    ({ target, sourceSide, targetSide }) => {
      const routed = routeNodeConnection(
        connection,
        { x: 0, y: 0 },
        target,
      );

      expect(routed.sourceAnchor).toEqual({
        side: sourceSide,
        offset: 0.28,
      });
      expect(routed.targetAnchor).toEqual({
        side: targetSide,
        offset: 0.74,
      });
    },
  );
});
