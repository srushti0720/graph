"use client";

import { buildAnswerContext } from "@/domain/graph/context";
import type { GraphSnapshot, NodeConnection } from "@/domain/graph/types";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useMemo, useState, type SyntheticEvent } from "react";
import { useShallow } from "zustand/react/shallow";
import styles from "@/features/workspace/components/turn-card.module.css";

interface ContextInspectorProps {
  turnId: string;
  connections: NodeConnection[];
}

function selectGraph(state: GraphSnapshot): GraphSnapshot {
  return {
    messages: state.messages,
    relationships: state.relationships,
    connections: state.connections,
    turns: state.turns,
    turnOrder: state.turnOrder,
  };
}

/**
 * Mounted only while the disclosure is open. Assembling the answer context is
 * O(ancestors + linked turns) per card, so keeping this subscription and its
 * `buildAnswerContext` call out of the closed state is what stops a streaming
 * answer from rebuilding every card's context on every flush.
 */
function ContextPanel({ turnId, connections }: ContextInspectorProps) {
  const snapshot = useWorkspaceStore(useShallow(selectGraph));
  const context = useMemo(
    () => buildAnswerContext(snapshot, turnId),
    [snapshot, turnId],
  );

  if (!context) {
    return null;
  }

  return (
    <div
      className={styles.contextPanel}
      data-testid={`context-inspector-${turnId}`}
    >
      <div>
        <span>Current question</span>
        <p>{context.currentQuestion}</p>
      </div>
      {context.branchOrigin ? (
        <div>
          <span>Selected passage</span>
          <blockquote>“{context.branchOrigin.selectedPassage}”</blockquote>
        </div>
      ) : null}
      <div>
        <span>Ancestor path</span>
        {context.ancestors.length > 0 ? (
          <ol>
            {context.ancestors.map((ancestor) => (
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
        {connections.length > 0 ? (
          <ul className={styles.connectionList}>
            {connections.map((connection) => (
              <li key={connection.id}>
                <i data-active={connection.contextActive} />
                <span>{connection.label || "Unlabelled connection"}</span>
                <em>
                  {connection.contextActive ? "In context" : "Inactive"}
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
        {context.linkedContext.turns.length > 0 ? (
          <>
            <ol>
              {context.linkedContext.turns.map((linkedTurn) => (
                <li key={linkedTurn.turnId}>
                  <strong>{linkedTurn.question}</strong>
                  <p>{linkedTurn.response}</p>
                </li>
              ))}
            </ol>
            {context.linkedContext.connections.length > 0 ? (
              <ul className={styles.contextConnectionPath}>
                {context.linkedContext.connections.map((connection) => {
                  const target = context.linkedContext.turns.find(
                    (turn) => turn.turnId === connection.targetTurnId,
                  );
                  return (
                    <li key={connection.connectionId}>
                      <span>{connection.label || "references"}</span>
                      <i aria-hidden="true">→</i>
                      <strong>{target?.question || "Ancestor turn"}</strong>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {context.linkedContext.truncated ? (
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
  );
}

export function ContextInspector(props: ContextInspectorProps) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className={styles.contextDetails}
      onToggle={(event: SyntheticEvent<HTMLDetailsElement>) =>
        setOpen(event.currentTarget.open)
      }
    >
      <summary>Context</summary>
      {open ? <ContextPanel {...props} /> : null}
    </details>
  );
}
