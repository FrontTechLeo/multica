/**
 * Cross-platform search frame for formSheet picker routes.
 *
 * On iOS, returns `children` unwrapped so `<FlatList>` stays the route's direct
 * child for `RNSScreenContentWrapper` + native `UISearchController` header
 * inset behavior (`react-native-screens#3634`).
 *
 * On Android, `presentation: "formSheet"` does not render native
 * `headerSearchBarOptions`, so this mounts a pinned search input above the list.
 */
import type { ReactNode } from "react";
import { Platform, Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { THEME } from "@/lib/theme";
import { useColorScheme } from "@/lib/use-color-scheme";
import { useT } from "@/lib/i18n";
import type { PickerSearchState } from "@/lib/use-native-search-bar";

interface Props {
  search: PickerSearchState;
  children: ReactNode;
}

export function PickerSearchFrame({ search, children }: Props) {
  if (Platform.OS === "ios") {
    return <>{children}</>;
  }
  return <AndroidPickerSearchFrame search={search}>{children}</AndroidPickerSearchFrame>;
}

function AndroidPickerSearchFrame({ search, children }: Props) {
  const { colorScheme } = useColorScheme();
  const { t } = useT("issues");
  const mutedFg = THEME[colorScheme].mutedForeground;

  return (
    <View className="flex-1 bg-background">
      <View className="px-4 pt-3 pb-2 border-b border-border bg-background">
        <View className="flex-row items-center gap-2 rounded-xl bg-secondary px-3 py-2">
          <Ionicons name="search-outline" size={16} color={mutedFg} />
          <TextInput
            value={search.query}
            onChangeText={search.setQuery}
            placeholder={search.placeholder}
            placeholderTextColor={mutedFg}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus={search.autoFocus}
            returnKeyType="search"
            accessibilityLabel={search.placeholder}
            className="flex-1 text-base text-foreground p-0"
          />
          {search.query.length > 0 ? (
            <Pressable
              onPress={() => search.setQuery("")}
              accessibilityRole="button"
              accessibilityLabel={t("picker.clear")}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={16} color={mutedFg} />
            </Pressable>
          ) : null}
        </View>
      </View>
      {children}
    </View>
  );
}
