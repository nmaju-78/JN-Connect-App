package com.jnconnect.app.live

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import com.jnconnect.app.data.ServerConfig
import com.jnconnect.app.model.SentLiveGiftEvent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class LiveReactionBurst(
    val id: Long,
    val emoji: String
)

data class LiveGiftBurstEvent(
    val nonce: Long,
    val gift: SentLiveGiftEvent
)

/**
 * Real-time /ws/live WebSocket client bridging Multi-Window Live state,
 * layout changes, reaction bursts, and JPEG video/game snapshots between Web and Android APK.
 */
class LiveRoomSocketManager {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private var webSocket: WebSocket? = null
    @Volatile
    private var manuallyClosed = false
    private var reconnectJob: kotlinx.coroutines.Job? = null
    private var activeParams: ConnectParams? = null

    private data class ConnectParams(
        val streamId: String,
        val role: String,
        val idToken: String,
        val displayName: String,
        var videoEnabled: Boolean,
        var audioEnabled: Boolean,
        var layoutMode: String,
        var broadcastSource: String,
        var gameTitle: String
    )

    private val _wsConnected = MutableStateFlow(false)
    val wsConnected: StateFlow<Boolean> = _wsConnected.asStateFlow()

    private val _hostOnline = MutableStateFlow(false)
    val hostOnline: StateFlow<Boolean> = _hostOnline.asStateFlow()

    private val _hostVideoEnabled = MutableStateFlow(true)
    val hostVideoEnabled: StateFlow<Boolean> = _hostVideoEnabled.asStateFlow()

    private val _hostAudioEnabled = MutableStateFlow(true)
    val hostAudioEnabled: StateFlow<Boolean> = _hostAudioEnabled.asStateFlow()

    private val _layoutMode = MutableStateFlow("solo")
    val layoutMode: StateFlow<String> = _layoutMode.asStateFlow()

    private val _broadcastSource = MutableStateFlow("camera")
    val broadcastSource: StateFlow<String> = _broadcastSource.asStateFlow()

    private val _gameTitle = MutableStateFlow("")
    val gameTitle: StateFlow<String> = _gameTitle.asStateFlow()

    private val _viewerCount = MutableStateFlow(0)
    val viewerCount: StateFlow<Int> = _viewerCount.asStateFlow()

    private val _remoteCamBitmap = MutableStateFlow<Bitmap?>(null)
    val remoteCamBitmap: StateFlow<Bitmap?> = _remoteCamBitmap.asStateFlow()

    private val _remoteGameBitmap = MutableStateFlow<Bitmap?>(null)
    val remoteGameBitmap: StateFlow<Bitmap?> = _remoteGameBitmap.asStateFlow()

    private val _remoteGuestBitmap = MutableStateFlow<Bitmap?>(null)
    val remoteGuestBitmap: StateFlow<Bitmap?> = _remoteGuestBitmap.asStateFlow()

    private val _guestName = MutableStateFlow("")
    val guestName: StateFlow<String> = _guestName.asStateFlow()

    private val _reactionBurst = MutableStateFlow<LiveReactionBurst?>(null)
    val reactionBurst: StateFlow<LiveReactionBurst?> = _reactionBurst.asStateFlow()

    private val _giftEvent = MutableStateFlow<LiveGiftBurstEvent?>(null)
    val giftEvent: StateFlow<LiveGiftBurstEvent?> = _giftEvent.asStateFlow()

    private val _socketError = MutableStateFlow<String?>(null)
    val socketError: StateFlow<String?> = _socketError.asStateFlow()

    fun connect(
        streamId: String,
        role: String,
        idToken: String,
        displayName: String,
        videoEnabled: Boolean = true,
        audioEnabled: Boolean = true,
        initialLayoutMode: String = "solo",
        initialBroadcastSource: String = "camera",
        initialGameTitle: String = ""
    ) {
        disconnect()
        manuallyClosed = false
        val params = ConnectParams(
            streamId = streamId,
            role = role,
            idToken = idToken,
            displayName = displayName,
            videoEnabled = videoEnabled,
            audioEnabled = audioEnabled,
            layoutMode = initialLayoutMode,
            broadcastSource = initialBroadcastSource,
            gameTitle = initialGameTitle
        )
        activeParams = params
        _socketError.value = null
        _layoutMode.value = initialLayoutMode
        _broadcastSource.value = initialBroadcastSource
        _gameTitle.value = initialGameTitle
        openSocket(params, attempt = 0)
    }

    private fun openSocket(params: ConnectParams, attempt: Int) {
        if (manuallyClosed) return
        val req = Request.Builder()
            .url(ServerConfig.getLiveWebSocketUrl())
            .build()

        webSocket = client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val joinMsg = JSONObject().apply {
                    put("type", "join")
                    put("streamId", params.streamId)
                    put("role", params.role)
                    put("idToken", params.idToken)
                    put("displayName", params.displayName)
                    put("videoEnabled", params.videoEnabled)
                    put("audioEnabled", params.audioEnabled)
                    put("layoutMode", params.layoutMode)
                    put("broadcastSource", params.broadcastSource)
                    put("gameTitle", params.gameTitle)
                }
                webSocket.send(joinMsg.toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val msg = runCatching { JSONObject(text) }.getOrNull() ?: return
                when (msg.optString("type")) {
                    "joined" -> {
                        _wsConnected.value = true
                        _socketError.value = null
                        if (params.role == "host") {
                            _hostOnline.value = true
                        } else {
                            _hostOnline.value = msg.optBoolean("hostOnline", false)
                            val vidOn = msg.optBoolean("videoEnabled", true)
                            _hostVideoEnabled.value = vidOn
                            if (!vidOn) swapBitmap(_remoteCamBitmap, null)
                            _hostAudioEnabled.value = msg.optBoolean("audioEnabled", true)
                        }
                        if (msg.has("layoutMode")) _layoutMode.value = msg.optString("layoutMode", "solo")
                        if (msg.has("broadcastSource")) _broadcastSource.value = msg.optString("broadcastSource", "camera")
                        if (msg.has("gameTitle")) _gameTitle.value = msg.optString("gameTitle", "")
                    }
                    "room-state" -> {
                        _viewerCount.value = msg.optInt("viewerCount", 0)
                        _hostOnline.value = msg.optBoolean("hostOnline", _hostOnline.value)
                        if (msg.has("videoEnabled")) {
                            val vidOn = msg.optBoolean("videoEnabled", true)
                            _hostVideoEnabled.value = vidOn
                            if (!vidOn && params.role != "host") swapBitmap(_remoteCamBitmap, null)
                        }
                        if (msg.has("audioEnabled")) {
                            _hostAudioEnabled.value = msg.optBoolean("audioEnabled", true)
                        }
                        if (msg.has("layoutMode")) _layoutMode.value = msg.optString("layoutMode", _layoutMode.value)
                        if (msg.has("broadcastSource")) _broadcastSource.value = msg.optString("broadcastSource", _broadcastSource.value)
                        if (msg.has("gameTitle")) _gameTitle.value = msg.optString("gameTitle", _gameTitle.value)
                    }
                    "host-online" -> {
                        _hostOnline.value = true
                        val vidOn = msg.optBoolean("videoEnabled", true)
                        _hostVideoEnabled.value = vidOn
                        if (!vidOn) swapBitmap(_remoteCamBitmap, null)
                        _hostAudioEnabled.value = msg.optBoolean("audioEnabled", true)
                        if (msg.has("layoutMode")) _layoutMode.value = msg.optString("layoutMode", "solo")
                        if (msg.has("broadcastSource")) _broadcastSource.value = msg.optString("broadcastSource", "camera")
                        if (msg.has("gameTitle")) _gameTitle.value = msg.optString("gameTitle", "")
                    }
                    "host-offline", "host-ended" -> {
                        _hostOnline.value = false
                        swapBitmap(_remoteCamBitmap, null)
                        swapBitmap(_remoteGameBitmap, null)
                    }
                    "host-media-state" -> {
                        val vidOn = msg.optBoolean("videoEnabled", true)
                        _hostVideoEnabled.value = vidOn
                        if (!vidOn && params.role != "host") {
                            swapBitmap(_remoteCamBitmap, null)
                        }
                        _hostAudioEnabled.value = msg.optBoolean("audioEnabled", true)
                    }
                    "host-layout" -> {
                        _layoutMode.value = msg.optString("layoutMode", "solo")
                        _broadcastSource.value = msg.optString("broadcastSource", "camera")
                        _gameTitle.value = msg.optString("gameTitle", "")
                    }
                    "live-frame" -> {
                        val slot = msg.optString("slot", "cam")
                        val dataUrl = msg.optString("data", "")
                        val sender = msg.optString("senderName", "")
                        if (dataUrl.startsWith("data:image/")) {
                            scope.launch {
                                val bmp = decodeDataUrlBitmap(dataUrl) ?: return@launch
                                when (slot) {
                                    "game" -> swapBitmap(_remoteGameBitmap, bmp)
                                    "guest" -> {
                                        if (sender.isNotBlank()) _guestName.value = sender
                                        swapBitmap(_remoteGuestBitmap, bmp)
                                    }
                                    else -> swapBitmap(_remoteCamBitmap, bmp)
                                }
                            }
                        }
                    }
                    "reaction" -> {
                        val emoji = msg.optString("emoji", "❤️").ifBlank { "❤️" }
                        _reactionBurst.value = LiveReactionBurst(System.nanoTime(), emoji)
                    }
                    "gift" -> {
                        val g = msg.optJSONObject("gift")
                        if (g != null && g.optString("giftEmoji").isNotBlank() && g.optString("senderName").isNotBlank()) {
                            val parsed = SentLiveGiftEvent(
                                id = g.optString("id"),
                                streamId = g.optString("streamId"),
                                hostUid = g.optString("hostUid"),
                                hostName = g.optString("hostName"),
                                senderUid = g.optString("senderUid"),
                                senderName = g.optString("senderName"),
                                senderHandle = g.optString("senderHandle"),
                                senderAvatar = g.optString("senderAvatar"),
                                giftId = g.optString("giftId"),
                                giftName = g.optString("giftName"),
                                giftEmoji = g.optString("giftEmoji"),
                                giftTier = g.optString("giftTier", "classic"),
                                quantity = g.optInt("quantity", 1).coerceAtLeast(1),
                                coinsTotal = g.optInt("coinsTotal", 0),
                                grossNgn = g.optDouble("grossNgn", 0.0),
                                creatorNgn = g.optDouble("creatorNgn", 0.0),
                                platformFeeNgn = g.optDouble("platformFeeNgn", 0.0),
                                createdAtMs = g.optLong("createdAtMs", System.currentTimeMillis())
                            )
                            _giftEvent.value = LiveGiftBurstEvent(System.nanoTime(), parsed)
                        }
                    }
                    "error" -> {
                        _socketError.value = msg.optString("message", "Live room connection error.")
                    }
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                _wsConnected.value = false
                if (!manuallyClosed) {
                    _socketError.value = t.localizedMessage ?: "Reconnecting to Live Studio..."
                    scheduleReconnect(attempt)
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                _wsConnected.value = false
                if (!manuallyClosed && code != 1000) {
                    scheduleReconnect(attempt)
                }
            }
        })
    }

    private fun scheduleReconnect(attempt: Int) {
        if (manuallyClosed || attempt >= 6) return
        val params = activeParams ?: return
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            val delayMs = (1200L * (attempt + 1)).coerceAtMost(6000L)
            kotlinx.coroutines.delay(delayMs)
            if (!manuallyClosed) {
                openSocket(params, attempt + 1)
            }
        }
    }

    fun sendHostMediaState(videoEnabled: Boolean, audioEnabled: Boolean) {
        activeParams?.let {
            it.videoEnabled = videoEnabled
            it.audioEnabled = audioEnabled
        }
        val payload = JSONObject().apply {
            put("type", "host-media-state")
            put("videoEnabled", videoEnabled)
            put("audioEnabled", audioEnabled)
        }
        webSocket?.send(payload.toString())
    }

    fun sendHostLayout(layoutMode: String, broadcastSource: String, gameTitle: String) {
        activeParams?.let {
            it.layoutMode = layoutMode
            it.broadcastSource = broadcastSource
            it.gameTitle = gameTitle
        }
        _layoutMode.value = layoutMode
        _broadcastSource.value = broadcastSource
        _gameTitle.value = gameTitle
        val payload = JSONObject().apply {
            put("type", "host-layout")
            put("layoutMode", layoutMode)
            put("broadcastSource", broadcastSource)
            put("gameTitle", gameTitle)
        }
        webSocket?.send(payload.toString())
    }

    fun sendLiveFrame(slot: String, dataUrl: String, senderName: String = "") {
        if (!_wsConnected.value || dataUrl.length > 235_000) return
        val payload = JSONObject().apply {
            put("type", "live-frame")
            put("slot", slot)
            put("data", dataUrl)
            if (senderName.isNotBlank()) put("senderName", senderName)
        }
        webSocket?.send(payload.toString())
    }

    fun sendReaction(emoji: String, senderName: String) {
        val payload = JSONObject().apply {
            put("type", "reaction")
            put("emoji", emoji)
            put("senderName", senderName)
        }
        webSocket?.send(payload.toString())
    }

    fun sendHostEnded() {
        manuallyClosed = true
        webSocket?.send(JSONObject().put("type", "host-ended").toString())
    }

    fun disconnect() {
        manuallyClosed = true
        reconnectJob?.cancel()
        reconnectJob = null
        activeParams = null
        runCatching { webSocket?.close(1000, "closed") }
        webSocket = null
        _wsConnected.value = false
        _hostOnline.value = false
        swapBitmap(_remoteCamBitmap, null)
        swapBitmap(_remoteGameBitmap, null)
        swapBitmap(_remoteGuestBitmap, null)
    }

    fun release() {
        disconnect()
        scope.cancel()
        client.dispatcher.executorService.shutdown()
    }

    private fun swapBitmap(target: MutableStateFlow<Bitmap?>, next: Bitmap?) {
        val prev = target.value
        target.value = next
        if (prev != null && !prev.isRecycled && prev !== next) {
            runCatching { prev.recycle() }
        }
    }

    private fun decodeDataUrlBitmap(dataUrl: String): Bitmap? {
        return runCatching {
            val comma = dataUrl.indexOf(',')
            if (comma <= 0) return null
            val b64 = dataUrl.substring(comma + 1)
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
    }
}
