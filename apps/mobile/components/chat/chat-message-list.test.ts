// @vitest-environment node
import type { ReactElement } from "react";
import type { ChatMessage } from "@multica/core/types";
import { describe, expect, it, vi } from "vitest";
import { ChatMessageList } from "./chat-message-list";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T>(initial: T | (() => T)) => [
      typeof initial === "function" ? (initial as () => T)() : initial,
      vi.fn(),
    ],
    useRef: <T>(initial: T) => ({ current: initial }),
    useMemo: <T>(create: () => T) => create(),
    useCallback: <T>(cb: T) => cb,
  };
});

vi.mock("react-native", () => ({
  ActivityIndicator: "ActivityIndicator",
  Pressable: "Pressable",
  View: "View",
}));
vi.mock("@shopify/flash-list", () => ({ FlashList: "FlashList" }));
vi.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: [] }) }));
vi.mock("@/lib/radius", () => ({ continuousCorners: {} }));
vi.mock("@/lib/theme", () => ({ THEME: { light: {}, dark: {} } }));
vi.mock("@/lib/use-color-scheme", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));
vi.mock("@/data/queries/chat", () => ({ taskMessagesOptions: () => ({}) }));
vi.mock("@/components/ui/text", () => ({ Text: "Text" }));
vi.mock("@/lib/markdown", () => ({ Markdown: "Markdown" }));
vi.mock("@/lib/markdown/image-sequence", () => ({
  ImageSequenceProvider: "ImageSequenceProvider",
}));
vi.mock("@/lib/failure-reason-label", () => ({ failureReasonKey: () => "err" }));
vi.mock("@/lib/format-elapsed", () => ({
  formatElapsedMs: () => "1s",
  formatMessageTime: () => "12:00",
}));
vi.mock("@/lib/utils", () => ({ cn: (...args: unknown[]) => args.filter(Boolean).join(" ") }));
vi.mock("@/data/chat-select-store", () => ({
  useChatSelectStore: Object.assign(
    (select: (s: { selectingId: string | null }) => unknown) => select({ selectingId: null }),
    { getState: () => ({ clear: vi.fn() }) },
  ),
}));
vi.mock("./message-long-press", () => ({
  useChatMessageLongPress: () => ({ onLongPress: vi.fn(), isPressed: false }),
}));
vi.mock("./chat-empty-state", () => ({ ChatEmptyState: "ChatEmptyState" }));
vi.mock("./chat-timeline", () => ({ ChatTimeline: "ChatTimeline" }));
vi.mock("@/components/issue/comment-attachment-list", () => ({
  CommentAttachmentList: "CommentAttachmentList",
}));
vi.mock("./status-pill", () => ({ StatusPill: "StatusPill" }));
vi.mock("@/components/ui/collapsible", () => ({
  Collapsible: "Collapsible",
  CollapsibleContent: "CollapsibleContent",
  CollapsibleTrigger: "CollapsibleTrigger",
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => "en",
  useT: () => ({ t: (k: string) => k }),
}));
vi.mock("@/lib/use-scroll-to-bottom-hint", () => ({
  useScrollToBottomHint: () => ({
    showScrollToBottom: false,
    scrollToBottom: vi.fn(),
    handleScroll: vi.fn(),
    handleContentSizeChange: vi.fn(),
    handleLayout: vi.fn(),
  }),
}));

type Element = ReactElement<{
  children?: unknown;
  nestedScrollEnabled?: boolean;
}>;

function findList(node: unknown): Element | undefined {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findList(child);
      if (found) return found;
    }
    return undefined;
  }
  const el = node as Element;
  if (el.type === "FlashList") return el;
  return findList(el.props?.children);
}

describe("ChatMessageList nested horizontal scroll support", () => {
  it("enables nestedScrollEnabled on FlashList so nested Markdown scrollers receive horizontal drags", () => {
    const messages: ChatMessage[] = [
      {
        id: "m-1",
        session_id: "s-1",
        role: "assistant",
        content: "| Col A | Col B |\n| --- | --- |\n| 1 | 2 |",
        task_id: null,
        message_kind: "message",
        failure_reason: null,
        elapsed_ms: 1000,
        attachments: [],
        quick_actions: [],
        created_at: "2026-12-17T00:00:00Z",
      } as unknown as ChatMessage,
    ];
    const tree = ChatMessageList({
      messages,
      loading: false,
      hasSessions: true,
      agent: null,
      onPickPrompt: vi.fn(),
    });
    const list = findList(tree);
    expect(list).toBeDefined();
    expect(list?.props.nestedScrollEnabled).toBe(true);
  });
});
