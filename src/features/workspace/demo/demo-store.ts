import { create } from "zustand";

interface DemoState {
  running: boolean;
  /** True once a replay has finished, so the canvas holds its final state. */
  finished: boolean;
  /**
   * What the root composer should display while the demo types it. Null when
   * the demo is not driving the composer, so normal typing is unaffected.
   */
  typedRootQuestion: string | null;
  start: () => void;
  finish: () => void;
  reset: () => void;
  setTypedRootQuestion: (value: string | null) => void;
}

export const useDemoStore = create<DemoState>((set) => ({
  running: false,
  finished: false,
  typedRootQuestion: null,
  start: () =>
    set({ running: true, finished: false, typedRootQuestion: "" }),
  finish: () =>
    set({ running: false, finished: true, typedRootQuestion: null }),
  reset: () =>
    set({ running: false, finished: false, typedRootQuestion: null }),
  setTypedRootQuestion: (typedRootQuestion) => set({ typedRootQuestion }),
}));
