/**
 * Pure (non-React-Native) helpers for Personal Access Token (`mul_`) auth.
 * Kept free of native imports so data modules such as session-renewal.ts
 * can reference them without pulling React Native into Node unit tests.
 */

export function isPatLoginEnabled(): boolean {
  const flag = process.env.EXPO_PUBLIC_ALLOW_TOKEN_LOGIN?.trim().toLowerCase();
  return flag === "1" || flag === "true";
}

export function isPatToken(token: string | null | undefined): boolean {
  return typeof token === "string" && token.trim().startsWith("mul_");
}

export function getPatServerDisplayHost(): string | null {
  const raw =
    process.env.EXPO_PUBLIC_WEB_URL?.trim() ||
    process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).host;
  } catch {
    return raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  }
}

export function getPatSettingsUrl(): string | null {
  const webUrl = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (!webUrl) return null;
  return `${webUrl.replace(/\/+$/, "")}/settings`;
}
