// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { CodeBlock } from "./code-block";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T>(initial: T | (() => T)) => [
      typeof initial === "function" ? (initial as () => T)() : initial,
      vi.fn(),
    ],
    useRef: <T>(initial: T) => ({ current: initial }),
    useEffect: vi.fn(),
  };
});

vi.mock("react-native", () => ({
  Pressable: "Pressable",
  ScrollView: "RNScrollView",
  View: "View",
}));
vi.mock("react-native-gesture-handler", () => ({
  ScrollView: "GHScrollView",
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("expo-haptics", () => ({
  impactAsync: vi.fn(),
  ImpactFeedbackStyle: { Light: "light" },
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Path: "Path",
  Rect: "Rect",
}));
vi.mock("@/components/ui/text", () => ({ Text: "Text" }));
vi.mock("@/lib/theme", () => ({
  THEME: { light: { mutedForeground: "#71717a" }, dark: { mutedForeground: "#a1a1aa" } },
}));
vi.mock("@/lib/use-color-scheme", () => ({
  useColorScheme: () => ({ isDarkColorScheme: false }),
}));
vi.mock("@/lib/i18n", () => ({
  useT: () => ({ t: (key: string) => key }),
}));
vi.mock("./shiki", () => ({
  highlight: vi.fn(async () => null),
  resolveLang: (lang?: string) => lang,
  SHIKI_THEME_DARK: "dark",
  SHIKI_THEME_LIGHT: "light",
}));

type Element = ReactElement<{
  children?: unknown;
  horizontal?: boolean;
  nestedScrollEnabled?: boolean;
  directionalLockEnabled?: boolean;
  style?: { flexGrow?: number };
}>;

function findByType(node: unknown, targetType: string): Element | undefined {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByType(child, targetType);
      if (found) return found;
    }
    return undefined;
  }
  const el = node as Element;
  if (el.type === targetType) return el;
  return findByType(el.props?.children, targetType);
}

describe("CodeBlock horizontal scrolling", () => {
  it("uses gesture-handler ScrollView with nestedScrollEnabled and flexGrow: 0", () => {
    const tree = CodeBlock({
      code: "const longLine = 'a'.repeat(200);",
      lang: "ts",
      selectable: false,
    });
    const scrollView = findByType(tree, "GHScrollView");
    expect(scrollView).toBeDefined();
    expect(findByType(tree, "RNScrollView")).toBeUndefined();
    expect(scrollView?.props.horizontal).toBe(true);
    expect(scrollView?.props.nestedScrollEnabled).toBe(true);
    expect(scrollView?.props.directionalLockEnabled).toBe(true);
    expect(scrollView?.props.style).toEqual({ flexGrow: 0 });
  });

  it("patches enriched-markdown TableContainerView and MathContainerView to use NestedHorizontalScrollView", () => {
    const patch = readFileSync(
      join(__dirname, "..", "..", "patches", "react-native-enriched-markdown@0.6.0.patch"),
      "utf8",
    );
    expect(patch).toContain("internal class NestedHorizontalScrollView(");
    expect(patch).toContain("NativeGestureUtil.notifyNativeGestureStarted");
    expect(patch).toContain("isNestedScrollingEnabled = true");
    expect(patch).toContain("+    NestedHorizontalScrollView(context).apply {");
    expect(patch).toContain("+  private val scrollView = NestedHorizontalScrollView(context)");
  });
});
