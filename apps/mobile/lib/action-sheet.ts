import { ActionSheetIOS, Platform } from "react-native";
import { create } from "zustand";

export interface ActionSheetOptions {
  options: string[];
  cancelButtonIndex?: number;
  destructiveButtonIndex?: number;
  title?: string;
  message?: string;
}

export interface ActionSheetRequest {
  options: ActionSheetOptions;
  callback: (buttonIndex: number) => void;
}

interface ActionSheetStoreState {
  request: ActionSheetRequest | null;
  open: (request: ActionSheetRequest) => void;
  clear: () => void;
}

export const useActionSheetStore = create<ActionSheetStoreState>((set) => ({
  request: null,
  open: (request) => set({ request }),
  clear: () => set({ request: null }),
}));

/**
 * Cross-platform action sheet helper.
 *
 * Uses native `ActionSheetIOS` on iOS and delegates to `<ActionSheetHost />`
 * (backed by `useActionSheetStore`) on Android so menus with >3 options or
 * destructive/cancel actions behave identically without Android `Alert` limits.
 */
export function showActionSheet(
  options: ActionSheetOptions,
  callback: (buttonIndex: number) => void,
): void {
  if (Platform.OS === "ios") {
    ActionSheetIOS.showActionSheetWithOptions(options, callback);
    return;
  }
  useActionSheetStore.getState().open({ options, callback });
}
