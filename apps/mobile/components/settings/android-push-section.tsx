import { useCallback, useEffect, useState } from "react";
import { AppState, Platform, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/text";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { useWorkspaceStore } from "@/data/workspace-store";
import { useT } from "@/lib/i18n";
import { useColorScheme } from "@/lib/use-color-scheme";
import { THEME } from "@/lib/theme";
import {
  getAndroidPushStatus,
  openAndroidNotificationSettings,
  requestAndroidNotificationPermission,
  sendAndroidTestNotification,
  setAndroidPushEnabled,
  type AndroidPushStatus,
} from "@/lib/android-push";

export function AndroidPushSection() {
  const { t } = useT("settings");
  const { colorScheme } = useColorScheme();
  const slug = useWorkspaceStore((s) => s.currentWorkspaceSlug);
  const [status, setStatus] = useState<AndroidPushStatus>({
    running: false,
    connected: false,
    enabled: true,
    hasNotificationPermission: true,
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (Platform.OS !== "android") return;
    try {
      const next = await getAndroidPushStatus();
      setStatus(next);
    } catch {
      // Ignore transient native read errors.
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    let cancelled = false;
    const poll = () => {
      void getAndroidPushStatus()
        .then((next) => {
          if (!cancelled) setStatus(next);
        })
        .catch(() => {});
    };
    const initTimer = setTimeout(poll, 0);
    const timer = setInterval(poll, 3000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") poll();
    });
    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  if (Platform.OS !== "android") return null;

  const statusText = !status.hasNotificationPermission
    ? t("android_push.status_no_permission")
    : !status.enabled
      ? t("android_push.status_disabled")
      : status.connected
        ? t("android_push.status_connected")
        : t("android_push.status_connecting");

  const iconColor = THEME[colorScheme].mutedForeground;

  const onToggleService = async (checked: boolean) => {
    setFeedback(null);
    if (checked && !status.hasNotificationPermission) {
      await requestAndroidNotificationPermission();
    }
    await setAndroidPushEnabled(checked);
    await refreshStatus();
  };

  const onSendTest = async () => {
    setFeedback(null);
    const granted = status.hasNotificationPermission
      ? true
      : await requestAndroidNotificationPermission();
    if (!granted) {
      setFeedback(t("android_push.permission_needed"));
      await refreshStatus();
      return;
    }
    const route = slug ? `/${slug}/(tabs)/inbox` : "/";
    const ok = await sendAndroidTestNotification(
      t("android_push.test_title"),
      t("android_push.test_body"),
      route,
    );
    setFeedback(ok ? t("android_push.test_sent") : t("android_push.permission_needed"));
    await refreshStatus();
  };

  return (
    <View className="gap-2">
      <View className="px-1">
        <Text className="text-xs uppercase tracking-wider text-muted-foreground">
          {t("android_push.section_title")}
        </Text>
      </View>
      <View className="rounded-md border border-border bg-card overflow-hidden">
        <View className="flex-row items-center px-4 py-3 gap-3">
          <View className="flex-1">
            <Text className="text-base font-medium text-foreground">
              {t("android_push.service_title")}
            </Text>
            <Text className="text-xs text-muted-foreground mt-0.5">
              {statusText}
            </Text>
          </View>
          <Switch
            checked={status.enabled}
            onCheckedChange={(checked) => void onToggleService(checked)}
          />
        </View>
        <Separator />
        <Pressable
          onPress={() => void onSendTest()}
          accessibilityRole="button"
          className="flex-row items-center justify-between px-4 py-3 active:bg-secondary"
        >
          <Text className="text-base text-foreground">
            {t("android_push.send_test")}
          </Text>
          <Ionicons name="notifications-outline" size={18} color={iconColor} />
        </Pressable>
        <Separator />
        <Pressable
          onPress={() => void openAndroidNotificationSettings()}
          accessibilityRole="button"
          className="flex-row items-center justify-between px-4 py-3 active:bg-secondary"
        >
          <Text className="text-base text-foreground">
            {t("android_push.system_settings")}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={iconColor} />
        </Pressable>
      </View>
      {feedback ? (
        <Text className="px-1 text-xs text-muted-foreground">{feedback}</Text>
      ) : null}
    </View>
  );
}
