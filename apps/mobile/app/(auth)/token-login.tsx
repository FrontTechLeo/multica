import { useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { Button } from "@/components/ui/button";
import { MulticaLogo } from "@/components/brand/multica-logo";
import { useLocale, useT } from "@/lib/i18n";
import { THEME } from "@/lib/theme";
import { useColorScheme } from "@/lib/use-color-scheme";
import { loginWithPat } from "@/lib/pat-login";
import { getPatServerDisplayHost, getPatSettingsUrl } from "@/lib/pat-token";

export default function TokenLogin() {
  const { t } = useT("auth");
  const isZh = useLocale().startsWith("zh");
  const { colorScheme } = useColorScheme();
  const [token, setToken] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const serverHost = getPatServerDisplayHost();
  const settingsUrl = getPatSettingsUrl();

  const onSubmit = async () => {
    const trimmed = token.trim();
    if (!trimmed || submitting) return;
    void Haptics.selectionAsync();
    setSubmitting(true);
    setError(null);
    try {
      await loginWithPat(trimmed, isZh);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/");
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(err instanceof Error ? err.message : t("token_login.failed"));
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View className="flex-1 justify-center px-6 gap-6">
          <View className="items-center gap-3">
            <MulticaLogo size={30} />
            <View className="gap-1.5 items-center">
              <Text className="text-2xl font-semibold text-foreground">
                {t("token_login.title")}
              </Text>
              <Text className="text-sm text-muted-foreground text-center">
                {t("token_login.subtitle")}
              </Text>
              {serverHost ? (
                <View className="mt-1 px-2.5 py-1 rounded-full bg-secondary">
                  <Text className="text-xs text-muted-foreground">
                    {serverHost}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View className="gap-2.5">
            <View className="relative justify-center">
              <TextField
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                secureTextEntry={!revealed}
                placeholder={t("token_login.placeholder")}
                value={token}
                onChangeText={setToken}
                onSubmitEditing={onSubmit}
                returnKeyType="go"
                editable={!submitting}
                invalid={!!error}
                className="pr-10"
              />
              <Pressable
                onPress={() => setRevealed((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel={t("token_login.toggle_visibility")}
                hitSlop={8}
                className="absolute right-2.5 p-1"
              >
                <Ionicons
                  name={revealed ? "eye-off-outline" : "eye-outline"}
                  size={18}
                  color={THEME[colorScheme].mutedForeground}
                />
              </Pressable>
            </View>
            {error ? (
              <Text className="text-sm text-destructive">{error}</Text>
            ) : null}
          </View>

          <View className="gap-3">
            <Button
              size="lg"
              disabled={submitting || !token.trim()}
              onPress={onSubmit}
            >
              <Text>
                {submitting
                  ? t("token_login.submitting")
                  : t("token_login.submit")}
              </Text>
            </Button>

            {settingsUrl ? (
              <Button
                variant="outline"
                size="default"
                onPress={() => void Linking.openURL(settingsUrl)}
              >
                <Text>{t("token_login.open_web")}</Text>
              </Button>
            ) : null}

            <Pressable
              onPress={() => router.back()}
              className="py-2 items-center"
            >
              <Text className="text-sm text-muted-foreground">
                {t("token_login.back_email")}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
