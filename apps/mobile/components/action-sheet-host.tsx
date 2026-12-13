import { Modal, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { Separator } from "@/components/ui/separator";
import { useActionSheetStore } from "@/lib/action-sheet";
import { cn } from "@/lib/utils";

/**
 * Global modal host for `showActionSheet()` on non-iOS platforms.
 * Clears the active request before invoking the callback so nested sheets
 * (such as reaction pickers) can open cleanly inside the completion handler.
 */
export function ActionSheetHost() {
  const request = useActionSheetStore((s) => s.request);
  const clear = useActionSheetStore((s) => s.clear);

  if (!request) return null;

  const { options: sheet, callback } = request;
  const cancelIndex = sheet.cancelButtonIndex;
  const destructiveIndex = sheet.destructiveButtonIndex;

  const select = (index: number) => {
    clear();
    callback(index);
  };

  const dismiss = () => {
    clear();
    if (cancelIndex !== undefined && cancelIndex >= 0) {
      callback(cancelIndex);
    }
  };

  const actionEntries = sheet.options
    .map((label, index) => ({ label, index }))
    .filter(({ index }) => index !== cancelIndex);

  const cancelLabel =
    cancelIndex !== undefined && cancelIndex >= 0
      ? sheet.options[cancelIndex]
      : undefined;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <View className="flex-1 justify-end bg-black/50">
        <Pressable className="flex-1" onPress={dismiss} />
        <SafeAreaView edges={["bottom"]} className="px-3 pb-3 gap-2">
          <View className="bg-popover border border-border rounded-2xl overflow-hidden">
            {sheet.title || sheet.message ? (
              <>
                <View className="px-4 py-3 items-center gap-0.5">
                  {sheet.title ? (
                    <Text className="text-xs font-semibold text-muted-foreground text-center">
                      {sheet.title}
                    </Text>
                  ) : null}
                  {sheet.message ? (
                    <Text className="text-xs text-muted-foreground text-center">
                      {sheet.message}
                    </Text>
                  ) : null}
                </View>
                <Separator />
              </>
            ) : null}

            <ScrollView className="max-h-96" bounces={false}>
              {actionEntries.map(({ label, index }, pos) => {
                const isDestructive = index === destructiveIndex;
                return (
                  <View key={`${index}-${label}`}>
                    {pos > 0 ? <Separator /> : null}
                    <Pressable
                      onPress={() => select(index)}
                      className="px-4 py-3.5 items-center active:bg-accent"
                      accessibilityRole="button"
                    >
                      <Text
                        className={cn(
                          "text-base text-center",
                          isDestructive
                            ? "text-destructive font-medium"
                            : "text-foreground",
                        )}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>

          {cancelLabel ? (
            <Pressable
              onPress={dismiss}
              className="bg-popover border border-border rounded-2xl px-4 py-3.5 items-center active:bg-accent"
              accessibilityRole="button"
            >
              <Text className="text-base font-semibold text-foreground text-center">
                {cancelLabel}
              </Text>
            </Pressable>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}
