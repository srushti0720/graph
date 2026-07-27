"use client";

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
  const [question, setQuestion] = useState("");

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
        <p className={styles.eyebrow}>A conversation you can move through</p>
        <h1 id="empty-title">Start with one thought.</h1>
        <p>
          Ask anything, then highlight a phrase in the answer to grow a new
          branch.
        </p>
      </div>

      <form className={styles.composer} onSubmit={handleSubmit}>
        <textarea
          aria-label="Ask a question"
          autoFocus
          data-testid="root-input"
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="What would you like to explore?"
          rows={1}
          value={question}
        />
        <button
          aria-label="Send question"
          className={styles.sendButton}
          disabled={!question.trim()}
          type="submit"
        >
          <SendIcon />
        </button>
        <span className={styles.keyHint}>Enter to ask · Shift Enter for line break</span>
      </form>
    </section>
  );
}

