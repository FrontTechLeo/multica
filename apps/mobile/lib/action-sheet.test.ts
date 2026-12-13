// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  platform: "android" as "ios" | "android",
  showIOS: vi.fn(),
}));

vi.mock("react-native", () => ({
  ActionSheetIOS: { showActionSheetWithOptions: state.showIOS },
  Platform: {
    get OS() {
      return state.platform;
    },
  },
}));

import { showActionSheet, useActionSheetStore } from "./action-sheet";

describe("showActionSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useActionSheetStore.getState().clear();
  });

  it("delegates to ActionSheetIOS on iOS", () => {
    state.platform = "ios";
    const cb = vi.fn();
    showActionSheet({ options: ["Cancel", "Delete"], cancelButtonIndex: 0 }, cb);

    expect(state.showIOS).toHaveBeenCalledWith(
      { options: ["Cancel", "Delete"], cancelButtonIndex: 0 },
      cb,
    );
    expect(useActionSheetStore.getState().request).toBeNull();
  });

  it("queues request into useActionSheetStore on Android", () => {
    state.platform = "android";
    const cb = vi.fn();
    showActionSheet(
      { options: ["Pin", "Edit", "Delete", "Cancel"], cancelButtonIndex: 3, destructiveButtonIndex: 2 },
      cb,
    );

    expect(state.showIOS).not.toHaveBeenCalled();
    const req = useActionSheetStore.getState().request;
    expect(req?.options.options).toEqual(["Pin", "Edit", "Delete", "Cancel"]);
    req?.callback(1);
    expect(cb).toHaveBeenCalledWith(1);
  });
});
