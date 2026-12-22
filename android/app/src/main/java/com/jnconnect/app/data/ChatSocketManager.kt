package com.jnconnect.app.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

data class ChatCallEvent(
    val type: String,
    val callId: String,
    val fromUid: String,
    val fromName: String = "",
    val fromHandle: String = "",
    val fromAvatar: String = "",
    val mode: String = "audio",
    val conversationId: String = "",
    val reason: String = "",
    val micOn: Boolean = true,
    val cameraOn: Boolean = false,
    val data: String = "",
    val sampleRate: Int = 8000
)

/**
 * Authenticated /ws/chat WebSocket client for real-time online presence,
 * typing indicators, read-receipt pings, and 1:1 audio/video call signaling + relay.
 */
class ChatSocketManager {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private var webSocket: WebSocket? = null
    private var activeUid: String = ""
    private var activeTokenProvider: (suspend () -> String?)? = null
    private var reconnectJob: Job? = null
    private val typingTimeoutJobs = ConcurrentHashMap<String, Job>()
    private var shouldBeConnected = false
    @Volatile
    private var isAuthenticated = false
    private val pendingCallSignals = java.util.concurrent.ConcurrentLinkedQueue<String>()

    private val _onlineUids = MutableStateFlow<Set<String>>(emptySet())
    val onlineUids: StateFlow<Set<String>> = _onlineUids.asStateFlow()

    private val _typingByConv = MutableStateFlow<Map<String, Boolean>>(emptyMap())
    val typingByConv: StateFlow<Map<String, Boolean>> = _typingByConv.asStateFlow()

    private val _liveReadByConv = MutableStateFlow<Map<String, Long>>(emptyMap())
    val liveReadByConv: StateFlow<Map<String, Long>> = _liveReadByConv.asStateFlow()

    private val _callEvents = MutableSharedFlow<ChatCallEvent>(extraBufferCapacity = 96)
    val callEvents: SharedFlow<ChatCallEvent> = _callEvents.asSharedFlow()

    fun connect(uid: String, tokenProvider: suspend () -> String?) {
        if (uid.isBlank()) return
        if (shouldBeConnected && activeUid == uid && webSocket != null) return
        activeUid = uid
        activeTokenProvider = tokenProvider
        shouldBeConnected = true
        openSocket()
    }

    private fun openSocket() {
        reconnectJob?.cancel()
        webSocket?.close(1000, "Reconnect")
        webSocket = null

        scope.launch {
            val token = runCatching { activeTokenProvider?.invoke() }.getOrNull()
            if (token.isNullOrBlank() || !shouldBeConnected) return@launch

            val req = Request.Builder()
                .url(ServerConfig.getChatWebSocketUrl())
                .build()

            webSocket = client.newWebSocket(req, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    val authPayload = JSONObject().apply {
                        put("type", "auth")
                        put("idToken", token)
                    }
                    webSocket.send(authPayload.toString())
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    runCatching {
                        val json = JSONObject(text)
                        val msgType = json.optString("type")
                        when (msgType) {
                            "pong" -> Unit
                            "auth-ok", "presence" -> {
                                if (msgType == "auth-ok") {
                                    isAuthenticated = true
                                    while (true) {
                                        val queued = pendingCallSignals.poll() ?: break
                                        webSocket.send(queued)
                                    }
                                }
                                val arr = json.optJSONArray("onlineUids")
                                val set = mutableSetOf<String>()
                                if (arr != null) {
                                    for (i in 0 until arr.length()) {
                                        val id = arr.optString(i)
                                        if (id.isNotBlank()) set.add(id)
                                    }
                                }
                                _onlineUids.value = set
                            }
                            "typing" -> {
                                val convId = json.optString("conversationId")
                                val senderUid = json.optString("uid")
                                val isTyping = json.optBoolean("isTyping", false)
                                if (convId.isNotBlank() && senderUid != activeUid) {
                                    typingTimeoutJobs.remove(convId)?.cancel()
                                    _typingByConv.update { it + (convId to isTyping) }
                                    if (isTyping) {
                                        typingTimeoutJobs[convId] = scope.launch {
                                            delay(4500)
                                            _typingByConv.update { it + (convId to false) }
                                        }
                                    }
                                }
                            }
                            "read" -> {
                                val convId = json.optString("conversationId")
                                val senderUid = json.optString("uid")
                                val readAtMs = json.optLong("readAtMs", System.currentTimeMillis())
                                if (convId.isNotBlank() && senderUid != activeUid) {
                                    _liveReadByConv.update { it + (convId to readAtMs) }
                                }
                            }
                            "call-invite", "call-accept", "call-decline", "call-busy",
                            "call-end", "call-unavailable", "call-media-state",
                            "call-frame", "call-audio" -> {
                                val fromUid = json.optString("fromUid")
                                val callId = json.optString("callId")
                                if (callId.isNotBlank() && fromUid.isNotBlank()) {
                                    val normalizedMode = json.optString("callMode")
                                        .ifBlank { json.optString("mode", "audio") }
                                    val normalizedName = json.optString("callerName")
                                        .ifBlank { json.optString("fromName") }
                                    val normalizedHandle = json.optString("callerHandle")
                                        .ifBlank { json.optString("fromHandle") }
                                    val normalizedAvatar = json.optString("callerAvatar")
                                        .ifBlank { json.optString("fromAvatar") }
                                    val normalizedMic = if (json.has("audioEnabled")) {
                                        json.optBoolean("audioEnabled", true)
                                    } else {
                                        json.optBoolean("micOn", true)
                                    }
                                    val normalizedCam = if (json.has("videoEnabled")) {
                                        json.optBoolean("videoEnabled", false)
                                    } else {
                                        json.optBoolean("cameraOn", false)
                                    }
                                    _callEvents.tryEmit(
                                        ChatCallEvent(
                                            type = msgType,
                                            callId = callId,
                                            fromUid = fromUid,
                                            fromName = normalizedName,
                                            fromHandle = normalizedHandle,
                                            fromAvatar = normalizedAvatar,
                                            mode = if (normalizedMode == "video") "video" else "audio",
                                            conversationId = json.optString("conversationId"),
                                            reason = json.optString("reason"),
                                            micOn = normalizedMic,
                                            cameraOn = normalizedCam,
                                            data = json.optString("data"),
                                            sampleRate = json.optInt("sampleRate", 8000)
                                        )
                                    )
                                }
                            }
                        }
                    }
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    if (this@ChatSocketManager.webSocket == webSocket) {
                        this@ChatSocketManager.webSocket = null
                        isAuthenticated = false
                    }
                    scheduleReconnect()
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    if (this@ChatSocketManager.webSocket == webSocket) {
                        this@ChatSocketManager.webSocket = null
                        isAuthenticated = false
                    }
                    if (shouldBeConnected) {
                        scheduleReconnect()
                    }
                }
            })
        }
    }

    private fun scheduleReconnect() {
        if (!shouldBeConnected) return
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(2000)
            if (shouldBeConnected && webSocket == null) {
                openSocket()
            }
        }
    }

    fun sendTyping(targetUid: String, conversationId: String, isTyping: Boolean) {
        if (targetUid.isBlank() || conversationId.isBlank()) return
        val payload = JSONObject().apply {
            put("type", "typing")
            put("targetUid", targetUid)
            put("conversationId", conversationId)
            put("isTyping", isTyping)
        }
        webSocket?.send(payload.toString())
    }

    fun sendReadPing(targetUid: String, conversationId: String) {
        if (targetUid.isBlank() || conversationId.isBlank()) return
        val payload = JSONObject().apply {
            put("type", "read")
            put("targetUid", targetUid)
            put("conversationId", conversationId)
        }
        webSocket?.send(payload.toString())
    }

    fun sendCallSignal(fields: Map<String, Any?>): Boolean {
        val targetUid = fields["targetUid"] as? String ?: return false
        val type = fields["type"] as? String ?: return false
        if (targetUid.isBlank() || type.isBlank()) return false
        val payload = JSONObject()
        fields.forEach { (k, v) ->
            if (v != null) payload.put(k, v)
        }
        val raw = payload.toString()
        val sock = webSocket
        if (sock != null && isAuthenticated) {
            return runCatching { sock.send(raw) }.getOrDefault(false)
        }
        val isCritical = type == "call-invite" || type == "call-accept" ||
            type == "call-decline" || type == "call-end" || type == "call-media-state"
        if (isCritical && pendingCallSignals.size < 20) {
            pendingCallSignals.offer(raw)
            if (shouldBeConnected && sock == null) {
                openSocket()
            }
            return true
        }
        return false
    }

    fun disconnect() {
        shouldBeConnected = false
        isAuthenticated = false
        pendingCallSignals.clear()
        reconnectJob?.cancel()
        reconnectJob = null
        typingTimeoutJobs.values.forEach { it.cancel() }
        typingTimeoutJobs.clear()
        webSocket?.close(1000, "Signed out")
        webSocket = null
        activeUid = ""
        activeTokenProvider = null
        _onlineUids.value = emptySet()
        _typingByConv.value = emptyMap()
        _liveReadByConv.value = emptyMap()
    }

    fun close() {
        disconnect()
        scope.cancel()
    }
}

