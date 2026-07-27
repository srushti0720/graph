"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeTypes,
  type NodeChange,
  type NodeTypes,
} from "@xyflow/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { getAccent } from "@/features/workspace/accent-palette";
import { buildAnswerContext } from "@/domain/graph/context";
import {
  getFacingSides,
  routeNodeConnection,
} from "@/domain/graph/edge-sides";
import type {
  ConnectionSide,
  NodeConnectionAnchor,
} from "@/domain/graph/types";
import { BranchComposer } from "@/features/workspace/components/branch-composer";
import {
  ManualConnectionEdge,
  type ManualConnectionFlowEdge,
} from "@/features/workspace/components/manual-connection-edge";
import { RootComposer } from "@/features/workspace/components/root-composer";
import { TurnCard } from "@/features/workspace/components/turn-card";
import type { TurnFlowNode } from "@/features/workspace/flow-types";
import { useWorkspaceStore } from "@/store/workspace-store";
import styles from "@/features/workspace/graph-workspace.module.css";

const NODE_TYPES: NodeTypes = {
  turn: TurnCard,
};

const EDGE_TYPES: EdgeTypes = {
  "manual-connection": ManualConnectionEdge,
};

interface ClientPoint {
  x: number;
  y: number;
}

interface ConnectionGesture {
  sourceTurnId: string;
  sourceAnchor: NodeConnectionAnchor;
  sourcePoint: ClientPoint;
  cursorPoint: ClientPoint;
  targetTurnId: string | null;
  targetAnchor: NodeConnectionAnchor | null;
  targetPoint: ClientPoint | null;
}

const CONNECTION_SNAP_DISTANCE = 18;

function anchorPoint(
  rect: DOMRect,
  anchor: NodeConnectionAnchor,
): ClientPoint {
  const offset = Math.max(0, Math.min(1, anchor.offset));
  if (anchor.side === "left" || anchor.side === "right") {
    return {
      x: anchor.side === "left" ? rect.left : rect.right,
      y: rect.top + rect.height * offset,
    };
  }

  return {
    x: rect.left + rect.width * offset,
    y: anchor.side === "top" ? rect.top : rect.bottom,
  };
}

function connectionTargetAtPoint(
  point: ClientPoint,
  sourceTurnId: string,
): {
  turnId: string;
  anchor: NodeConnectionAnchor;
  point: ClientPoint;
} | null {
  const card = document
    .elementsFromPoint(point.x, point.y)
    .map((element) => element.closest<HTMLElement>("[data-turn-id]"))
    .find((element): element is HTMLElement => Boolean(element));
  const turnId = card?.dataset.turnId;

  if (!card || !turnId || turnId === sourceTurnId) {
    return null;
  }

  const rect = card.getBoundingClientRect();
  const distances: Record<ConnectionSide, number> = {
    left: Math.abs(point.x - rect.left),
    right: Math.abs(rect.right - point.x),
    top: Math.abs(point.y - rect.top),
    bottom: Math.abs(rect.bottom - point.y),
  };
  const side = (Object.entries(distances) as [ConnectionSide, number][])
    .sort((left, right) => left[1] - right[1])[0]?.[0];

  if (!side || distances[side] > CONNECTION_SNAP_DISTANCE) {
    return null;
  }

  const offset =
    side === "left" || side === "right"
      ? (point.y - rect.top) / rect.height
      : (point.x - rect.left) / rect.width;
  const anchor = {
    side,
    offset: Math.max(0, Math.min(1, offset)),
  };

  return { turnId, anchor, point: anchorPoint(rect, anchor) };
}

function previewControlPoint(
  point: ClientPoint,
  side: ConnectionSide,
  distance: number,
): ClientPoint {
  switch (side) {
    case "left":
      return { x: point.x - distance, y: point.y };
    case "right":
      return { x: point.x + distance, y: point.y };
    case "top":
      return { x: point.x, y: point.y - distance };
    case "bottom":
      return { x: point.x, y: point.y + distance };
  }
}

function connectionPreviewPath(gesture: ConnectionGesture): string {
  const end = gesture.targetPoint ?? gesture.cursorPoint;
  const distance = Math.max(
    52,
    Math.min(
      180,
      Math.hypot(
        end.x - gesture.sourcePoint.x,
        end.y - gesture.sourcePoint.y,
      ) * 0.34,
    ),
  );
  const sourceControl = previewControlPoint(
    gesture.sourcePoint,
    gesture.sourceAnchor.side,
    distance,
  );
  const targetControl = gesture.targetAnchor
    ? previewControlPoint(end, gesture.targetAnchor.side, distance)
    : end;

  return `M ${gesture.sourcePoint.x} ${gesture.sourcePoint.y} C ${sourceControl.x} ${sourceControl.y}, ${targetControl.x} ${targetControl.y}, ${end.x} ${end.y}`;
}

function WorkspaceCanvas() {
  const messages = useWorkspaceStore((state) => state.messages);
  const relationships = useWorkspaceStore((state) => state.relationships);
  const connections = useWorkspaceStore((state) => state.connections);
  const turns = useWorkspaceStore((state) => state.turns);
  const turnOrder = useWorkspaceStore((state) => state.turnOrder);
  const branchDraft = useWorkspaceStore((state) => state.branchDraft);
  const lastCreatedTurnId = useWorkspaceStore(
    (state) => state.lastCreatedTurnId,
  );
  const moveTurn = useWorkspaceStore((state) => state.moveTurn);
  const createNodeConnection = useWorkspaceStore(
    (state) => state.createNodeConnection,
  );
  const { fitView } = useReactFlow<TurnFlowNode>();
  const lastCameraSignatureRef = useRef<string | null>(null);
  const connectionGestureRef = useRef<ConnectionGesture | null>(null);
  const [connectionGesture, setConnectionGesture] =
    useState<ConnectionGesture | null>(null);

  const branchRelationships = useMemo(
    () =>
      Object.values(relationships).filter(
        (relationship) => relationship.kind === "branch_from",
      ),
    [relationships],
  );
  const manualConnections = useMemo(
    () => Object.values(connections),
    [connections],
  );
  const routedManualConnections = useMemo(
    () =>
      manualConnections.map((connection) => {
        const sourceTurn = turns[connection.sourceTurnId];
        const targetTurn = turns[connection.targetTurnId];
        if (!sourceTurn || !targetTurn) {
          return connection;
        }

        return routeNodeConnection(
          connection,
          sourceTurn.position,
          targetTurn.position,
        );
      }),
    [manualConnections, turns],
  );
  const turnByResponseId = useMemo(
    () =>
      new Map(
        Object.values(turns).map((turn) => [turn.responseId, turn]),
      ),
    [turns],
  );
  const turnByQuestionId = useMemo(
    () =>
      new Map(
        Object.values(turns).map((turn) => [turn.questionId, turn]),
      ),
    [turns],
  );

  const handleConnectionStart = useCallback(
    (
      sourceTurnId: string,
      sourceAnchor: NodeConnectionAnchor,
      sourcePoint: ClientPoint,
    ) => {
      const nextGesture: ConnectionGesture = {
        sourceTurnId,
        sourceAnchor,
        sourcePoint,
        cursorPoint: sourcePoint,
        targetTurnId: null,
        targetAnchor: null,
        targetPoint: null,
      };
      connectionGestureRef.current = nextGesture;
      setConnectionGesture(nextGesture);
    },
    [],
  );

  const handleConnectionMove = useCallback((point: ClientPoint) => {
    const current = connectionGestureRef.current;
    if (!current) {
      return;
    }

    const target = connectionTargetAtPoint(point, current.sourceTurnId);
    const nextGesture: ConnectionGesture = {
      ...current,
      cursorPoint: point,
      targetTurnId: target?.turnId ?? null,
      targetAnchor: target?.anchor ?? null,
      targetPoint: target?.point ?? null,
    };
    connectionGestureRef.current = nextGesture;
    setConnectionGesture(nextGesture);
  }, []);

  const handleConnectionEnd = useCallback(
    (point: ClientPoint) => {
      const current = connectionGestureRef.current;
      if (!current) {
        return;
      }

      const target = connectionTargetAtPoint(point, current.sourceTurnId);
      if (target) {
        createNodeConnection(
          current.sourceTurnId,
          target.turnId,
          current.sourceAnchor,
          target.anchor,
        );
      }

      connectionGestureRef.current = null;
      setConnectionGesture(null);
    },
    [createNodeConnection],
  );

  const handleConnectionCancel = useCallback(() => {
    connectionGestureRef.current = null;
    setConnectionGesture(null);
  }, []);

  const flowNodes = useMemo<TurnFlowNode[]>(
    () =>
      turnOrder.flatMap((turnId) => {
        const turn = turns[turnId];
        const question = turn ? messages[turn.questionId] : undefined;
        const response = turn ? messages[turn.responseId] : undefined;
        const context = turn
          ? buildAnswerContext(
              {
                messages,
                relationships,
                connections,
                turns,
                turnOrder,
              },
              turn.id,
              turn.id,
            )
          : null;

        if (!turn || !question || !response || !context) {
          return [];
        }

        const branches = branchRelationships.filter(
          (relationship) =>
            relationship.sourceMessageId === response.id,
        );
        const branchSides = Object.fromEntries(
          branches.map((relationship) => {
            const targetTurn = turnByQuestionId.get(
              relationship.targetMessageId,
            );
            const side = targetTurn
              ? getFacingSides(turn.position, targetTurn.position).source
              : "right";
            return [relationship.id, side];
          }),
        );
        const incomingBranch = branchRelationships.find(
          (relationship) =>
            relationship.targetMessageId === question.id,
        );
        const parentTurn = incomingBranch
          ? turnByResponseId.get(incomingBranch.sourceMessageId)
          : undefined;
        const incomingBranchSide = parentTurn
          ? getFacingSides(parentTurn.position, turn.position).target
          : null;

        return [
          {
            id: turn.id,
            type: "turn",
            position: turn.position,
            dragHandle: ".turn-drag-handle",
            data: {
              question,
              response,
              depth: turn.depth,
              branches,
              branchSides,
              incomingBranchSide,
              branchDraft:
                branchDraft?.sourceTurnId === turn.id ? branchDraft : null,
              context,
              connections: routedManualConnections.filter(
                (connection) => connection.sourceTurnId === turn.id,
              ),
              incomingConnections: routedManualConnections.filter(
                (connection) => connection.targetTurnId === turn.id,
              ),
              connectionGestureSource:
                connectionGesture?.sourceTurnId === turn.id,
              connectionGestureTarget:
                connectionGesture?.targetTurnId === turn.id,
              onConnectionStart: handleConnectionStart,
              onConnectionMove: handleConnectionMove,
              onConnectionEnd: handleConnectionEnd,
              onConnectionCancel: handleConnectionCancel,
            },
          },
        ];
      }),
    [
      branchDraft,
      branchRelationships,
      connections,
      connectionGesture,
      handleConnectionCancel,
      handleConnectionEnd,
      handleConnectionMove,
      handleConnectionStart,
      messages,
      relationships,
      routedManualConnections,
      turnOrder,
      turnByQuestionId,
      turnByResponseId,
      turns,
    ],
  );

  const flowEdges = useMemo<Edge[]>(() => {
    const branchEdges = branchRelationships.flatMap((relationship) => {
      const sourceTurn = turnByResponseId.get(
        relationship.sourceMessageId,
      );
      const targetTurn = turnByQuestionId.get(
        relationship.targetMessageId,
      );

      if (!sourceTurn || !targetTurn) {
        return [];
      }

      const accent = getAccent(relationship.accentIndex ?? 0);
      const sides = getFacingSides(
        sourceTurn.position,
        targetTurn.position,
      );
      return [
        {
          id: relationship.id,
          source: sourceTurn.id,
          target: targetTurn.id,
          sourceHandle: `branch-${relationship.id}-${sides.source}`,
          targetHandle: `target-${sides.target}`,
          type: "default",
          interactionWidth: 28,
          style: {
            stroke: accent.strong,
            strokeWidth: 1.75,
          },
        },
      ];
    });

    const connectionEdges: ManualConnectionFlowEdge[] =
      routedManualConnections.flatMap((connection) => {
        if (
          !turns[connection.sourceTurnId] ||
          !turns[connection.targetTurnId]
        ) {
          return [];
        }

        const color = connection.contextActive ? "#667b60" : "#9ca39a";
        return [
          {
            id: connection.id,
            source: connection.sourceTurnId,
            target: connection.targetTurnId,
            sourceHandle: `manual-source-${connection.id}`,
            targetHandle: `manual-target-${connection.id}`,
            type: "manual-connection",
            data: { connection },
            interactionWidth: 28,
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color,
              height: 14,
              width: 14,
            },
            selectable: true,
            style: {
              stroke: color,
              strokeDasharray: connection.contextActive ? undefined : "5 6",
              strokeOpacity: connection.contextActive ? 0.95 : 0.72,
              strokeWidth: connection.contextActive ? 2 : 1.5,
            },
            zIndex: connection.contextActive ? 2 : 0,
          },
        ];
      });

    return [...branchEdges, ...connectionEdges];
  }, [
    branchRelationships,
    routedManualConnections,
    turnByQuestionId,
    turnByResponseId,
    turns,
  ]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<TurnFlowNode>[]) => {
      for (const change of changes) {
        if (change.type === "position" && change.position) {
          moveTurn(change.id, change.position);
        }
      }
    },
    [moveTurn],
  );

  useEffect(() => {
    if (!lastCreatedTurnId) {
      return;
    }

    const createdTurn = turns[lastCreatedTurnId];
    const createdStatus = createdTurn
      ? messages[createdTurn.responseId]?.status
      : undefined;
    const cameraSignature = `${lastCreatedTurnId}:${createdStatus ?? "missing"}:${flowNodes.length}`;

    if (
      !flowNodes.some((node) => node.id === lastCreatedTurnId) ||
      lastCameraSignatureRef.current === cameraSignature
    ) {
      return;
    }

    lastCameraSignatureRef.current = cameraSignature;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let fitFrame = 0;
    const measureFrame = window.requestAnimationFrame(() => {
      fitFrame = window.requestAnimationFrame(() => {
        void fitView({
          nodes: flowNodes,
          padding: flowNodes.length === 1 ? 0.45 : 0.18,
          minZoom: 0.28,
          maxZoom: flowNodes.length === 1 ? 1 : 0.9,
          duration: reduceMotion ? 0 : 260,
        });
      });
    });

    return () => {
      window.cancelAnimationFrame(measureFrame);
      window.cancelAnimationFrame(fitFrame);
    };
  }, [
    fitView,
    flowNodes,
    lastCreatedTurnId,
    messages,
    turns,
  ]);

  return (
    <main className={styles.workspace}>
      <ReactFlow<TurnFlowNode>
        colorMode="light"
        defaultEdgeOptions={{ selectable: false }}
        edgeTypes={EDGE_TYPES}
        edges={flowEdges}
        elementsSelectable
        maxZoom={1.6}
        minZoom={0.2}
        nodeTypes={NODE_TYPES}
        nodes={flowNodes}
        nodesConnectable={false}
        onNodesChange={handleNodesChange}
        panOnDrag
        panOnScroll
        proOptions={{ hideAttribution: true }}
        selectionOnDrag={false}
        zoomOnDoubleClick={false}
        zoomOnPinch
        zoomOnScroll={false}
      >
        <Background
          color="#9da39b"
          gap={24}
          size={1}
          variant={BackgroundVariant.Dots}
        />

        <Panel className={styles.brandPanel} position="top-left">
          <span className={styles.logoMark} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className={styles.wordmark}>graph</span>
          <span className={styles.version}>v3</span>
        </Panel>

        <Panel className={styles.guidePanel} position="top-right">
          <span>Drag to move</span>
          <i />
          <span>Scroll to pan</span>
          <i />
          <span>Select text to branch</span>
          <i />
          <span>Drag card edges to connect</span>
        </Panel>

        <Panel className={styles.countPanel} position="bottom-right">
          <span className={styles.liveDot} />
          {turnOrder.length === 0
            ? "Ready for your first thought"
            : `${turnOrder.length} ${
                turnOrder.length === 1 ? "turn" : "turns"
              } on this canvas`}
        </Panel>

        <Controls
          className={styles.controls}
          position="bottom-left"
          showInteractive={false}
        />
      </ReactFlow>

      {connectionGesture ? (
        <svg
          aria-hidden="true"
          className={styles.connectionPreview}
          data-testid="connection-preview"
        >
          <path d={connectionPreviewPath(connectionGesture)} />
          <circle
            cx={
              (connectionGesture.targetPoint ??
                connectionGesture.cursorPoint).x
            }
            cy={
              (connectionGesture.targetPoint ??
                connectionGesture.cursorPoint).y
            }
            r="3.5"
          />
        </svg>
      ) : null}

      {turnOrder.length === 0 ? <RootComposer /> : null}
      <BranchComposer />

      <div className={styles.srStatus} aria-live="polite">
        {turnOrder.length} conversation turns on the canvas.
      </div>
    </main>
  );
}

export function GraphWorkspace() {
  return (
    <ReactFlowProvider>
      <WorkspaceCanvas />
    </ReactFlowProvider>
  );
}
