"use client";

import type { ViewportRect } from "@/domain/graph/types";
import type { ConnectionSide } from "@/domain/graph/edge-sides";
import { rangeToSelectionAnchor } from "@/domain/graph/selection";
import { getAccent } from "@/features/workspace/accent-palette";
import type { TurnFlowNode } from "@/features/workspace/flow-types";
import { useWorkspaceStore } from "@/store/workspace-store";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import {
  Handle,
  Position,
  useUpdateNodeInternals,
  type NodeProps,
} from "@xyflow/react";
import clsx from "clsx";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  HighlightedText,
  type TextHighlight,
} from "@/features/workspace/components/highlighted-text";
import styles from "@/features/workspace/components/turn-card.module.css";

const CONNECTION_SIDES: ConnectionSide[] = [
  "left",
  "right",
  "top",
  "bottom",
];

function toFlowPosition(side: ConnectionSide): Position {
  switch (side) {
    case "left":
      return Position.Left;
    case "right":
      return Position.Right;
    case "top":
      return Position.Top;
    case "bottom":
      return Position.Bottom;
  }
}

function anchorStyle(side: ConnectionSide, offset: number) {
  const position = `${Math.max(0, Math.min(1, offset)) * 100}%`;
  return side === "left" || side === "right"
    ? { top: position }
    : { left: position };
}

function pointOnCardEdge(
  rect: DOMRect,
  side: ConnectionSide,
  clientX: number,
  clientY: number,
) {
  const offset =
    side === "left" || side === "right"
      ? Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
      : Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));

  return {
    anchor: { side, offset },
    point:
      side === "left" || side === "right"
        ? {
            x: side === "left" ? rect.left : rect.right,
            y: rect.top + rect.height * offset,
          }
        : {
            x: rect.left + rect.width * offset,
            y: side === "top" ? rect.top : rect.bottom,
          },
  };
}

function toViewportRect(rect: DOMRect): ViewportRect {
  return {
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    x: rect.x,
    y: rect.y,
  };
}

function AnswerSkeleton() {
  return (
    <div className={styles.skeleton} aria-label="Writing an answer">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

function TrashIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="12"
      viewBox="0 0 16 16"
      width="12"
    >
      <path
        d="M3.5 4.5h9M6 4.5V3.25h4V4.5m1.5 0-.45 8.25H4.95L4.5 4.5m2.25 2.25v3.75m2.5-3.75v3.75"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.3"
      />
    </svg>
  );
}

export function TurnCard({
  id,
  data,
  selected,
}: NodeProps<TurnFlowNode>) {
  const cardRef = useRef<HTMLElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const openDraftFrameRef = useRef<number | null>(null);
  const [handlePositions, setHandlePositions] = useState<
    Record<string, { left: number; top: number }>
  >({});
  const [hoveredConnectionSide, setHoveredConnectionSide] =
    useState<ConnectionSide | null>(null);
  const openBranchDraft = useWorkspaceStore(
    (state) => state.openBranchDraft,
  );
  const deleteTurn = useWorkspaceStore((state) => state.deleteTurn);
  const updateNodeInternals = useUpdateNodeInternals();

  const highlights = useMemo<TextHighlight[]>(() => {
    const savedHighlights: TextHighlight[] = data.branches.flatMap((relationship) =>
      relationship.anchor
        ? [
            {
              id: relationship.id,
              anchor: relationship.anchor,
              accentIndex: relationship.accentIndex ?? 0,
            },
          ]
        : [],
    );

    if (
      data.branchDraft &&
      data.branchDraft.sourceTurnId === id &&
      data.branchDraft.anchor.sourceResponseId === data.response.id
    ) {
      savedHighlights.push({
        id: data.branchDraft.id,
        anchor: data.branchDraft.anchor,
        accentIndex: data.branchDraft.accentIndex,
        isDraft: true,
      });
    }

    return savedHighlights;
  }, [data.branchDraft, data.branches, data.response.id, id]);

  const updateHandlePositions = useCallback(() => {
    const card = cardRef.current;
    if (!card) {
      return;
    }

    const cardRect = card.getBoundingClientRect();
    const scale = card.offsetWidth > 0 ? cardRect.width / card.offsetWidth : 1;
    const nextPositions: Record<string, { left: number; top: number }> = {};

    for (const relationship of data.branches) {
      const marker = card.querySelector<HTMLElement>(
        `[data-highlight-id="${relationship.id}"]`,
      );
      const ratio =
        relationship.anchor && data.response.content.length > 0
          ? relationship.anchor.startOffset / data.response.content.length
          : 0.5;

      if (marker) {
        const markerRect = marker.getBoundingClientRect();
        nextPositions[relationship.id] = {
          left:
            (markerRect.left -
              cardRect.left +
              markerRect.width / 2) /
            scale,
          top:
            (markerRect.top -
              cardRect.top +
              markerRect.height / 2) /
            scale,
        };
      } else {
        nextPositions[relationship.id] = {
          left: card.offsetWidth / 2,
          top: 150 + ratio * 210,
        };
      }
    }

    setHandlePositions(nextPositions);
    updateNodeInternals(id);
  }, [
    data.branches,
    data.response.content.length,
    id,
    updateNodeInternals,
  ]);

  useLayoutEffect(() => {
    const frame = window.requestAnimationFrame(updateHandlePositions);
    const card = cardRef.current;
    const observer = card ? new ResizeObserver(updateHandlePositions) : null;

    if (card && observer) {
      observer.observe(card);
    }

    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [highlights, updateHandlePositions]);

  useEffect(
    () => () => {
      if (openDraftFrameRef.current !== null) {
        window.cancelAnimationFrame(openDraftFrameRef.current);
      }
    },
    [],
  );

  useLayoutEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      updateNodeInternals(id),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [
    data.connections,
    data.incomingConnections,
    id,
    updateNodeInternals,
  ]);

  function handleConnectionPointerDown(
    event: ReactPointerEvent<HTMLDivElement>,
    side: ConnectionSide,
  ) {
    if (event.button !== 0 || !cardRef.current) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const { anchor, point } = pointOnCardEdge(
      cardRef.current.getBoundingClientRect(),
      side,
      event.clientX,
      event.clientY,
    );
    data.onConnectionStart(id, anchor, point);
  }

  function handleTextSelection() {
    const answerElement = answerRef.current;
    const selection = window.getSelection();

    if (
      !answerElement ||
      !selection ||
      selection.rangeCount === 0 ||
      selection.isCollapsed
    ) {
      return;
    }

    const range = selection.getRangeAt(0);
    const anchor = rangeToSelectionAnchor(
      answerElement,
      range,
      data.response.id,
      data.response.content,
    );

    if (!anchor) {
      return;
    }

    const rect = range.getBoundingClientRect();
    const anchorRect = toViewportRect(rect);
    selection.removeAllRanges();

    if (openDraftFrameRef.current !== null) {
      window.cancelAnimationFrame(openDraftFrameRef.current);
    }

    // Mount the popover after the pointer gesture has fully finished. Mounting it
    // during pointerup makes the same event look like an outside press to Base UI,
    // which closes the newly-created draft immediately.
    openDraftFrameRef.current = window.requestAnimationFrame(() => {
      openDraftFrameRef.current = null;
      openBranchDraft(id, anchor, anchorRect);
    });
  }

  return (
    <article
      className={clsx(styles.card, selected && styles.selected)}
      data-depth={data.depth}
      data-connection-outline={
        hoveredConnectionSide ||
        data.connectionGestureSource ||
        data.connectionGestureTarget
      }
      data-turn-id={id}
      data-testid={`turn-card-${id}`}
      ref={cardRef}
    >
      <div
        aria-hidden="true"
        className={styles.connectionOutline}
        data-active={
          Boolean(hoveredConnectionSide) ||
          data.connectionGestureSource ||
          data.connectionGestureTarget
        }
        data-testid={`connection-outline-${id}`}
      />
      {CONNECTION_SIDES.map((side) => (
        <div
          aria-label={`Start or finish a connection on the ${side} edge`}
          className={clsx(styles.connectionZone, "nodrag", "nopan")}
          data-side={side}
          data-testid={`connection-zone-${side}-${id}`}
          key={`connection-zone-${side}`}
          onPointerCancel={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            data.onConnectionCancel();
          }}
          onPointerDown={(event) =>
            handleConnectionPointerDown(event, side)
          }
          onPointerEnter={() => setHoveredConnectionSide(side)}
          onPointerLeave={() => setHoveredConnectionSide(null)}
          onLostPointerCapture={data.onConnectionCancel}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              data.onConnectionMove({
                x: event.clientX,
                y: event.clientY,
              });
            }
          }}
          onPointerUp={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
              return;
            }
            data.onConnectionEnd({
              x: event.clientX,
              y: event.clientY,
            });
            event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          role="button"
        />
      ))}
      {CONNECTION_SIDES.map((side) => (
        <Handle
          className={styles.targetHandle}
          data-active={data.incomingBranchSide === side}
          data-side={side}
          data-testid={`branch-target-${side}-${id}`}
          id={`target-${side}`}
          isConnectable={false}
          key={`target-${side}`}
          position={toFlowPosition(side)}
          type="target"
        />
      ))}
      {data.connections.map((connection) => {
        const anchor = connection.sourceAnchor ?? {
          side: "right" as const,
          offset: 0.5,
        };
        return (
          <Handle
            className={styles.manualAnchorHandle}
            data-side={anchor.side}
            data-testid={`connection-source-${connection.id}`}
            id={`manual-source-${connection.id}`}
            isConnectable={false}
            key={`manual-source-${connection.id}`}
            position={toFlowPosition(anchor.side)}
            style={anchorStyle(anchor.side, anchor.offset)}
            type="source"
          />
        );
      })}
      {data.incomingConnections.map((connection) => {
        const anchor = connection.targetAnchor ?? {
          side: "left" as const,
          offset: 0.5,
        };
        return (
          <Handle
            className={styles.manualAnchorHandle}
            data-side={anchor.side}
            data-testid={`connection-target-${connection.id}`}
            id={`manual-target-${connection.id}`}
            isConnectable={false}
            key={`manual-target-${connection.id}`}
            position={toFlowPosition(anchor.side)}
            style={anchorStyle(anchor.side, anchor.offset)}
            type="target"
          />
        );
      })}

      <header className={clsx(styles.question, "turn-drag-handle")}>
        <div className={styles.questionMeta}>
          <span className={styles.questionLabel}>Question</span>
          <div className={styles.cardActions}>
            <span className={styles.depthLabel}>
              {data.depth === 0 ? "Origin" : `Depth ${data.depth}`}
            </span>
            <AlertDialog.Root>
              <AlertDialog.Trigger
                aria-label="Delete this card"
                className={clsx(styles.deleteTrigger, "nodrag", "nopan")}
                data-testid={`delete-turn-${id}`}
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                title="Delete card"
              >
                <TrashIcon />
              </AlertDialog.Trigger>
              <AlertDialog.Portal>
                <AlertDialog.Backdrop className={styles.deleteBackdrop} />
                <AlertDialog.Viewport className={styles.deleteViewport}>
                  <AlertDialog.Popup
                    className={styles.deleteDialog}
                    data-testid="delete-turn-dialog"
                  >
                    <AlertDialog.Title>Delete this card?</AlertDialog.Title>
                    <AlertDialog.Description>
                      Its branch children and connected context will be merged
                      into the surrounding graph.
                    </AlertDialog.Description>
                    <div className={styles.deleteDialogActions}>
                      <AlertDialog.Close
                        className={styles.cancelDeleteButton}
                      >
                        Cancel
                      </AlertDialog.Close>
                      <AlertDialog.Close
                        className={styles.confirmDeleteButton}
                        data-testid="confirm-delete-turn"
                        onClick={() => deleteTurn(id)}
                      >
                        Delete card
                      </AlertDialog.Close>
                    </div>
                  </AlertDialog.Popup>
                </AlertDialog.Viewport>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          </div>
        </div>
        <p>{data.question.content}</p>
      </header>

      <section
        aria-label="Assistant response"
        className={clsx(styles.answer, "nodrag", "nopan")}
        data-status={data.response.status}
      >
        <div className={styles.answerMeta}>
          <span>Answer</span>
          {data.response.status === "generating" ? (
            <span className={styles.generating}>
              <i />
              Thinking
            </span>
          ) : null}
        </div>

        {data.response.status === "generating" ? (
          <AnswerSkeleton />
        ) : (
          <div
            className={styles.responseText}
            data-response-body
            data-response-id={data.response.id}
            onPointerUp={handleTextSelection}
            ref={answerRef}
          >
            <HighlightedText
              content={data.response.content}
              highlights={highlights}
            />
          </div>
        )}
      </section>

      {data.response.status === "complete" ? (
        <>
          <footer className={clsx(styles.footer, "nodrag", "nopan")}>
            <div className={styles.footerActions}>
              {data.branches.length > 0 ? (
                <span>
                  {data.branches.length}{" "}
                  {data.branches.length === 1 ? "branch" : "branches"}
                </span>
              ) : null}
              <details className={styles.contextDetails}>
                <summary>Context</summary>
                <div
                  className={styles.contextPanel}
                  data-testid={`context-inspector-${id}`}
                >
                  <div>
                    <span>Current question</span>
                    <p>{data.context.currentQuestion}</p>
                  </div>
                  {data.context.branchOrigin ? (
                    <div>
                      <span>Selected passage</span>
                      <blockquote>
                        “{data.context.branchOrigin.selectedPassage}”
                      </blockquote>
                    </div>
                  ) : null}
                  <div>
                    <span>Ancestor path</span>
                    {data.context.ancestors.length > 0 ? (
                      <ol>
                        {data.context.ancestors.map((ancestor) => (
                          <li key={ancestor.turnId}>
                            <strong>{ancestor.question}</strong>
                            <p>{ancestor.response}</p>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p>Root turn · no ancestors</p>
                    )}
                  </div>
                  <div>
                    <span>Connections from this turn</span>
                    {data.connections.length > 0 ? (
                      <ul className={styles.connectionList}>
                        {data.connections.map((connection) => (
                          <li key={connection.id}>
                            <i data-active={connection.contextActive} />
                            <span>
                              {connection.label || "Unlabelled connection"}
                            </span>
                            <em>
                              {connection.contextActive
                                ? "In context"
                                : "Inactive"}
                            </em>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>No outgoing connections</p>
                    )}
                  </div>
                  <div>
                    <span>Recursively linked context</span>
                    {data.context.linkedContext.turns.length > 0 ? (
                      <>
                        <ol>
                          {data.context.linkedContext.turns.map((linkedTurn) => (
                            <li key={linkedTurn.turnId}>
                              <strong>{linkedTurn.question}</strong>
                              <p>{linkedTurn.response}</p>
                            </li>
                          ))}
                        </ol>
                        {data.context.linkedContext.connections.length > 0 ? (
                          <ul className={styles.contextConnectionPath}>
                            {data.context.linkedContext.connections.map(
                              (connection) => {
                                const target =
                                  data.context.linkedContext.turns.find(
                                    (turn) =>
                                      turn.turnId ===
                                      connection.targetTurnId,
                                  );
                                return (
                                  <li key={connection.connectionId}>
                                    <span>
                                      {connection.label || "references"}
                                    </span>
                                    <i aria-hidden="true">→</i>
                                    <strong>
                                      {target?.question || "Ancestor turn"}
                                    </strong>
                                  </li>
                                );
                              },
                            )}
                          </ul>
                        ) : null}
                        {data.context.linkedContext.truncated ? (
                          <p className={styles.truncatedNotice}>
                            Limited to the 12 nearest linked turns
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <p>No active linked context</p>
                    )}
                  </div>
                </div>
              </details>
            </div>
          </footer>
        </>
      ) : null}

      {data.branches.flatMap((relationship) => {
        const accent = getAccent(relationship.accentIndex ?? 0);
        return CONNECTION_SIDES.map((side) => {
          const markerPosition = handlePositions[relationship.id];
          const offset =
            side === "left" || side === "right"
              ? { top: markerPosition?.top ?? "50%" }
              : { left: markerPosition?.left ?? "50%" };

          return (
            <Handle
              className={styles.sourceHandle}
              data-active={data.branchSides[relationship.id] === side}
              data-side={side}
              data-testid={`branch-source-${side}-${relationship.id}`}
              id={`branch-${relationship.id}-${side}`}
              isConnectable={false}
              key={`${relationship.id}-${side}`}
              position={toFlowPosition(side)}
              style={{
                backgroundColor: accent.strong,
                ...offset,
              }}
              type="source"
            />
          );
        });
      })}
    </article>
  );
}
