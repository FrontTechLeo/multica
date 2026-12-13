package __PACKAGE__.push

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap

class MulticaPushModule(
  private val reactCtx: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactCtx) {

  override fun getName(): String = "MulticaPush"

  @ReactMethod
  fun startOrUpdate(config: ReadableMap, promise: Promise) {
    try {
      val prefs = reactCtx.getSharedPreferences(
        MulticaRealtimeService.PREFS_NAME,
        Context.MODE_PRIVATE,
      )
      val currentEnabled = prefs.getBoolean("enabled", true)
      val enabled = if (config.hasKey("enabled")) config.getBoolean("enabled") else currentEnabled

      val wsUrl = if (config.hasKey("wsUrl")) config.getString("wsUrl") ?: "" else ""
      val apiUrl = if (config.hasKey("apiUrl")) config.getString("apiUrl") ?: "" else ""
      val token = if (config.hasKey("token")) config.getString("token") ?: "" else ""
      val workspaceSlug = if (config.hasKey("workspaceSlug")) config.getString("workspaceSlug") ?: "" else ""
      val workspaceId = if (config.hasKey("workspaceId")) config.getString("workspaceId") ?: "" else ""
      val userId = if (config.hasKey("userId")) config.getString("userId") ?: "" else ""
      val appVersion = if (config.hasKey("appVersion")) config.getString("appVersion") ?: "0.1.0" else "0.1.0"
      val locale = if (config.hasKey("locale")) config.getString("locale") ?: "zh" else "zh"

      prefs.edit()
        .putString("ws_url", wsUrl)
        .putString("api_url", apiUrl)
        .putString("token", token)
        .putString("workspace_slug", workspaceSlug)
        .putString("workspace_id", workspaceId)
        .putString("user_id", userId)
        .putString("app_version", appVersion)
        .putString("locale", locale)
        .putBoolean("enabled", enabled)
        .apply()

      NotificationHelper.ensureChannels(reactCtx)

      if (enabled && token.isNotEmpty() && wsUrl.isNotEmpty() && workspaceSlug.isNotEmpty()) {
        val intent = Intent(reactCtx, MulticaRealtimeService::class.java).apply {
          action = MulticaRealtimeService.ACTION_START_OR_UPDATE
        }
        ContextCompat.startForegroundService(reactCtx, intent)
      } else {
        reactCtx.stopService(Intent(reactCtx, MulticaRealtimeService::class.java))
      }
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject("MULTICA_PUSH_START_ERROR", t.message, t)
    }
  }

  @ReactMethod
  fun setEnabled(enabled: Boolean, promise: Promise) {
    try {
      val prefs = reactCtx.getSharedPreferences(
        MulticaRealtimeService.PREFS_NAME,
        Context.MODE_PRIVATE,
      )
      prefs.edit().putBoolean("enabled", enabled).apply()
      val cfg = MulticaRealtimeService.readConfig(reactCtx)
      if (enabled && cfg.token.isNotEmpty() && cfg.wsUrl.isNotEmpty() && cfg.workspaceSlug.isNotEmpty()) {
        val intent = Intent(reactCtx, MulticaRealtimeService::class.java).apply {
          action = MulticaRealtimeService.ACTION_START_OR_UPDATE
        }
        ContextCompat.startForegroundService(reactCtx, intent)
      } else {
        reactCtx.stopService(Intent(reactCtx, MulticaRealtimeService::class.java))
      }
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject("MULTICA_PUSH_TOGGLE_ERROR", t.message, t)
    }
  }

  @ReactMethod
  fun stopService(promise: Promise) {
    try {
      val prefs = reactCtx.getSharedPreferences(
        MulticaRealtimeService.PREFS_NAME,
        Context.MODE_PRIVATE,
      )
      prefs.edit()
        .remove("token")
        .remove("user_id")
        .apply()
      reactCtx.stopService(Intent(reactCtx, MulticaRealtimeService::class.java))
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject("MULTICA_PUSH_STOP_ERROR", t.message, t)
    }
  }

  @ReactMethod
  fun getStatus(promise: Promise) {
    val cfg = MulticaRealtimeService.readConfig(reactCtx)
    val result = Arguments.createMap().apply {
      putBoolean("running", MulticaRealtimeService.isRunning)
      putBoolean("connected", MulticaRealtimeService.isConnected)
      putBoolean("enabled", cfg.enabled)
      putBoolean("hasNotificationPermission", NotificationHelper.hasNotificationPermission(reactCtx))
    }
    promise.resolve(result)
  }

  @ReactMethod
  fun sendTestNotification(title: String, body: String, route: String, promise: Promise) {
    try {
      if (!NotificationHelper.hasNotificationPermission(reactCtx)) {
        promise.resolve(false)
        return
      }
      val notifId = (System.currentTimeMillis() % 100_000).toInt() + 900_000
      NotificationHelper.showAlert(reactCtx, notifId, title, body, route)
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject("MULTICA_PUSH_TEST_ERROR", t.message, t)
    }
  }

  @ReactMethod
  fun openNotificationSettings(promise: Promise) {
    try {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
          putExtra(Settings.EXTRA_APP_PACKAGE, reactCtx.packageName)
        }
      } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
          data = Uri.fromParts("package", reactCtx.packageName, null)
        }
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactCtx.startActivity(intent)
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject("MULTICA_PUSH_SETTINGS_ERROR", t.message, t)
    }
  }
}
