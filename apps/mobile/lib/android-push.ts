import { NativeModules, PermissionsAndroid, Platform } from "react-native";

export interface AndroidPushConfig {
  wsUrl: string;
  apiUrl: string;
  token: string;
  workspaceSlug: string;
  workspaceId: string;
  userId: string;
  appVersion?: string;
  locale?: string;
  enabled?: boolean;
}

export interface AndroidPushStatus {
  running: boolean;
  connected: boolean;
  enabled: boolean;
  hasNotificationPermission: boolean;
}

interface MulticaPushNative {
  startOrUpdate(config: AndroidPushConfig): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<boolean>;
  stopService(): Promise<boolean>;
  getStatus(): Promise<AndroidPushStatus>;
  sendTestNotification(title: string, body: string, route: string): Promise<boolean>;
  openNotificationSettings(): Promise<boolean>;
}

const DEFAULT_STATUS: AndroidPushStatus = {
  running: false,
  connected: false,
  enabled: false,
  hasNotificationPermission: false,
};

function getNativeModule(): MulticaPushNative | null {
  if (Platform.OS !== "android") return null;
  const mod = (NativeModules as { MulticaPush?: MulticaPushNative }).MulticaPush;
  return mod ?? null;
}

export async function requestAndroidNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const apiLevel = typeof Platform.Version === "number" ? Platform.Version : Number(Platform.Version);
  if (!Number.isFinite(apiLevel) || apiLevel < 33) {
    return true;
  }
  const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (!perm) return true;
  const already = await PermissionsAndroid.check(perm);
  if (already) return true;
  const status = await PermissionsAndroid.request(perm);
  return status === PermissionsAndroid.RESULTS.GRANTED;
}

export async function syncAndroidPushService(config: AndroidPushConfig): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.startOrUpdate(config);
}

export async function setAndroidPushEnabled(enabled: boolean): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.setEnabled(enabled);
}

export async function stopAndroidPushService(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.stopService();
}

export async function getAndroidPushStatus(): Promise<AndroidPushStatus> {
  const mod = getNativeModule();
  if (!mod) return DEFAULT_STATUS;
  return mod.getStatus();
}

export async function sendAndroidTestNotification(
  title: string,
  body: string,
  route: string,
): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.sendTestNotification(title, body, route);
}

export async function openAndroidNotificationSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.openNotificationSettings();
}
