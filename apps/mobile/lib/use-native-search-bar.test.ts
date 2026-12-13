// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  platform: "android" as "ios" | "android",
  setOptions: vi.fn(),
  query: "",
  setQuery: vi.fn((next: string) => {
    state.query = next;
  }),
}));

vi.mock("react", () => ({
  useState: (initial: string) => [state.query || initial, state.setQuery],
  useLayoutEffect: (effect: () => void) => effect(),
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return state.platform;
    },
  },
}));

vi.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: state.setOptions }),
}));

import { useNativeSearchBar, usePickerSearch } from "./use-native-search-bar";

describe("usePickerSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.query = "";
  });

  it("registers headerSearchBarOptions only on iOS", () => {
    state.platform = "ios";
    const result = usePickerSearch("Search people", { autoFocus: true });

    expect(result.placeholder).toBe("Search people");
    expect(result.autoFocus).toBe(true);
    expect(state.setOptions).toHaveBeenCalledTimes(1);
    const optionsArg = state.setOptions.mock.calls[0]?.[0];
    expect(optionsArg.headerSearchBarOptions).toMatchObject({
      placeholder: "Search people",
      autoCapitalize: "none",
      hideWhenScrolling: false,
      autoFocus: true,
    });

    optionsArg.headerSearchBarOptions.onChangeText({ nativeEvent: { text: "abc" } });
    expect(state.setQuery).toHaveBeenCalledWith("abc");
    optionsArg.headerSearchBarOptions.onCancelButtonPress();
    expect(state.setQuery).toHaveBeenCalledWith("");
  });

  it("skips headerSearchBarOptions on Android while preserving query state", () => {
    state.platform = "android";
    const result = usePickerSearch("Search issues", { autoFocus: false });

    expect(state.setOptions).not.toHaveBeenCalled();
    expect(result.placeholder).toBe("Search issues");
    result.setQuery("GAMETOOL-17");
    expect(state.query).toBe("GAMETOOL-17");
    expect(useNativeSearchBar("Search issues")).toBe("GAMETOOL-17");
  });
});
