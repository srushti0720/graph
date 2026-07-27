"use client";

import type { NodeConnection } from "@/domain/graph/types";
import { useWorkspaceStore } from "@/store/workspace-store";
import { Popover } from "@base-ui/react/popover";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { useState, type FormEvent } from "react";

import styles from "@/features/workspace/components/manual-connection-edge.module.css";

type ManualConnectionEdgeData = Record<string, unknown> & {
  connection: NodeConnection;
};

export type ManualConnectionFlowEdge = Edge<
  ManualConnectionEdgeData,
  "manual-connection"
>;

function LinkIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="12"
      viewBox="0 0 16 16"
      width="12"
    >
      <path
        d="M6.1 9.9 9.9 6.1M5.15 11.8l-1 .95a2.75 2.75 0 0 1-3.9-3.9l2.1-2.1a2.75 2.75 0 0 1 3.9 0M10.85 4.2l1-.95a2.75 2.75 0 1 1 3.9 3.9l-2.1 2.1a2.75 2.75 0 0 1-3.9 0"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.35"
      />
    </svg>
  );
}

export function ManualConnectionEdge({
  id,
  data,
  markerEnd,
  sourceX,
  sourceY,
  sourcePosition,
  style,
  targetX,
  targetY,
  targetPosition,
}: EdgeProps<ManualConnectionFlowEdge>) {
  const connection = data?.connection;
  const updateLabel = useWorkspaceStore(
    (state) => state.updateNodeConnectionLabel,
  );
  const deleteConnection = useWorkspaceStore(
    (state) => state.deleteNodeConnection,
  );
  const toggleConnection = useWorkspaceStore(
    (state) => state.toggleNodeConnection,
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftLabel, setDraftLabel] = useState(connection?.label ?? "");
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.32,
  });

  if (!connection) {
    return <BaseEdge id={id} markerEnd={markerEnd} path={path} style={style} />;
  }
  const activeConnection = connection;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateLabel(activeConnection.id, draftLabel);
    setEditorOpen(false);
  }

  return (
    <>
      <g>
        <BaseEdge
          className={styles.edgePath}
          data-context-active={connection.contextActive}
          data-testid={`manual-edge-${connection.id}`}
          id={id}
          interactionWidth={0}
          markerEnd={markerEnd}
          path={path}
          style={style}
        />
        <path
          aria-label={
            connection.contextActive
              ? "Active context connection"
              : "Inactive context connection"
          }
          className={styles.edgeHitArea}
          d={path}
          data-testid={`manual-edge-hit-${connection.id}`}
          fill="none"
          onClick={(event) => {
            event.stopPropagation();
            toggleConnection(connection.id);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              toggleConnection(connection.id);
            }
          }}
          role="button"
          stroke="transparent"
          strokeWidth={28}
          tabIndex={0}
        />
      </g>
      <EdgeLabelRenderer>
        <div
          className={styles.labelAnchor}
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          }}
        >
          <Popover.Root
            modal={false}
            onOpenChange={(open) => {
              setEditorOpen(open);
              if (open) {
                setDraftLabel(connection.label ?? "");
              }
            }}
            open={editorOpen}
          >
            <Popover.Trigger
              aria-label={
                connection.label
                  ? `Edit connection: ${connection.label}`
                  : "Label this connection"
              }
              className={styles.labelButton}
              data-active={connection.contextActive}
              data-testid={`connection-editor-${connection.id}`}
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onPointerUp={(event) => event.stopPropagation()}
              title="Edit connection"
            >
              <LinkIcon />
              {connection.label ? <span>{connection.label}</span> : null}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner
                align="center"
                className={styles.positioner}
                collisionPadding={12}
                side="top"
                sideOffset={8}
              >
                <Popover.Popup
                  aria-label="Edit connection"
                  className={styles.editor}
                  data-testid="connection-editor-popover"
                  onClick={(event) => event.stopPropagation()}
                  onPointerDown={(event) => event.stopPropagation()}
                  onPointerUp={(event) => event.stopPropagation()}
                >
                  <div className={styles.editorHeading}>
                    <div>
                      <Popover.Title>Connection</Popover.Title>
                      <Popover.Description>
                        {connection.contextActive
                          ? "Highlighted · included in context"
                          : "Gray · excluded from context"}
                      </Popover.Description>
                    </div>
                    <Popover.Close
                      aria-label="Close connection editor"
                      className={styles.closeButton}
                    >
                      ×
                    </Popover.Close>
                  </div>
                  <form onSubmit={handleSubmit}>
                    <label htmlFor={`connection-label-${connection.id}`}>
                      Optional label
                    </label>
                    <input
                      autoFocus
                      data-testid="connection-label-input"
                      id={`connection-label-${connection.id}`}
                      maxLength={80}
                      onChange={(event) => setDraftLabel(event.target.value)}
                      placeholder="e.g. supports, contrasts with…"
                      value={draftLabel}
                    />
                    <div className={styles.editorActions}>
                      <button
                        className={styles.deleteButton}
                        onClick={() => {
                          deleteConnection(connection.id);
                          setEditorOpen(false);
                        }}
                        type="button"
                      >
                        Delete
                      </button>
                      <button className={styles.saveButton} type="submit">
                        Save label
                      </button>
                    </div>
                  </form>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
