import { useCallback, useEffect, useRef, useState } from "react";
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";

/** Minimum distance from bottom before surfacing the floating jump-to-bottom pill. */
export const JUMP_BOTTOM_THRESHOLD_PX = 180;

/** Auto-hide delay after scrolling stops so the floating pill never blocks reading. */
export const JUMP_BOTTOM_AUTO_HIDE_MS = 5000;

/** Minimum scrollable overflow required before showing the jump-to-bottom pill. */
const CAN_SCROLL_MIN_OVERFLOW_PX = 120;

interface UseScrollToBottomHintOptions {
  /** Pixel band at the bottom edge treated as "at bottom". */
  atBottomSlackPx?: number;
  /** Delay before auto-hiding the pill when idle away from bottom. */
  autoHideMs?: number;
  /** Fired when viewport transitions from off-bottom to at-bottom (or on jump). */
  onReachBottom?: () => void;
}

/**
 * Shared scroll-state & 5s auto-hide controller for floating "jump to bottom"
 * pills in long timelines and chat transcripts.
 *
 * Only active scroll events reveal the pill and restart the auto-hide timer;
 * passive layout / content-size updates keep bottom tracking accurate and hide
 * the pill if the viewport lands back at the bottom without re-showing an
 * already-dismissed pill.
 */
export function useScrollToBottomHint({
  atBottomSlackPx = 80,
  autoHideMs = JUMP_BOTTOM_AUTO_HIDE_MS,
  onReachBottom,
}: UseScrollToBottomHintOptions = {}) {
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const isAtBottomRef = useRef(true);
  const scrollMetricsRef = useRef({
    offsetY: 0,
    contentHeight: 0,
    layoutHeight: 0,
  });
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onReachBottomRef = useRef(onReachBottom);
  onReachBottomRef.current = onReachBottom;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHideTimer, [clearHideTimer]);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setShowScrollToBottom(false);
    }, autoHideMs);
  }, [autoHideMs, clearHideTimer]);

  const hideImmediately = useCallback(() => {
    clearHideTimer();
    setShowScrollToBottom(false);
  }, [clearHideTimer]);

  const revealTemporarily = useCallback(() => {
    setShowScrollToBottom(true);
    scheduleHide();
  }, [scheduleHide]);

  const evaluateMetrics = useCallback(
    (
      offsetY: number,
      contentHeight: number,
      layoutHeight: number,
      revealOnScroll: boolean,
    ) => {
      scrollMetricsRef.current = { offsetY, contentHeight, layoutHeight };
      if (layoutHeight <= 0) return;

      const distFromBottom = contentHeight - (offsetY + layoutHeight);
      const canScroll = contentHeight > layoutHeight + CAN_SCROLL_MIN_OVERFLOW_PX;
      const wasAtBottom = isAtBottomRef.current;
      const nowAtBottom = distFromBottom < atBottomSlackPx;
      isAtBottomRef.current = nowAtBottom;

      if (!wasAtBottom && nowAtBottom) {
        onReachBottomRef.current?.();
      }

      if (!canScroll || distFromBottom <= JUMP_BOTTOM_THRESHOLD_PX) {
        hideImmediately();
        return;
      }

      if (revealOnScroll) {
        revealTemporarily();
      }
    },
    [atBottomSlackPx, hideImmediately, revealTemporarily],
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      evaluateMetrics(
        contentOffset.y,
        contentSize.height,
        layoutMeasurement.height,
        true,
      );
    },
    [evaluateMetrics],
  );

  const handleContentSizeChange = useCallback(
    (_w: number, contentHeight: number) => {
      const { offsetY, layoutHeight } = scrollMetricsRef.current;
      evaluateMetrics(offsetY, contentHeight, layoutHeight, false);
    },
    [evaluateMetrics],
  );

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { offsetY, contentHeight } = scrollMetricsRef.current;
      evaluateMetrics(offsetY, contentHeight, e.nativeEvent.layout.height, false);
    },
    [evaluateMetrics],
  );

  const markJumpedToBottom = useCallback(() => {
    hideImmediately();
    isAtBottomRef.current = true;
    onReachBottomRef.current?.();
  }, [hideImmediately]);

  return {
    showScrollToBottom,
    isAtBottomRef,
    handleScroll,
    handleContentSizeChange,
    handleLayout,
    revealTemporarily,
    markJumpedToBottom,
  };
}
