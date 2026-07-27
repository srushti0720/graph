"use client";

import { PlayDemoButton } from "@/features/workspace/components/play-demo-button";
import { useDemoStore } from "@/features/workspace/demo/demo-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import styles from "@/features/workspace/components/root-composer.module.css";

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

export function RootComposer() {
  const askRoot = useWorkspaceStore((state) => state.askRoot);
  const typedRootQuestion = useDemoStore((state) => state.typedRootQuestion);
  const [question, setQuestion] = useState("");

  // While the demo types, it owns the field; otherwise this is a normal input.
  const isDemoTyping = typedRootQuestion !== null;
  const value = typedRootQuestion ?? question;

  function submitQuestion() {
    const cleanedQuestion = question.trim();
    if (!cleanedQuestion) {
      return;
    }

    setQuestion("");
    void askRoot(cleanedQuestion);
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
    <section className={styles.emptyState} aria-labelledby="empty-title">
      <div className={styles.intro}>
        <h1 id="empty-title">Graph based LLM</h1>
      </div>

      <div className={styles.composerRow}>
        <PlayDemoButton variant="large" />
        <form className={styles.composer} onSubmit={handleSubmit}>
          <textarea
            aria-label="Ask a question"
            autoFocus
            data-testid="root-input"
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="What would you like to explore?"
            readOnly={isDemoTyping}
            rows={1}
            value={value}
          />
          <button
            aria-label="Send question"
            className={styles.sendButton}
            disabled={!value.trim() || isDemoTyping}
            type="submit"
          >
            <SendIcon />
          </button>
        </form>
      </div>
    </section>
  );
}
