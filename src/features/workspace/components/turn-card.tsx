"use client";

import type { ViewportRect } from "@/domain/graph/types";
import { rangeToSelectionAnchor } from "@/domain/graph/selection";
import { getAccent } from "@/features/workspace/accent-palette";
import type { TurnFlowNode } from "@/features/workspace/flow-types";
import { useWorkspaceStore } from "@/store/workspace-store";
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
} from "react";
import {
  HighlightedText,
  type TextHighlight,
} from "@/features/workspace/components/highlighted-text";
import styles from "@/features/workspace/components/turn-card.module.css";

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

export function TurnCard({
  id,
  data,
  selected,
}: NodeProps<TurnFlowNode>) {
  const cardRef = useRef<HTMLElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const openDraftFrameRef = useRef<number | null>(null);
  const [handleTops, setHandleTops] = useState<Record<string, number>>({});
  const openBranchDraft = useWorkspaceStore(
    (state) => state.openBranchDraft,
  );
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
    const nextPositions: Record<string, number> = {};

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
        nextPositions[relationship.id] =
          (markerRect.top - cardRect.top + markerRect.height / 2) / scale;
      } else {
        nextPositions[relationship.id] = 150 + ratio * 210;
      }
    }

    setHandleTops(nextPositions);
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
      data-testid={`turn-card-${id}`}
      ref={cardRef}
    >
      <Handle
        className={styles.targetHandle}
        id="target"
        isConnectable={false}
        position={Position.Left}
        type="target"
      />

      <header className={clsx(styles.question, "turn-drag-handle")}>
        <div className={styles.questionMeta}>
          <span className={styles.questionLabel}>Question</span>
          <span className={styles.depthLabel}>
            {data.depth === 0 ? "Origin" : `Depth ${data.depth}`}
          </span>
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
            <span>Select any phrase to branch</span>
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
                </div>
              </details>
            </div>
          </footer>
        </>
      ) : null}

      {data.branches.map((relationship) => {
        const accent = getAccent(relationship.accentIndex ?? 0);
        return (
          <Handle
            className={styles.sourceHandle}
            id={`branch-${relationship.id}`}
            isConnectable={false}
            key={relationship.id}
            position={Position.Right}
            style={{
              backgroundColor: accent.strong,
              top: handleTops[relationship.id] ?? "50%",
            }}
            type="source"
          />
        );
      })}
    </article>
  );
}
