/**
 * Hook for wiring an iOS native `UISearchController` (via react-native-screens
 * `headerSearchBarOptions`) into a route, plus cross-platform query state for
 * `<PickerSearchFrame />` on Android `formSheet` routes where native
 * `headerSearchBarOptions` is not rendered.
 *
 * Used by every search-enabled picker route on mobile (issue/project/label/
 * lead/mention). Pair with `useScrollToTopOnChange` in the body to reset the
 * list scroll position when the filter changes.
 */
import { useLayoutEffect, useState } from "react";
import { Platform } from "react-native";
import { useNavigation } from "expo-router";
import type { NativeSyntheticEvent, TextInputFocusEventData } from "react-native";

export interface PickerSearchState {
  query: string;
  setQuery: (next: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}

export function usePickerSearch(
  placeholder: string,
  options?: { autoFocus?: boolean },
): PickerSearchState {
  const navigation = useNavigation();
  const [query, setQuery] = useState("");
  const autoFocus = options?.autoFocus;

  useLayoutEffect(() => {
    if (Platform.OS !== "ios") return;
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder,
        autoCapitalize: "none",
        hideWhenScrolling: false,
        autoFocus,
        onChangeText: (e: NativeSyntheticEvent<TextInputFocusEventData>) =>
          setQuery(e.nativeEvent.text),
        onCancelButtonPress: () => setQuery(""),
      },
    });
  }, [navigation, placeholder, autoFocus]);

  return { query, setQuery, placeholder, autoFocus };
}

export function useNativeSearchBar(
  placeholder: string,
  options?: { autoFocus?: boolean },
): string {
  return usePickerSearch(placeholder, options).query;
}
