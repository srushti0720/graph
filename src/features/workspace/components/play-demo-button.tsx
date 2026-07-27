"use client";

import { useDemoStore } from "@/features/workspace/demo/demo-store";
import { playDemo } from "@/features/workspace/demo/play-demo";
import { useWorkspaceStore } from "@/store/workspace-store";
import clsx from "clsx";
import styles from "@/features/workspace/components/play-demo-button.module.css";

const REPO_URL = "https://github.com/srushti0720/graph";

function PlayIcon({ size = 9 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      height={size}
      viewBox="0 0 9 9"
      width={size}
      fill="currentColor"
    >
      <path d="M2 1.4v6.2a.5.5 0 0 0 .77.42l4.8-3.1a.5.5 0 0 0 0-.84L2.77.98A.5.5 0 0 0 2 1.4Z" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="11"
      viewBox="0 0 12 12"
      width="11"
    >
      <path
        d="M9.5 6h-7m3-2.75L2.5 6l3 2.75"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.4"
      />
    </svg>
  );
}

interface PlayDemoButtonProps {
  /** "panel" sits in the brand panel with a caption; "large" sits by the composer. */
  variant?: "panel" | "large";
}

export function PlayDemoButton({ variant = "panel" }: PlayDemoButtonProps) {
  const running = useDemoStore((state) => state.running);
  const finished = useDemoStore((state) => state.finished);
  const resetDemo = useDemoStore((state) => state.reset);
  const resetWorkspace = useWorkspaceStore((state) => state.resetWorkspace);

  // Once a replay ends the canvas holds its final state, so the panel offers the
  // way back to the start screen instead of another play.
  if (variant === "panel" && finished) {
    return (
      <span className={styles.wrapper}>
        <button
          className={styles.button}
          data-testid="demo-back"
          onClick={() => {
            resetWorkspace();
            resetDemo();
          }}
          type="button"
        >
          <BackIcon />
          Back to start
        </button>
      </span>
    );
  }

  const isLarge = variant === "large";

  const button = (
    <button
      className={clsx(styles.button, isLarge && styles.large)}
      data-testid={isLarge ? "play-demo-large" : "play-demo"}
      disabled={running}
      onClick={() => void playDemo()}
      type="button"
    >
      {running ? (
        <span className={styles.pulse} aria-hidden="true" />
      ) : (
        <PlayIcon size={isLarge ? 12 : 9} />
      )}
      {running ? "Playing…" : "Play demo"}
    </button>
  );

  if (isLarge) {
    return button;
  }

  return (
    <span className={styles.wrapper}>
      {button}
      <span className={styles.note}>
        Recorded answers ·{" "}
        <a
          className={styles.noteLink}
          href={REPO_URL}
          rel="noreferrer"
          target="_blank"
        >
          clone the repo
        </a>{" "}
        to run it with a real model
      </span>
    </span>
  );
}
