package __PACKAGE__.push

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import __PACKAGE__.MainActivity
import __PACKAGE__.R

object NotificationHelper {
  const val CHANNEL_SERVICE = "multica_realtime_service"
  const val CHANNEL_ALERTS = "multica_alerts_v1"
  const val FOREGROUND_ID = 41001
  private val BRAND_BLUE = Color.parseColor("#486ee0")

  fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    val isZh = isZhLocale(context)
    val serviceChannel = NotificationChannel(
      CHANNEL_SERVICE,
      if (isZh) "后台实时连接" else "Realtime Background Service",
      NotificationManager.IMPORTANCE_LOW,
    ).apply {
      description = if (isZh) {
        "保持与 Multica 服务器的实时连接以便即时推送任务进度"
      } else {
        "Keeps a realtime connection to Multica for instant task progress updates"
      }
      setShowBadge(false)
    }
    nm.createNotificationChannel(serviceChannel)

    val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val audioAttrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    val alertChannel = NotificationChannel(
      CHANNEL_ALERTS,
      if (isZh) "任务进度与消息强提醒" else "Task Progress & Message Alerts",
      NotificationManager.IMPORTANCE_HIGH,
    ).apply {
      description = if (isZh) {
        "即时弹出任务开始/完成、状态变更、评论与对话回复提醒"
      } else {
        "Instant heads-up alerts for task progress, status changes, comments, and chat replies"
      }
      enableLights(true)
      lightColor = BRAND_BLUE
      enableVibration(true)
      vibrationPattern = longArrayOf(0L, 220L, 120L, 220L)
      setSound(soundUri, audioAttrs)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setShowBadge(true)
    }
    nm.createNotificationChannel(alertChannel)
  }

  fun hasNotificationPermission(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 33) return true
    return ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.POST_NOTIFICATIONS,
    ) == PackageManager.PERMISSION_GRANTED
  }

  fun buildForegroundNotification(
    context: Context,
    statusText: String,
    route: String,
  ): Notification {
    ensureChannels(context)
    val pendingIntent = buildRoutePendingIntent(context, route, FOREGROUND_ID)
    return NotificationCompat.Builder(context, CHANNEL_SERVICE)
      .setSmallIcon(R.drawable.ic_multica_notif)
      .setColor(BRAND_BLUE)
      .setContentTitle("Multica")
      .setContentText(statusText)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setContentIntent(pendingIntent)
      .build()
  }

  fun showAlert(
    context: Context,
    notifId: Int,
    title: String,
    body: String,
    route: String,
  ) {
    ensureChannels(context)
    if (!hasNotificationPermission(context)) return
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val pendingIntent = buildRoutePendingIntent(context, route, notifId)
    val safeBody = body.ifBlank { title }
    val notif = NotificationCompat.Builder(context, CHANNEL_ALERTS)
      .setSmallIcon(R.drawable.ic_multica_notif)
      .setColor(BRAND_BLUE)
      .setContentTitle(title)
      .setContentText(safeBody)
      .setStyle(NotificationCompat.BigTextStyle().bigText(safeBody))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setDefaults(NotificationCompat.DEFAULT_ALL)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .build()
    nm.notify(notifId, notif)
  }

  private fun buildRoutePendingIntent(
    context: Context,
    route: String,
    requestCode: Int,
  ): PendingIntent {
    val clean = route.trimStart('/')
    val uri = if (clean.isEmpty()) {
      Uri.parse("__SCHEME__:///")
    } else {
      Uri.parse("__SCHEME__:///$clean")
    }
    val intent = Intent(Intent.ACTION_VIEW, uri, context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or
        Intent.FLAG_ACTIVITY_CLEAR_TOP or
        Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun isZhLocale(context: Context): Boolean {
    val lang = context.resources.configuration.locales[0]?.language ?: ""
    return lang.startsWith("zh", ignoreCase = true)
  }
}
