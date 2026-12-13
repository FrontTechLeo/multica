package __PACKAGE__.push

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.min
import kotlin.random.Random

class MulticaRealtimeService : Service() {

  data class ServiceConfig(
    val wsUrl: String,
    val apiUrl: String,
    val token: String,
    val workspaceSlug: String,
    val workspaceId: String,
    val userId: String,
    val appVersion: String,
    val locale: String,
    val enabled: Boolean,
  )

  data class IssueMeta(
    val identifier: String?,
    val title: String?,
    val status: String?,
  )

  companion object {
    private const val TAG = "MulticaRealtimeSvc"
    const val PREFS_NAME = "multica_push_prefs"
    const val ACTION_START_OR_UPDATE = "multica.push.START_OR_UPDATE"
    const val ACTION_STOP = "multica.push.STOP"

    private const val HEARTBEAT_INTERVAL_SEC = 25L
    private const val PONG_TIMEOUT_SEC = 10L
    private const val RECONNECT_BASE_MS = 1000L
    private const val RECONNECT_CAP_MS = 30_000L

    @Volatile
    var isRunning: Boolean = false
      private set

    @Volatile
    var isConnected: Boolean = false
      private set

    fun readConfig(context: Context): ServiceConfig {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      return ServiceConfig(
        wsUrl = prefs.getString("ws_url", "") ?: "",
        apiUrl = prefs.getString("api_url", "") ?: "",
        token = prefs.getString("token", "") ?: "",
        workspaceSlug = prefs.getString("workspace_slug", "") ?: "",
        workspaceId = prefs.getString("workspace_id", "") ?: "",
        userId = prefs.getString("user_id", "") ?: "",
        appVersion = prefs.getString("app_version", "0.1.0") ?: "0.1.0",
        locale = prefs.getString("locale", "zh") ?: "zh",
        enabled = prefs.getBoolean("enabled", true),
      )
    }
  }

  private val client = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS)
    .readTimeout(0, TimeUnit.MILLISECONDS)
    .build()

  private val scheduler = Executors.newSingleThreadScheduledExecutor()
  private val lock = Any()
  private val issueCache = ConcurrentHashMap<String, IssueMeta>()
  private val recentDedup = ConcurrentHashMap<String, Long>()

  private var currentSocket: WebSocket? = null
  private var activeConfig: ServiceConfig? = null
  private var shouldRun = false
  private var reconnectAttempt = 0
  private var heartbeatFuture: ScheduledFuture<*>? = null
  private var pongTimeoutFuture: ScheduledFuture<*>? = null
  private var reconnectFuture: ScheduledFuture<*>? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    NotificationHelper.ensureChannels(this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopCleanly()
      return START_NOT_STICKY
    }

    val cfg = readConfig(this)
    val isZh = cfg.locale.startsWith("zh", ignoreCase = true)
    val connectingText = if (isZh) {
      "后台实时推送连接中…"
    } else {
      "Connecting realtime notifications…"
    }
    val defaultRoute = if (cfg.workspaceSlug.isNotEmpty()) "/${cfg.workspaceSlug}/(tabs)/inbox" else "/"
    startForegroundCompat(connectingText, defaultRoute)

    if (!cfg.enabled || cfg.token.isEmpty() || cfg.wsUrl.isEmpty() || cfg.workspaceSlug.isEmpty()) {
      stopCleanly()
      return START_NOT_STICKY
    }

    synchronized(lock) {
      shouldRun = true
      isRunning = true
      val prev = activeConfig
      val needsReconnect = currentSocket == null ||
        prev == null ||
        prev.wsUrl != cfg.wsUrl ||
        prev.token != cfg.token ||
        prev.workspaceSlug != cfg.workspaceSlug

      activeConfig = cfg
      if (needsReconnect) {
        reconnectAttempt = 0
        openSocketLocked(cfg)
      } else if (isConnected) {
        updateForegroundText(
          if (isZh) "实时推送已连接 · ${cfg.workspaceSlug}" else "Connected · ${cfg.workspaceSlug}",
          defaultRoute,
        )
      }
    }

    return START_STICKY
  }

  override fun onDestroy() {
    stopCleanly()
    scheduler.shutdownNow()
    super.onDestroy()
  }

  private fun stopCleanly() {
    synchronized(lock) {
      shouldRun = false
      isRunning = false
      isConnected = false
      cancelTimersLocked()
      closeSocketLocked()
      activeConfig = null
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  private fun startForegroundCompat(text: String, route: String) {
    val notif = NotificationHelper.buildForegroundNotification(this, text, route)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NotificationHelper.FOREGROUND_ID,
        notif,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
      )
    } else {
      startForeground(NotificationHelper.FOREGROUND_ID, notif)
    }
  }

  private fun updateForegroundText(text: String, route: String) {
    val notif = NotificationHelper.buildForegroundNotification(this, text, route)
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(NotificationHelper.FOREGROUND_ID, notif)
  }

  private fun openSocketLocked(cfg: ServiceConfig) {
    cancelTimersLocked()
    closeSocketLocked()
    isConnected = false

    val url = Uri.parse(cfg.wsUrl).buildUpon()
      .appendQueryParameter("workspace_slug", cfg.workspaceSlug)
      .appendQueryParameter("client_platform", "mobile")
      .appendQueryParameter("client_os", "android")
      .appendQueryParameter("client_version", cfg.appVersion)
      .build()
      .toString()

    val request = Request.Builder().url(url).build()
    var socketRef: WebSocket? = null
    val listener = object : WebSocketListener() {
      override fun onOpen(webSocket: WebSocket, response: Response) {
        synchronized(lock) {
          if (currentSocket !== webSocket || !shouldRun) return
          val authJson = JSONObject().apply {
            put("type", "auth")
            put("payload", JSONObject().put("token", cfg.token))
          }
          webSocket.send(authJson.toString())
        }
      }

      override fun onMessage(webSocket: WebSocket, text: String) {
        val currentCfg: ServiceConfig
        synchronized(lock) {
          if (currentSocket !== webSocket || !shouldRun) return
          currentCfg = activeConfig ?: cfg
        }
        handleRawFrame(webSocket, text, currentCfg)
      }

      override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
        webSocket.close(1000, null)
      }

      override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
        handleDisconnect(webSocket)
      }

      override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
        Log.w(TAG, "WebSocket failure: ${t.message}")
        handleDisconnect(webSocket)
      }
    }
    socketRef = client.newWebSocket(request, listener)
    currentSocket = socketRef
  }

  private fun handleDisconnect(webSocket: WebSocket) {
    synchronized(lock) {
      if (currentSocket !== webSocket) return
      currentSocket = null
      isConnected = false
      cancelTimersLocked()
      val cfg = activeConfig
      if (shouldRun && cfg != null && cfg.enabled) {
        val isZh = cfg.locale.startsWith("zh", ignoreCase = true)
        updateForegroundText(
          if (isZh) "实时推送重连中…" else "Reconnecting realtime push…",
          "/${cfg.workspaceSlug}/(tabs)/inbox",
        )
        scheduleReconnectLocked()
      }
    }
  }

  private fun closeSocketLocked() {
    val sock = currentSocket
    currentSocket = null
    if (sock != null) {
      try {
        sock.close(1000, "reconfigure")
      } catch (_: Throwable) {
        sock.cancel()
      }
    }
  }

  private fun cancelTimersLocked() {
    heartbeatFuture?.cancel(false)
    heartbeatFuture = null
    pongTimeoutFuture?.cancel(false)
    pongTimeoutFuture = null
    reconnectFuture?.cancel(false)
    reconnectFuture = null
  }

  private fun scheduleReconnectLocked() {
    reconnectFuture?.cancel(false)
    reconnectAttempt += 1
    val exp = min(reconnectAttempt, 6)
    val ceiling = min(RECONNECT_BASE_MS * (1L shl exp), RECONNECT_CAP_MS)
    val delay = Random.nextLong(250L, maxOf(251L, ceiling))
    reconnectFuture = scheduler.schedule({
      synchronized(lock) {
        val cfg = activeConfig
        if (shouldRun && cfg != null && cfg.enabled && currentSocket == null) {
          openSocketLocked(cfg)
        }
      }
    }, delay, TimeUnit.MILLISECONDS)
  }

  private fun startHeartbeatLocked(webSocket: WebSocket) {
    heartbeatFuture?.cancel(false)
    heartbeatFuture = scheduler.scheduleAtFixedRate({
      synchronized(lock) {
        if (currentSocket !== webSocket || !shouldRun) return@scheduleAtFixedRate
        val sent = webSocket.send("""{"type":"ping"}""")
        if (!sent) return@scheduleAtFixedRate
        pongTimeoutFuture?.cancel(false)
        pongTimeoutFuture = scheduler.schedule({
          synchronized(lock) {
            if (currentSocket === webSocket && shouldRun) {
              Log.w(TAG, "Pong timeout, cycling socket")
              webSocket.cancel()
            }
          }
        }, PONG_TIMEOUT_SEC, TimeUnit.SECONDS)
      }
    }, HEARTBEAT_INTERVAL_SEC, HEARTBEAT_INTERVAL_SEC, TimeUnit.SECONDS)
  }

  private fun handleRawFrame(webSocket: WebSocket, raw: String, cfg: ServiceConfig) {
    val msg = try {
      JSONObject(raw)
    } catch (_: Throwable) {
      return
    }
    val type = msg.safeStr("type")
    if (type.isEmpty()) return

    when (type) {
      "auth_ack" -> {
        synchronized(lock) {
          if (currentSocket !== webSocket) return
          reconnectAttempt = 0
          isConnected = true
          startHeartbeatLocked(webSocket)
          val isZh = cfg.locale.startsWith("zh", ignoreCase = true)
          updateForegroundText(
            if (isZh) "实时推送已连接 · ${cfg.workspaceSlug}" else "Connected · ${cfg.workspaceSlug}",
            "/${cfg.workspaceSlug}/(tabs)/inbox",
          )
        }
      }
      "pong" -> {
        synchronized(lock) {
          pongTimeoutFuture?.cancel(false)
          pongTimeoutFuture = null
        }
      }
      else -> {
        val payload = msg.optJSONObject("payload") ?: return
        val actorId = msg.safeStr("actor_id")
        handleBusinessEvent(type, payload, actorId, cfg)
      }
    }
  }

  private fun handleBusinessEvent(
    type: String,
    payload: JSONObject,
    actorId: String,
    cfg: ServiceConfig,
  ) {
    val isZh = cfg.locale.startsWith("zh", ignoreCase = true)

    when (type) {
      "inbox:new" -> {
        val item = payload.optJSONObject("item") ?: return
        val itemId = item.safeStr("id")
        val itemType = item.safeStr("type")
        val issueId = item.safeStr("issue_id")
        val identifier = item.safeStr("issue_identifier")
        val issueTitle = item.safeStr("issue_title")
        val issueStatus = item.safeStr("issue_status")
        if (issueId.isNotEmpty()) {
          issueCache[issueId] = IssueMeta(
            identifier = identifier.ifEmpty { issueCache[issueId]?.identifier },
            title = issueTitle.ifEmpty { issueCache[issueId]?.title },
            status = issueStatus.ifEmpty { issueCache[issueId]?.status },
          )
        }

        if (issueId.isNotEmpty()) {
          when (itemType) {
            "new_comment", "mentioned" -> markDedup("issue:$issueId:comment")
            "status_changed" -> markDedup("issue:$issueId:status")
            "task_completed" -> markDedup("task:task:completed:$issueId")
            "task_failed" -> markDedup("task:task:failed:$issueId")
          }
        }

        val rawTitle = item.safeStr("title")
        val detailsObj = item.optJSONObject("details")
        val detailText = extractDetailText(detailsObj, itemType, isZh)
        val rawBody = stripMarkdown(item.safeStr("body"))

        val emitInboxAlert = { meta: IssueMeta? ->
          val resolvedIdentifier = identifier.ifEmpty { meta?.identifier ?: "" }
          val resolvedIssueTitle = issueTitle.ifEmpty { meta?.title ?: "" }
          val fallbackTypeTitle = formatInboxType(itemType, isZh)
          val headlineBase = when {
            rawTitle.isNotEmpty() -> rawTitle
            fallbackTypeTitle.isNotEmpty() -> fallbackTypeTitle
            else -> if (isZh) "新消息通知" else "New notification"
          }
          val notifTitle = if (resolvedIdentifier.isNotEmpty() && !headlineBase.contains(resolvedIdentifier)) {
            "[$resolvedIdentifier] $headlineBase"
          } else {
            headlineBase
          }
          val body = when {
            rawBody.isNotEmpty() -> rawBody
            detailText.isNotEmpty() -> detailText
            resolvedIssueTitle.isNotEmpty() && resolvedIssueTitle != headlineBase -> resolvedIssueTitle
            fallbackTypeTitle.isNotEmpty() -> fallbackTypeTitle
            else -> headlineBase
          }
          val route = if (issueId.isNotEmpty()) {
            "/${cfg.workspaceSlug}/issue/$issueId?scrollToBottom=1"
          } else {
            "/${cfg.workspaceSlug}/(tabs)/inbox"
          }
          dispatchStrongAlert("inbox:$itemId", notifTitle, body, route)
        }

        if (issueId.isNotEmpty() && identifier.isEmpty()) {
          fetchIssueMetaIfNeeded(issueId, cfg) { meta ->
            emitInboxAlert(meta)
          }
        } else {
          emitInboxAlert(issueCache[issueId])
        }
      }

      "chat:reply_notification" -> {
        val messageId = payload.safeStr("message_id")
        if (messageId.isNotEmpty() && isDuplicate("chat:$messageId", 60_000L)) return
        val title = payload.safeStr("title").ifEmpty {
          if (isZh) "智能体新回复" else "Agent replied"
        }
        val body = stripMarkdown(payload.safeStr("body"))
        dispatchStrongAlert(
          "chat:$messageId",
          title,
          body,
          "/${cfg.workspaceSlug}/(tabs)/chat",
        )
      }

      "chat:done" -> {
        val msgId = payload.safeStr("message_id").ifEmpty { payload.safeStr("task_id") }
        if (msgId.isNotEmpty() && isDuplicate("chat:$msgId", 60_000L)) return
        val content = stripMarkdown(payload.safeStr("content"))
        if (content.isEmpty()) return
        val notifObj = payload.optJSONObject("notification")
        val title = notifObj?.safeStr("title")?.ifEmpty { null }
          ?: if (isZh) "智能体对话回复" else "Chat reply"
        dispatchStrongAlert(
          "chat:$msgId",
          title,
          content,
          "/${cfg.workspaceSlug}/(tabs)/chat",
        )
      }

      "issue:updated" -> {
        val issue = payload.optJSONObject("issue") ?: return
        val id = issue.safeStr("id")
        if (id.isEmpty()) return
        val identifier = issue.safeStr("identifier")
        val title = issue.safeStr("title")
        val status = issue.safeStr("status")
        val prev = issueCache.put(
          id,
          IssueMeta(
            identifier = identifier.ifEmpty { null },
            title = title.ifEmpty { null },
            status = status.ifEmpty { null },
          ),
        )
        if (prev?.status != null && status.isNotEmpty() && prev.status != status) {
          if (isDuplicate("issue:$id:status", 5_000L)) return
          val label = formatStatus(status, isZh)
          val notifTitle = if (isZh) {
            "[$identifier] 状态变更：$label"
          } else {
            "[$identifier] Status: $label"
          }
          dispatchStrongAlert(
            "status:$id:$status",
            notifTitle,
            title,
            "/${cfg.workspaceSlug}/issue/$id?scrollToBottom=1",
          )
        }
      }

      "comment:created" -> {
        val comment = payload.optJSONObject("comment") ?: return
        val commentId = comment.safeStr("id")
        val issueId = comment.safeStr("issue_id")
        val authorType = comment.safeStr("author_type")
        val authorId = comment.safeStr("author_id")
        if (issueId.isEmpty()) return
        if (authorType == "member" && (authorId == cfg.userId || actorId == cfg.userId)) return
        if (isDuplicate("issue:$issueId:comment", 4_000L)) return

        val preview = stripMarkdown(comment.safeStr("content"))
        fetchIssueMetaIfNeeded(issueId, cfg) { meta ->
          val prefix = meta?.identifier?.let { "[$it] " } ?: ""
          val notifTitle = if (isZh) "${prefix}收到新回复" else "${prefix}New comment"
          val body = preview.ifEmpty { meta?.title ?: "" }
          dispatchStrongAlert(
            "comment:$commentId",
            notifTitle,
            body,
            "/${cfg.workspaceSlug}/issue/$issueId?scrollToBottom=1",
          )
        }
      }

      "task:dispatch",
      "task:waiting_local_directory",
      "task:completed",
      "task:failed",
      "task:cancelled",
      -> {
        val taskId = payload.safeStr("task_id")
        val issueId = payload.safeStr("issue_id")
        val chatSessionId = payload.safeStr("chat_session_id")
        val failureReason = payload.safeStr("failure_reason")
        val waitReason = payload.safeStr("wait_reason")

        if (chatSessionId.isNotEmpty()) {
          if (type == "task:completed") return
          val title = when (type) {
            "task:dispatch" -> if (isZh) "智能体开始处理对话" else "Agent started chat reply"
            "task:failed" -> if (isZh) "智能体对话执行失败" else "Chat run failed"
            "task:cancelled" -> if (isZh) "智能体对话已取消" else "Chat run cancelled"
            else -> if (isZh) "智能体等待工作目录" else "Waiting for local directory"
          }
          val body = failureReason.ifEmpty { waitReason }
          dispatchStrongAlert(
            "task:$type:$taskId",
            title,
            body,
            "/${cfg.workspaceSlug}/(tabs)/chat",
          )
          return
        }

        if (issueId.isEmpty()) return
        if (isDuplicate("task:$type:$taskId", 60_000L)) return
        if (type == "task:completed" && isDuplicate("task:task:completed:$issueId", 5_000L)) return
        if (type == "task:failed" && isDuplicate("task:task:failed:$issueId", 5_000L)) return

        fetchIssueMetaIfNeeded(issueId, cfg) { meta ->
          val prefix = meta?.identifier?.let { "[$it] " } ?: ""
          val notifTitle = when (type) {
            "task:dispatch" -> if (isZh) "${prefix}智能体开始执行任务" else "${prefix}Agent started working"
            "task:waiting_local_directory" ->
              if (isZh) "${prefix}等待工作目录释放" else "${prefix}Waiting for workspace lock"
            "task:completed" -> if (isZh) "${prefix}智能体运行完成" else "${prefix}Agent run completed"
            "task:failed" -> if (isZh) "${prefix}智能体运行失败" else "${prefix}Agent run failed"
            "task:cancelled" -> if (isZh) "${prefix}智能体运行已取消" else "${prefix}Agent run cancelled"
            else -> "${prefix}$type"
          }
          val body = failureReason.ifEmpty { waitReason }.ifEmpty { meta?.title ?: "" }
          dispatchStrongAlert(
            "task:$type:$taskId",
            notifTitle,
            body,
            "/${cfg.workspaceSlug}/issue/$issueId?scrollToBottom=1",
          )
        }
      }
    }
  }

  private fun fetchIssueMetaIfNeeded(
    issueId: String,
    cfg: ServiceConfig,
    callback: (IssueMeta?) -> Unit,
  ) {
    val cached = issueCache[issueId]
    if (cached?.identifier != null) {
      callback(cached)
      return
    }
    if (cfg.apiUrl.isEmpty() || cfg.token.isEmpty()) {
      callback(cached)
      return
    }
    val req = Request.Builder()
      .url("${cfg.apiUrl.trimEnd('/')}/api/issues/$issueId")
      .header("Authorization", "Bearer ${cfg.token}")
      .header("X-Workspace-Slug", cfg.workspaceSlug)
      .header("X-Client-Platform", "mobile")
      .build()
    client.newCall(req).enqueue(object : Callback {
      override fun onFailure(call: Call, e: IOException) {
        callback(cached)
      }

      override fun onResponse(call: Call, response: Response) {
        response.use { res ->
          if (!res.isSuccessful) {
            callback(cached)
            return
          }
          val raw = res.body?.string() ?: ""
          val meta = try {
            val obj = JSONObject(raw)
            IssueMeta(
              identifier = obj.safeStr("identifier").ifEmpty { null },
              title = obj.safeStr("title").ifEmpty { null },
              status = obj.safeStr("status").ifEmpty { null },
            )
          } catch (_: Throwable) {
            cached
          }
          if (meta != null) {
            issueCache[issueId] = meta
          }
          callback(meta)
        }
      }
    })
  }

  private fun dispatchStrongAlert(
    stableKey: String,
    title: String,
    body: String,
    route: String,
  ) {
    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    val wakeLock = try {
      pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MulticaPush:AlertWake").apply {
        acquire(3_000L)
      }
    } catch (_: Throwable) {
      null
    }
    try {
      val notifId = (abs(stableKey.hashCode()) % 900_000) + 50_000
      NotificationHelper.showAlert(this, notifId, title, body, route)
    } finally {
      try {
        if (wakeLock?.isHeld == true) wakeLock.release()
      } catch (_: Throwable) {
      }
    }
  }

  private fun markDedup(key: String) {
    recentDedup[key] = System.currentTimeMillis()
  }

  private fun isDuplicate(key: String, windowMs: Long): Boolean {
    val now = System.currentTimeMillis()
    val prev = recentDedup[key]
    if (prev != null && now - prev < windowMs) {
      return true
    }
    recentDedup[key] = now
    if (recentDedup.size > 500) {
      recentDedup.entries.removeIf { now - it.value > 120_000L }
    }
    return false
  }

  private fun stripMarkdown(raw: String): String {
    if (raw.isBlank()) return ""
    val cleaned = raw
      .replace(Regex("```[\\s\\S]*?```"), " [code] ")
      .replace(Regex("!\\[[^\\]]*]\\([^)]*\\)"), "")
      .replace(Regex("\\[([^\\]]+)]\\([^)]*\\)"), "$1")
      .replace(Regex("`([^`]*)`"), "$1")
      .replace(Regex("^#{1,6}\\s*", RegexOption.MULTILINE), "")
      .replace(Regex("[*_~>-]+"), " ")
      .replace(Regex("\\s+"), " ")
      .trim()
    return if (cleaned.length > 140) "${cleaned.take(140)}…" else cleaned
  }

  private fun JSONObject.safeStr(key: String): String {
    if (isNull(key)) return ""
    val value = optString(key, "").trim()
    return if (value == "null") "" else value
  }

  private fun extractDetailText(details: JSONObject?, itemType: String, isZh: Boolean): String {
    if (details != null) {
      for (k in listOf("failure_reason", "error", "reason", "message", "summary", "body", "content")) {
        val raw = stripMarkdown(details.safeStr(k))
        if (raw.isNotEmpty()) return raw
      }
      val newStatus = details.safeStr("new_status").ifEmpty { details.safeStr("status") }
      if (newStatus.isNotEmpty()) {
        val label = formatStatus(newStatus, isZh)
        return if (isZh) "状态变更为 $label" else "Status changed to $label"
      }
      val projectTitle = details.safeStr("project_title")
      if (projectTitle.isNotEmpty()) return projectTitle
    }
    return formatInboxType(itemType, isZh)
  }

  private fun formatInboxType(itemType: String, isZh: Boolean): String {
    return if (isZh) {
      when (itemType) {
        "issue_assigned" -> "任务已分配给你"
        "issue_subscribed" -> "订阅的任务有新动态"
        "issue_created" -> "创建了新任务"
        "status_changed" -> "任务状态已变更"
        "new_comment" -> "任务收到新回复"
        "mentioned" -> "在任务中 @ 了你"
        "task_completed", "agent_completed" -> "智能体运行完成"
        "task_failed", "agent_blocked" -> "智能体运行失败"
        "children_done" -> "所有子任务已完成"
        "blockers_done" -> "前置阻塞任务已完成"
        "app_action_requested", "app_action_reminder" -> "等待你确认应用操作"
        else -> ""
      }
    } else {
      when (itemType) {
        "issue_assigned" -> "Issue assigned to you"
        "issue_subscribed" -> "Subscribed issue updated"
        "issue_created" -> "New issue created"
        "status_changed" -> "Issue status changed"
        "new_comment" -> "New comment on issue"
        "mentioned" -> "Mentioned you in an issue"
        "task_completed", "agent_completed" -> "Agent run completed"
        "task_failed", "agent_blocked" -> "Agent run failed"
        "children_done" -> "Sub-issues completed"
        "blockers_done" -> "Blockers resolved"
        "app_action_requested", "app_action_reminder" -> "Waiting for action confirmation"
        else -> ""
      }
    }
  }

  private fun formatStatus(status: String, isZh: Boolean): String {
    return if (isZh) {
      when (status) {
        "backlog" -> "待规划"
        "todo" -> "待办"
        "in_progress" -> "进行中"
        "in_review" -> "审核中"
        "done" -> "已完成"
        "blocked" -> "已阻塞"
        "cancelled" -> "已取消"
        else -> status
      }
    } else {
      when (status) {
        "backlog" -> "Backlog"
        "todo" -> "Todo"
        "in_progress" -> "In Progress"
        "in_review" -> "In Review"
        "done" -> "Done"
        "blocked" -> "Blocked"
        "cancelled" -> "Cancelled"
        else -> status
      }
    }
  }
}
