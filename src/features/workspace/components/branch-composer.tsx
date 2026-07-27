"use client";

import { getAccent } from "@/features/workspace/accent-palette";
import { useWorkspaceStore } from "@/store/workspace-store";
import { Popover } from "@base-ui/react/popover";
import {
  useMemo,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import styles from "@/features/workspace/components/branch-composer.module.css";

function SendIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="16"
      viewBox="0 0 16 16"
      width="16"
    >
      <path
        d="M3 8h9M8.75 3.75 13 8l-4.25 4.25"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}

export function BranchComposer() {
  const draft = useWorkspaceStore((state) => state.branchDraft);
  const updateQuestion = useWorkspaceStore(
    (state) => state.updateBranchQuestion,
  );
  const submitDraft = useWorkspaceStore(
    (state) => state.submitBranchDraft,
  );
  const cancelDraft = useWorkspaceStore(
    (state) => state.cancelBranchDraft,
  );

  const virtualAnchor = useMemo(() => {
    if (!draft) {
      return null;
    }

    const rect = draft.anchorRect;
    return {
      getBoundingClientRect: () => ({
        ...rect,
        toJSON: () => rect,
      }),
    };
  }, [draft]);

  if (!draft || !virtualAnchor) {
    return null;
  }

  const activeDraft = draft;
  const accent = getAccent(draft.accentIndex);

  function submitQuestion() {
    if (!activeDraft.question.trim()) {
      return;
    }

    void submitDraft();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitQuestion();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submitQuestion();
    }
  }

  return (
    <Popover.Root
      modal={false}
      onOpenChange={(open) => {
        if (!open) {
          cancelDraft();
        }
      }}
      open
    >
      <Popover.Portal>
        <Popover.Positioner
          align="start"
          anchor={virtualAnchor}
          className={styles.positioner}
          collisionAvoidance={{
            side: "flip",
            align: "shift",
            fallbackAxisSide: "end",
          }}
          collisionPadding={16}
          positionMethod="fixed"
          side="bottom"
          sideOffset={12}
        >
          <Popover.Popup
            className={styles.popup}
            data-testid="branch-composer"
            style={{ "--branch-accent": accent.strong } as React.CSSProperties}
          >
            <Popover.Title className={styles.title}>
              Branch from this passage
            </Popover.Title>
            <blockquote className={styles.quote}>
              {draft.anchor.exactQuote}
            </blockquote>
            <form className={styles.form} onSubmit={handleSubmit}>
              <textarea
                aria-label="Ask a follow-up"
                autoFocus
                data-testid="branch-input"
                onChange={(event) => updateQuestion(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a follow-up…"
                rows={2}
                value={activeDraft.question}
              />
              <div className={styles.footer}>
                <span>Esc to close</span>
                <button
                  aria-label="Create branch"
                  disabled={!activeDraft.question.trim()}
                  type="submit"
                >
                  <span>Create branch</span>
                  <SendIcon />
                </button>
              </div>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
