"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type NodeChange,
  type NodeTypes,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { getAccent } from "@/features/workspace/accent-palette";
import { buildAnswerContext } from "@/domain/graph/context";
import { BranchComposer } from "@/features/workspace/components/branch-composer";
import { RootComposer } from "@/features/workspace/components/root-composer";
import { TurnCard } from "@/features/workspace/components/turn-card";
import type { TurnFlowNode } from "@/features/workspace/flow-types";
import { useWorkspaceStore } from "@/store/workspace-store";
import styles from "@/features/workspace/graph-workspace.module.css";

const NODE_TYPES: NodeTypes = {
  turn: TurnCard,
};

function WorkspaceCanvas() {
  const messages = useWorkspaceStore((state) => state.messages);
  const relationships = useWorkspaceStore((state) => state.relationships);
  const turns = useWorkspaceStore((state) => state.turns);
  const turnOrder = useWorkspaceStore((state) => state.turnOrder);
  const branchDraft = useWorkspaceStore((state) => state.branchDraft);
  const lastCreatedTurnId = useWorkspaceStore(
    (state) => state.lastCreatedTurnId,
  );
  const moveTurn = useWorkspaceStore((state) => state.moveTurn);
  const { fitView } = useReactFlow<TurnFlowNode>();
  const lastCameraSignatureRef = useRef<string | null>(null);

  const branchRelationships = useMemo(
    () =>
      Object.values(relationships).filter(
        (relationship) => relationship.kind === "branch_from",
      ),
    [relationships],
  );

  const flowNodes = useMemo<TurnFlowNode[]>(
    () =>
      turnOrder.flatMap((turnId) => {
        const turn = turns[turnId];
        const question = turn ? messages[turn.questionId] : undefined;
        const response = turn ? messages[turn.responseId] : undefined;
        const context = turn
          ? buildAnswerContext(
              { messages, relationships, turns, turnOrder },
              turn.id,
            )
          : null;

        if (!turn || !question || !response || !context) {
          return [];
        }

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
              branches: branchRelationships.filter(
                (relationship) =>
                  relationship.sourceMessageId === response.id,
              ),
              branchDraft:
                branchDraft?.sourceTurnId === turn.id ? branchDraft : null,
              context,
            },
          },
        ];
      }),
    [
      branchDraft,
      branchRelationships,
      messages,
      relationships,
      turnOrder,
      turns,
    ],
  );

  const flowEdges = useMemo<Edge[]>(() => {
    const sourceTurnByResponseId = new Map(
      Object.values(turns).map((turn) => [turn.responseId, turn]),
    );
    const targetTurnByQuestionId = new Map(
      Object.values(turns).map((turn) => [turn.questionId, turn]),
    );

    return branchRelationships.flatMap((relationship) => {
      const sourceTurn = sourceTurnByResponseId.get(
        relationship.sourceMessageId,
      );
      const targetTurn = targetTurnByQuestionId.get(
        relationship.targetMessageId,
      );

      if (!sourceTurn || !targetTurn) {
        return [];
      }

      const accent = getAccent(relationship.accentIndex ?? 0);
      return [
        {
          id: relationship.id,
          source: sourceTurn.id,
          target: targetTurn.id,
          sourceHandle: `branch-${relationship.id}`,
          targetHandle: "target",
          type: "default",
          interactionWidth: 28,
          style: {
            stroke: accent.strong,
            strokeWidth: 1.75,
          },
        },
      ];
    });
  }, [branchRelationships, turns]);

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
          <span className={styles.version}>v2</span>
        </Panel>

        <Panel className={styles.guidePanel} position="top-right">
          <span>Drag to move</span>
          <i />
          <span>Scroll to pan</span>
          <i />
          <span>Select text to branch</span>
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
