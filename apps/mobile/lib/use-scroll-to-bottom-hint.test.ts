// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JUMP_BOTTOM_AUTO_HIDE_MS,
  useScrollToBottomHint,
} from "./use-scroll-to-bottom-hint";

const runner = vi.hoisted(() => {
  type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: (() => void) | void };
  const slots: Slot[] = [];
  let cursor = 0;
  let dirty = false;
  let pending: { slot: Slot; effect: () => (() => void) | void }[] = [];

  const changed = (slot: Slot, deps?: readonly unknown[]) =>
    !deps ||
    !slot.deps ||
    deps.length !== slot.deps.length ||
    deps.some((dep, i) => !Object.is(dep, slot.deps![i]));
  const next = (): Slot => (slots[cursor++] ??= {});

  const hooks = {
    useState<T>(initial: T | (() => T)) {
      const slot = next();
      if (!("value" in slot)) {
        slot.value = typeof initial === "function" ? (initial as () => T)() : initial;
      }
      const set = (update: T | ((prev: T) => T)) => {
        const value =
          typeof update === "function" ? (update as (prev: T) => T)(slot.value as T) : update;
        if (Object.is(value, slot.value)) return;
        slot.value = value;
        dirty = true;
      };
      return [slot.value as T, set] as const;
    },
    useRef<T>(initial: T) {
      const slot = next();
      if (!("value" in slot)) slot.value = { current: initial };
      return slot.value as { current: T };
    },
    useMemo<T>(create: () => T, deps: readonly unknown[]) {
      const slot = next();
      if (changed(slot, deps)) {
        slot.value = create();
        slot.deps = deps;
      }
      return slot.value as T;
    },
    useCallback<T>(callback: T, deps: readonly unknown[]) {
      return hooks.useMemo(() => callback, deps);
    },
    useEffect(effect: () => (() => void) | void, deps?: readonly unknown[]) {
      const slot = next();
      if (!changed(slot, deps)) return;
      slot.deps = deps;
      pending.push({ slot, effect });
    },
  };

  function render<R>(fn: () => R): R {
    let result!: R;
    for (let pass = 0; pass < 10; pass++) {
      cursor = 0;
      dirty = false;
      result = fn();
      const effects = pending;
      pending = [];
      for (const { slot, effect } of effects) {
        slot.cleanup?.();
        slot.cleanup = effect();
      }
      if (!dirty) return result;
    }
    throw new Error("render did not settle");
  }

  function reset() {
    for (const slot of slots) slot.cleanup?.();
    slots.length = 0;
    pending = [];
  }

  return { hooks, render, reset };
});

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  ...runner.hooks,
}));

function scrollEvent(offsetY: number, contentHeight = 2400, layoutHeight = 600) {
  return {
    nativeEvent: {
      contentOffset: { y: offsetY },
      contentSize: { height: contentHeight },
      layoutMeasurement: { height: layoutHeight },
    },
  } as Parameters<ReturnType<typeof useScrollToBottomHint>["handleScroll"]>[0];
}

describe("useScrollToBottomHint", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    runner.reset();
    vi.useRealTimers();
  });

  it("shows on off-bottom scroll, auto-hides after 5s idle, and re-shows on next scroll", () => {
    const onReachBottom = vi.fn();
    let state = runner.render(() => useScrollToBottomHint({ onReachBottom }));
    expect(state.showScrollToBottom).toBe(false);

    state.handleScroll(scrollEvent(100));
    state = runner.render(() => useScrollToBottomHint({ onReachBottom }));
    expect(state.showScrollToBottom).toBe(true);
    expect(state.isAtBottomRef.current).toBe(false);

    vi.advanceTimersByTime(JUMP_BOTTOM_AUTO_HIDE_MS - 1);
    state = runner.render(() => useScrollToBottomHint({ onReachBottom }));
    expect(state.showScrollToBottom).toBe(true);

    vi.advanceTimersByTime(1);
    state = runner.render(() => useScrollToBottomHint({ onReachBottom }));
    expect(state.showScrollToBottom).toBe(false);

    // Passive content-size change must not revive a hidden pill
    state.handleContentSizeChange(390, 2600);
    state = runner.render(() => useScrollToBottomHint({ onReachBottom }));
    expect(state.showScrollToBottom).toBe(false);

    // Next scroll while still off-bottom shows for another 5s
    state.handleScroll(scrollEvent(200, 2600, 600));
    state = runner.render(() => useScrollToBottomHint({ onReachBottom }));
    expect(state.showScrollToBottom).toBe(true);

    // Scrolling back to bottom hides immediately & invokes onReachBottom
    state.handleScroll(scrollEvent(1960, 2600, 600));
    state = runner.render(() => useScrollToBottomHint({ onReachBottom }));
    expect(state.showScrollToBottom).toBe(false);
    expect(state.isAtBottomRef.current).toBe(true);
    expect(onReachBottom).toHaveBeenCalledTimes(1);
  });
});
