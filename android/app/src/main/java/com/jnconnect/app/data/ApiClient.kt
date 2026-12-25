package com.jnconnect.app.data

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import com.jnconnect.app.model.BankOption
import com.jnconnect.app.model.BankReceiveAccountResult
import com.jnconnect.app.model.BankResolveResult
import com.jnconnect.app.model.BankTransferCheckRef
import com.jnconnect.app.model.BiometricEnrollPayload
import com.jnconnect.app.model.ChatMediaItem
import com.jnconnect.app.model.CoinRechargeInitResult
import com.jnconnect.app.model.CoinRechargePack
import com.jnconnect.app.model.CoinRechargeVerifyResult
import com.jnconnect.app.model.GiftConvertResult
import com.jnconnect.app.model.GiftWithdrawResult
import com.jnconnect.app.model.LiveCoinBalanceResult
import com.jnconnect.app.model.LiveCoinRechargeRecord
import com.jnconnect.app.model.LiveCoinWallet
import com.jnconnect.app.model.LiveEligibilityResponse
import com.jnconnect.app.model.LiveGiftCatalog
import com.jnconnect.app.model.LiveGiftItem
import com.jnconnect.app.model.LiveGiftLeaderboard
import com.jnconnect.app.model.LiveGiftPayoutRecord
import com.jnconnect.app.model.LiveLeaderboardEntry
import com.jnconnect.app.model.LiveStreamGiftSummary
import com.jnconnect.app.model.LiveTopGifter
import com.jnconnect.app.model.MusicCatalogTrack
import com.jnconnect.app.model.PaystackInitResult
import com.jnconnect.app.model.PaystackVerifyResult
import com.jnconnect.app.model.JnAiMessage
import com.jnconnect.app.model.PageDirectMessage
import com.jnconnect.app.model.PageMessageThread
import com.jnconnect.app.model.ProviderStatus
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.SendLiveGiftResult
import com.jnconnect.app.model.SentLiveGiftEvent
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.max

data class ServerProcessResult(
    val ok: Boolean,
    val gatewayStatus: String = "failed",
    val error: String? = null,
    val reference: String = "",
    val provider: String = "",
    val title: String = "",
    val counterpartyName: String = "",
    val counterpartyHandle: String = "",
    val targetIdentifier: String = "",
    val packageName: String = "",
    val tokenCode: String = "",
    val note: String = "",
    val amount: Double = 0.0,
    val httpStatus: Int = 500
)

class BackendUnavailableException(
    val httpStatus: Int,
    message: String
) : IOException(message)

class ApiClient(
    private val overrideBaseUrl: String? = null
) {
    private val baseUrl: String
        get() = overrideBaseUrl?.trimEnd('/') ?: ServerConfig.getApiBaseUrl()
    private val client = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(90, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val octetMedia = "application/octet-stream".toMediaType()

    private fun isHtmlOrUnpublishedBackend(code: Int, raw: String, json: JSONObject): Boolean {
        if (code in 300..399) return true
        val trimmed = raw.trimStart()
        if (trimmed.startsWith("<")) return true
        if (code in 200..299 && !trimmed.startsWith("{") && !trimmed.startsWith("[")) return true
        val hasApiError = json.optString("error").isNotBlank() || json.optString("message").isNotBlank()
        if (code !in 200..299) {
            if (!trimmed.startsWith("{")) return true
            if (code in listOf(404, 405, 502, 503, 504) && !hasApiError) return true
        }
        return false
    }

    private fun unpublishedBackendMessage(code: Int): String =
        if (code == 404) {
            "Live server is not deployed at $baseUrl (HTTP 404). Open Google AI Studio and tap Share / Deploy App."
        } else {
            "Unable to reach live server at $baseUrl (HTTP $code)."
        }

    private fun executeCall(request: Request): okhttp3.Response {
        return try {
            client.newCall(request).execute()
        } catch (io: IOException) {
            throw BackendUnavailableException(0, "Unable to reach server ($baseUrl): ${io.message ?: "network error"}")
        }
    }

    suspend fun testHealth(customUrl: String? = null): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        val targetBase = (customUrl?.trim()?.trimEnd('/')?.takeIf { it.isNotBlank() }) ?: baseUrl
        val req = Request.Builder()
            .url("$targetBase/api/health")
            .get()
            .build()
        try {
            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
                if (!resp.isSuccessful || isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                    Pair(false, "Server at $targetBase returned HTTP ${resp.code}.")
                } else if (json.optBoolean("ok", false)) {
                    Pair(true, "Connected to $targetBase cleanly.")
                } else {
                    Pair(false, "Unexpected response from $targetBase.")
                }
            }
        } catch (io: IOException) {
            Pair(false, "Unable to reach $targetBase: ${io.message ?: "network error"}")
        }
    }

    suspend fun downloadProjectZip(
        context: Context,
        getIdToken: suspend (Boolean) -> String
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        var token = getIdToken(false)
        val ticketBody = JSONObject().put("idToken", token).toString()
        fun buildTicketReq(t: String) = Request.Builder()
            .url("$baseUrl/api/export/project-zip-ticket")
            .header("X-Firebase-Auth", t)
            .post(ticketBody.toRequestBody(jsonMedia))
            .build()

        var ticketResp = executeCall(buildTicketReq(token))
        if (ticketResp.code == 401) {
            ticketResp.close()
            token = getIdToken(true)
            val refreshedBody = JSONObject().put("idToken", token).toString()
            ticketResp = executeCall(
                Request.Builder()
                    .url("$baseUrl/api/export/project-zip-ticket")
                    .header("X-Firebase-Auth", token)
                    .post(refreshedBody.toRequestBody(jsonMedia))
                    .build()
            )
        }

        val downloadPath = ticketResp.use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to request project ZIP export." })
            }
            json.optString("downloadPath").takeIf { it.isNotBlank() }
                ?: throw IllegalStateException("Missing project ZIP download path.")
        }

        val zipReq = Request.Builder()
            .url("$baseUrl$downloadPath")
            .get()
            .build()

        executeCall(zipReq).use { resp ->
            if (!resp.isSuccessful) {
                val raw = resp.body?.string().orEmpty()
                val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
                throw IllegalStateException(json.optString("error").ifBlank { "ZIP download failed (HTTP ${resp.code})." })
            }
            val bodyStream = resp.body?.byteStream() ?: throw IllegalStateException("Empty ZIP download stream.")
            val fileName = "jn-connect-project.zip"
            var totalBytes = 0L

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = context.contentResolver
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, "application/zip")
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Unable to create file in Downloads.")
                try {
                    resolver.openOutputStream(itemUri)?.use { out ->
                        totalBytes = bodyStream.copyTo(out)
                    } ?: throw IllegalStateException("Unable to write to Downloads.")
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    resolver.update(itemUri, values, null, null)
                } catch (err: Throwable) {
                    runCatching { resolver.delete(itemUri, null, null) }
                    throw err
                }
            } else {
                val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
                if (!dir.exists()) dir.mkdirs()
                val destFile = File(dir, fileName)
                FileOutputStream(destFile).use { out ->
                    totalBytes = bodyStream.copyTo(out)
                }
            }

            val sizeMb = String.format(Locale.US, "%.2f", totalBytes / (1024.0 * 1024.0))
            Pair(true, "Saved $fileName ($sizeMb MB) to Downloads.")
        }
    }

    suspend fun downloadMediaToGallery(
        context: Context,
        mediaUrl: String,
        filenameBase: String,
        isVideo: Boolean
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        val cleanUrl = mediaUrl.trim()
        if (cleanUrl.isBlank()) {
            return@withContext Pair(false, "Media link is unavailable.")
        }

        val safeBase = filenameBase
            .lowercase(Locale.US)
            .replace(Regex("[^a-z0-9_-]+"), "-")
            .trim('-')
            .take(48)
            .ifBlank { "jn-connect" }

        fun extForMimeOrUrl(mime: String?, url: String): String {
            val cleanMime = mime.orEmpty().substringBefore(';').trim().lowercase(Locale.US)
            when (cleanMime) {
                "image/png" -> return "png"
                "image/webp" -> return "webp"
                "image/gif" -> return "gif"
                "image/avif" -> return "avif"
                "image/jpeg", "image/jpg" -> return "jpg"
                "video/mp4" -> return "mp4"
                "video/webm" -> return "webm"
                "video/quicktime" -> return "mov"
                "video/x-m4v" -> return "m4v"
                "video/3gpp" -> return "3gp"
            }
            val rawExt = url.substringBefore('?').substringBefore('#')
                .substringAfterLast('.', "")
                .lowercase(Locale.US)
            if (rawExt in setOf("jpg", "jpeg", "png", "webp", "gif", "avif", "mp4", "webm", "mov", "m4v", "3gp")) {
                return if (rawExt == "jpeg") "jpg" else rawExt
            }
            return if (isVideo) "mp4" else "jpg"
        }

        fun mimeForExt(ext: String): String = when (ext) {
            "png" -> "image/png"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "avif" -> "image/avif"
            "jpg", "jpeg" -> "image/jpeg"
            "webm" -> "video/webm"
            "mov" -> "video/quicktime"
            "m4v" -> "video/x-m4v"
            "3gp" -> "video/3gpp"
            "mp4" -> "video/mp4"
            else -> if (isVideo) "video/mp4" else "image/jpeg"
        }

        fun writeStreamToGallery(
            input: java.io.InputStream,
            displayName: String,
            mimeType: String
        ): Pair<Boolean, String> {
            var written = 0L
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = context.contentResolver
                val collection = if (isVideo) {
                    MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                } else {
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                }
                val relDir = if (isVideo) {
                    "${Environment.DIRECTORY_MOVIES}/JN CONNECT"
                } else {
                    "${Environment.DIRECTORY_PICTURES}/JN CONNECT"
                }
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relDir)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val itemUri = resolver.insert(collection, values)
                    ?: throw IllegalStateException("Unable to save file to Gallery.")
                try {
                    resolver.openOutputStream(itemUri)?.use { out ->
                        written = input.copyTo(out)
                    } ?: throw IllegalStateException("Unable to write media file.")
                    if (written <= 0L) {
                        throw IllegalStateException("Downloaded media file was empty.")
                    }
                    values.clear()
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    resolver.update(itemUri, values, null, null)
                } catch (err: Throwable) {
                    runCatching { resolver.delete(itemUri, null, null) }
                    throw err
                }
                return Pair(
                    true,
                    if (isVideo) "Saved video to Movies/JN CONNECT" else "Saved image to Pictures/JN CONNECT"
                )
            } else {
                val baseDir = context.getExternalFilesDir(
                    if (isVideo) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES
                ) ?: context.filesDir
                val dir = File(baseDir, "JN CONNECT").apply { if (!exists()) mkdirs() }
                val dest = File(dir, displayName)
                FileOutputStream(dest).use { out ->
                    written = input.copyTo(out)
                }
                if (written <= 0L) {
                    runCatching { dest.delete() }
                    throw IllegalStateException("Downloaded media file was empty.")
                }
                return Pair(
                    true,
                    if (isVideo) "Saved $displayName to Videos" else "Saved $displayName to Pictures"
                )
            }
        }

        try {
            // 1. Base64 data: URIs
            if (cleanUrl.startsWith("data:", ignoreCase = true)) {
                val commaIdx = cleanUrl.indexOf(',')
                if (commaIdx <= 5) return@withContext Pair(false, "Invalid media data.")
                val header = cleanUrl.substring(5, commaIdx)
                val body = cleanUrl.substring(commaIdx + 1)
                val rawMime = header.substringBefore(';').trim().ifBlank { if (isVideo) "video/mp4" else "image/jpeg" }
                val bytes = if (header.contains(";base64", ignoreCase = true)) {
                    Base64.decode(body, Base64.DEFAULT)
                } else {
                    Uri.decode(body).toByteArray(Charsets.UTF_8)
                }
                if (bytes.isEmpty()) return@withContext Pair(false, "Media file is empty.")
                val ext = extForMimeOrUrl(rawMime, cleanUrl)
                val fileName = "${safeBase}_${System.currentTimeMillis() % 100000}.$ext"
                return@withContext bytes.inputStream().use {
                    writeStreamToGallery(it, fileName, mimeForExt(ext))
                }
            }

            // 2. Local file:// cached URI
            if (cleanUrl.startsWith("file://", ignoreCase = true)) {
                val path = Uri.parse(cleanUrl).path
                    ?: return@withContext Pair(false, "Cached file path unavailable.")
                val file = File(path)
                if (!file.exists() || file.length() <= 0L) {
                    return@withContext Pair(false, "Cached media file is unavailable.")
                }
                val ext = extForMimeOrUrl(null, path)
                val fileName = "${safeBase}_${System.currentTimeMillis() % 100000}.$ext"
                return@withContext file.inputStream().use {
                    writeStreamToGallery(it, fileName, mimeForExt(ext))
                }
            }

            // 3. HTTP / relative /api/media/* URLs
            val resolvedUrl = when {
                cleanUrl.startsWith("/") -> "$baseUrl$cleanUrl"
                cleanUrl.startsWith("http://", ignoreCase = true) || cleanUrl.startsWith("https://", ignoreCase = true) -> cleanUrl
                else -> "$baseUrl/$cleanUrl"
            }
            val downloadUrl = if (resolvedUrl.contains("/api/media/") && !resolvedUrl.contains("download=")) {
                val sep = if (resolvedUrl.contains("?")) "&" else "?"
                "$resolvedUrl${sep}download=1&name=${Uri.encode(safeBase)}"
            } else {
                resolvedUrl
            }

            val req = Request.Builder()
                .url(downloadUrl)
                .get()
                .build()

            val httpResult = runCatching {
                executeCall(req).use { resp ->
                    val contentType = resp.header("Content-Type").orEmpty().lowercase(Locale.US)
                    val invalidType = contentType.contains("text/html") ||
                        contentType.contains("application/json") ||
                        contentType.contains("text/plain")
                    if (!resp.isSuccessful || invalidType) {
                        throw IllegalStateException("Media unavailable (HTTP ${resp.code}).")
                    }
                    val stream = resp.body?.byteStream()
                        ?: throw IllegalStateException("Empty media stream.")
                    val ext = extForMimeOrUrl(contentType, resolvedUrl)
                    val fileName = "${safeBase}_${System.currentTimeMillis() % 100000}.$ext"
                    writeStreamToGallery(stream, fileName, mimeForExt(ext))
                }
            }
            if (httpResult.isSuccess) {
                return@withContext httpResult.getOrThrow()
            }

            // 4. Fallback: hydrate /api/media/* from Firestore chunks into cache, then save to Gallery
            if (MediaCacheHydrator.isMediaApiUrl(cleanUrl)) {
                val cachedUri = MediaCacheHydrator.hydrateToLocalCache(context, cleanUrl)
                val cachedPath = cachedUri?.let { Uri.parse(it).path }
                val cachedFile = cachedPath?.let { File(it) }
                if (cachedFile != null && cachedFile.exists() && cachedFile.length() > 0L) {
                    val ext = extForMimeOrUrl(null, cachedPath)
                    val fileName = "${safeBase}_${System.currentTimeMillis() % 100000}.$ext"
                    return@withContext cachedFile.inputStream().use {
                        writeStreamToGallery(it, fileName, mimeForExt(ext))
                    }
                }
            }

            val msg = httpResult.exceptionOrNull()?.message
                ?: "Could not download this ${if (isVideo) "video" else "image"}."
            Pair(false, msg)
        } catch (err: Throwable) {
            Pair(false, err.message ?: "Unable to save this ${if (isVideo) "video" else "image"}.")
        }
    }

    suspend fun getProviderStatus(): ProviderStatus = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/provider-status")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful || isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            val configured = json.optBoolean("paystackConfigured", false)
            ProviderStatus(
                paystackConfigured = configured,
                paystackMode = json.optString("paystackMode", if (configured) "live" else "unconfigured"),
                billsConfigured = json.optBoolean("billsConfigured", false),
                transferProvider = json.optString("transferProvider", "Paystack"),
                billsProvider = json.optString("billsProvider", "VTpass"),
                currency = json.optString("currency", "NGN")
            )
        }
    }

    suspend fun setWalletPin(
        idToken: String,
        newPin: String,
        currentPin: String? = null,
        existingPinHash: String = ""
    ): Pair<String, String> = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("newPin", newPin)
            if (!currentPin.isNullOrBlank()) put("currentPin", currentPin)
            if (existingPinHash.isNotBlank()) put("existingPinHash", existingPinHash)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/pin/set")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to save Wallet PIN." })
            }
            json.getString("pinHash") to json.optString("pinUpdatedAt", "")
        }
    }

    suspend fun verifyWalletPin(
        idToken: String,
        pin: String,
        pinHash: String = ""
    ): Boolean = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("pin", pin)
            if (pinHash.isNotBlank()) put("pinHash", pinHash)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/pin/verify")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error").ifBlank { "Wallet PIN verification failed." })
            }
            json.optBoolean("valid", false)
        }
    }

    suspend fun recoverWalletPin(
        idToken: String,
        newPin: String
    ): Pair<String, String> = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("newPin", newPin)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/pin/recover")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful) {
                val msg = json.optString("error").ifBlank { "Unable to reset Wallet PIN." }
                throw IllegalStateException(msg)
            }
            json.getString("pinHash") to json.optString("pinUpdatedAt", "")
        }
    }

    suspend fun fetchMusicCatalog(): List<MusicCatalogTrack> = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/music/catalog")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to load music catalog." })
            }
            val arr = json.optJSONArray("tracks") ?: return@withContext emptyList()
            val list = mutableListOf<MusicCatalogTrack>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val id = item.optString("id", "").trim()
                val title = item.optString("title", "").trim()
                val rawUrl = item.optString("url", "").trim()
                if (id.isBlank() || title.isBlank() || rawUrl.isBlank()) continue
                list.add(
                    MusicCatalogTrack(
                        id = id,
                        title = title,
                        artist = item.optString("artist", "JN Studio"),
                        durationSec = item.optInt("durationSec", 30),
                        streamUrl = Validation.resolveMediaUrl(rawUrl, baseUrl),
                        genre = item.optString("genre", "")
                    )
                )
            }
            list
        }
    }

    suspend fun fetchChatMediaCatalog(kind: String): List<ChatMediaItem> = withContext(Dispatchers.IO) {
        val safeKind = if (kind == "gif") "gifs" else "stickers"
        val req = Request.Builder()
            .url("$baseUrl/api/chat/$safeKind")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to load $safeKind." })
            }
            val arr = json.optJSONArray("items") ?: return@withContext emptyList()
            val list = mutableListOf<ChatMediaItem>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val id = item.optString("id", "").trim()
                val label = item.optString("label", "").trim()
                val rawUrl = item.optString("url", "").trim()
                if (id.isBlank() || rawUrl.isBlank()) continue
                list.add(
                    ChatMediaItem(
                        id = id,
                        label = label.ifBlank { id },
                        kind = if (kind == "gif") "gif" else "sticker",
                        url = Validation.resolveMediaUrl(rawUrl, baseUrl),
                        mimeType = item.optString("mimeType", "")
                    )
                )
            }
            list
        }
    }

    suspend fun requestBiometricChallenge(idToken: String): String = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/biometric/challenge")
            .header("X-Firebase-Auth", idToken)
            .post("{}".toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to start biometric verification." })
            }
            json.optString("challenge").takeIf { it.isNotBlank() }
                ?: throw IllegalStateException("Missing server biometric challenge.")
        }
    }

    suspend fun registerBiometricCredential(
        idToken: String,
        credentialId: String,
        publicKeyBase64: String,
        biometricLabel: String = "Device Fingerprint / Face Unlock",
        pin: String? = null
    ): BiometricEnrollPayload = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("credentialId", credentialId)
            put("publicKey", publicKeyBase64)
            put("biometricType", "android_ecdsa")
            put("biometricLabel", biometricLabel)
            if (!pin.isNullOrBlank()) put("pin", pin)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/biometric/register")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to register Fingerprint / Face Unlock." })
            }
            BiometricEnrollPayload(
                biometricCredentialId = json.getString("biometricCredentialId"),
                biometricPublicKey = json.getString("biometricPublicKey"),
                biometricType = json.optString("biometricType", "android_ecdsa"),
                biometricLabel = json.optString("biometricLabel", biometricLabel),
                biometricEnrolledAt = json.optString("biometricEnrolledAt", "")
            )
        }
    }

    suspend fun verifyBiometricSignature(
        idToken: String,
        credentialId: String,
        signatureBase64: String
    ): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("credentialId", credentialId)
            put("signature", signatureBase64)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/biometric/verify")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error").ifBlank { "Biometric verification failed." })
            }
            json.optString("biometricToken").takeIf { it.isNotBlank() }
                ?: throw IllegalStateException("Missing server biometric token.")
        }
    }

    suspend fun checkLiveEligibility(idToken: String): LiveEligibilityResponse = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/live/eligibility")
            .header("X-Firebase-Auth", idToken)
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to check live eligibility." })
            }
            LiveEligibilityResponse(
                eligible = json.optBoolean("eligible", false),
                ownerBypass = json.optBoolean("ownerBypass", false),
                followersCount = json.optLong("followersCount", 0L),
                requiredFollowers = json.optLong("requiredFollowers", Validation.LIVE_MIN_FOLLOWERS),
                accountAgeDays = json.optLong("accountAgeDays", 0L),
                requiredDays = json.optLong("requiredDays", Validation.LIVE_MIN_ACCOUNT_DAYS),
                eligibleByFollowers = json.optBoolean("eligibleByFollowers", false),
                eligibleByAge = json.optBoolean("eligibleByAge", false)
            )
        }
    }

    suspend fun getNigerianBanks(): List<BankOption> = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/banks")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            val arr = json.optJSONArray("banks")
            if (arr == null || arr.length() == 0) {
                return@withContext NigeriaBills.NIGERIAN_BANK_OPTIONS.map { BankOption(it.name, it.code) }
            }
            val list = mutableListOf<BankOption>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val name = item.optString("name", "").trim()
                val code = item.optString("code", "").trim()
                if (name.isNotBlank() && code.isNotBlank()) {
                    list.add(BankOption(name, code))
                }
            }
            if (list.isEmpty()) {
                NigeriaBills.NIGERIAN_BANK_OPTIONS.map { BankOption(it.name, it.code) }
            } else {
                list
            }
        }
    }

    suspend fun resolveBankAccount(
        idToken: String,
        accountNumber: String,
        bankCode: String,
        bankName: String
    ): BankResolveResult = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("accountNumber", accountNumber)
            if (bankCode.isNotBlank()) put("bankCode", bankCode)
            if (bankName.isNotBlank()) put("bankName", bankName)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/bank/resolve")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error").ifBlank { "Could not verify Nigerian bank account name." }
                )
            }
            BankResolveResult(
                accountName = json.getString("accountName"),
                accountNumber = json.optString("accountNumber", accountNumber),
                bankCode = json.optString("bankCode", bankCode),
                bankName = bankName
            )
        }
    }

    suspend fun getBankReceiveAccount(idToken: String): BankReceiveAccountResult = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/bank-receive/account")
            .header("X-Firebase-Auth", idToken)
            .post("{}".toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error").ifBlank { "Unable to load bank receiving details." }
                )
            }
            BankReceiveAccountResult(
                virtualAccountAvailable = json.optBoolean("virtualAccountAvailable", false),
                mode = json.optString("mode", "bank_transfer_checkout"),
                customerCode = json.optString("customerCode", ""),
                bankName = json.optString("bankName", ""),
                accountNumber = json.optString("accountNumber", ""),
                accountName = json.optString("accountName", ""),
                message = json.optString("message", "")
            )
        }
    }

    suspend fun checkBankReceiveDeposits(idToken: String): List<BankTransferCheckRef> = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/bank-receive/check")
            .header("X-Firebase-Auth", idToken)
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error").ifBlank { "Unable to check incoming bank transfers." }
                )
            }
            val arr = json.optJSONArray("references") ?: return@withContext emptyList()
            val list = mutableListOf<BankTransferCheckRef>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val ref = item.optString("reference", "")
                if (ref.isNotBlank()) {
                    list.add(
                        BankTransferCheckRef(
                            reference = ref,
                            amount = item.optDouble("amount", 0.0),
                            channel = item.optString("channel", "bank_transfer"),
                            paidAt = item.optString("paidAt", "")
                        )
                    )
                }
            }
            list
        }
    }

    suspend fun initializePaystackDeposit(
        idToken: String,
        amount: Double,
        idempotencyKey: String,
        channels: List<String>? = null
    ): PaystackInitResult = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("amount", amount)
            put("idempotencyKey", idempotencyKey)
            put("platform", "android")
            put("callbackUrl", "jnconnect://paystack-callback")
            if (!channels.isNullOrEmpty()) {
                put("channels", JSONArray(channels))
            }
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/paystack/initialize")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error").ifBlank { "Unable to start Paystack checkout. Wallet balance unchanged." }
                )
            }
            PaystackInitResult(
                reference = json.getString("reference"),
                authorizationUrl = json.getString("authorizationUrl"),
                amount = json.optDouble("amount", amount)
            )
        }
    }

    suspend fun verifyPaystackDeposit(
        idToken: String,
        reference: String
    ): PaystackVerifyResult = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("reference", reference)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/paystack/verify")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            val verified = resp.isSuccessful &&
                json.optBoolean("verified", false) &&
                json.optString("gatewayStatus") == "success"
            PaystackVerifyResult(
                verified = verified,
                gatewayStatus = json.optString("gatewayStatus", if (verified) "success" else "failed"),
                reference = json.optString("reference", reference),
                amount = json.optDouble("amount", 0.0),
                message = json.optString("error").ifBlank {
                    if (verified) "Verified via Paystack (${json.optString("channel", "Paystack")})"
                    else "Payment not verified. Wallet balance unchanged."
                }
            )
        }
    }

    suspend fun processWalletTransaction(
        idToken: String,
        payload: JSONObject
    ): ServerProcessResult = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/process")
            .header("X-Firebase-Auth", idToken)
            .post(payload.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@withContext ServerProcessResult(
                    ok = false,
                    gatewayStatus = json.optString("gatewayStatus", "failed"),
                    error = json.optString("error").ifBlank { "Transaction declined. Wallet balance unchanged." },
                    httpStatus = resp.code
                )
            }
            ServerProcessResult(
                ok = true,
                gatewayStatus = json.optString("gatewayStatus", "success").ifBlank { "success" },
                reference = json.optString("reference", ""),
                provider = json.optString("provider", ""),
                title = json.optString("title", ""),
                counterpartyName = json.optString("counterpartyName", ""),
                counterpartyHandle = json.optString("counterpartyHandle", ""),
                targetIdentifier = json.optString("targetIdentifier", ""),
                packageName = json.optString("packageName", ""),
                tokenCode = json.optString("tokenCode", ""),
                note = json.optString("note", ""),
                amount = json.optDouble("amount", 0.0),
                httpStatus = resp.code
            )
        }
    }

    /**
     * Streams video, photo, or audio from Android URI in 512 KB chunks (up to 100 MB video/photo, 25 MB audio),
     * matching /api/upload/init -> /chunk -> /complete -> /status without exhausting RAM on Tecno Pop 10.
     */
    suspend fun uploadMediaChunked(
        context: Context,
        getIdToken: suspend (Boolean) -> String,
        uri: Uri,
        isVideo: Boolean = true,
        mediaKind: String = if (isVideo) "video" else "photo",
        onProgress: (Float) -> Unit
    ): String = withContext(Dispatchers.IO) {
        val cr = context.contentResolver
        val defaultMime = when (mediaKind) {
            "audio" -> "audio/mp4"
            "photo" -> "image/jpeg"
            else -> "video/mp4"
        }
        val defaultExt = when (mediaKind) {
            "audio" -> "m4a"
            "photo" -> "jpg"
            else -> "mp4"
        }
        val mimeType = cr.getType(uri)?.takeIf { it.isNotBlank() } ?: defaultMime
        var fileName = "upload_${System.currentTimeMillis()}.$defaultExt"
        var fileSize = -1L

        cr.query(uri, null, null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameIdx >= 0) fileName = cursor.getString(nameIdx)?.takeIf { it.isNotBlank() } ?: fileName
                if (sizeIdx >= 0) fileSize = cursor.getLong(sizeIdx)
            }
        }
        if (!fileName.contains('.')) {
            fileName = "$fileName.$defaultExt"
        }

        if (fileSize <= 0L) {
            cr.openAssetFileDescriptor(uri, "r")?.use { afd ->
                fileSize = afd.length
            }
        }
        if (fileSize <= 0L) {
            throw IllegalStateException("Selected media file appears empty or unreadable.")
        }
        val maxLimit = if (mediaKind == "audio") Validation.MUSIC_MAX_BYTES else 100L * 1024L * 1024L
        if (fileSize > maxLimit) {
            val limitLabel = if (mediaKind == "audio") "25 MB" else "100 MB"
            throw IllegalStateException("File exceeds the $limitLabel upload limit.")
        }

        val tokenHolder = arrayOf(getIdToken(false))

        val executeWithAuthRefresh: suspend ((String) -> Request) -> okhttp3.Response = { buildRequest ->
            val firstResp = executeCall(buildRequest(tokenHolder[0]))
            if (firstResp.code == 401) {
                firstResp.close()
                tokenHolder[0] = getIdToken(true)
                executeCall(buildRequest(tokenHolder[0]))
            } else {
                firstResp
            }
        }

        val initBodyJson = JSONObject().apply {
            put("filename", fileName)
            put("mimeType", mimeType)
            put("totalSize", fileSize)
        }.toString()

        val (uploadId, chunkLimit) = executeWithAuthRefresh { token ->
            Request.Builder()
                .url("$baseUrl/api/upload/init")
                .header("X-Firebase-Auth", token)
                .post(initBodyJson.toRequestBody(jsonMedia))
                .build()
        }.use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to start upload." })
            }
            json.getString("uploadId") to json.optInt("maxChunkBytes", 512 * 1024)
        }

        val chunkSize = chunkLimit.coerceIn(256 * 1024, 512 * 1024)
        val buffer = ByteArray(chunkSize)
        var sentBytes = 0L
        var finalizeStarted = false

        fun openInputAtOffset(targetOffset: Long): java.io.InputStream {
            val stream = cr.openInputStream(uri) ?: throw IllegalStateException("Cannot open selected file.")
            var remaining = targetOffset
            while (remaining > 0L) {
                val skipped = stream.skip(remaining)
                if (skipped > 0L) {
                    remaining -= skipped
                } else {
                    val b = stream.read()
                    if (b == -1) break
                    remaining -= 1L
                }
            }
            return stream
        }

        var inputStream: java.io.InputStream? = null
        try {
            inputStream = openInputAtOffset(0L)
            while (true) {
                currentCoroutineContext().ensureActive()
                val stream = inputStream ?: throw IllegalStateException("Cannot open selected file.")
                var offset = 0
                while (offset < buffer.size) {
                    val read = stream.read(buffer, offset, buffer.size - offset)
                    if (read == -1) break
                    offset += read
                }
                if (offset == 0) break

                val chunkBody = buffer.toRequestBody(octetMedia, 0, offset)
                var lastErr: Exception? = null
                var chunkSucceeded = false
                var rewindOffset: Long? = null
                val chunkOffsetHeader = sentBytes.toString()

                for (attempt in 0..2) {
                    currentCoroutineContext().ensureActive()
                    try {
                        executeWithAuthRefresh { token ->
                            Request.Builder()
                                .url("$baseUrl/api/upload/chunk/$uploadId")
                                .header("X-Firebase-Auth", token)
                                .header("X-Chunk-Offset", chunkOffsetHeader)
                                .post(chunkBody)
                                .build()
                        }.use { resp ->
                            val raw = resp.body?.string().orEmpty()
                            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
                            if (resp.code == 409) {
                                val serverBytes = json.optLong("receivedBytes", -1L)
                                if (serverBytes >= sentBytes + offset) {
                                    sentBytes = serverBytes
                                    chunkSucceeded = true
                                } else if (serverBytes in 0 until sentBytes) {
                                    rewindOffset = serverBytes
                                } else {
                                    throw IllegalStateException(
                                        json.optString("error").takeIf { it.isNotBlank() }
                                            ?: "Upload sequence mismatch (${resp.code})."
                                    )
                                }
                            } else if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
                            } else if (!resp.isSuccessful) {
                                val msg = json.optString("error")
                                val retryable = resp.code == 408 || resp.code == 429 || resp.code >= 500
                                if (retryable && attempt < 2) {
                                    throw IOException(msg.takeIf { it.isNotBlank() } ?: "Upload chunk failed (${resp.code}).")
                                }
                                throw IllegalStateException(msg.takeIf { it.isNotBlank() } ?: "Upload chunk failed (${resp.code}).")
                            } else {
                                sentBytes += offset
                                chunkSucceeded = true
                            }
                        }
                        if (chunkSucceeded || rewindOffset != null) break
                    } catch (e: IOException) {
                        lastErr = e
                        if (attempt < 2) delay(700L * (attempt + 1))
                    }
                }

                if (rewindOffset != null) {
                    runCatching { inputStream?.close() }
                    inputStream = openInputAtOffset(rewindOffset!!)
                    sentBytes = rewindOffset!!
                    onProgress((sentBytes.toFloat() / fileSize.toFloat()).coerceIn(0f, 0.96f))
                    continue
                }

                if (!chunkSucceeded) {
                    throw lastErr ?: IllegalStateException("Network error while uploading video.")
                }

                onProgress((sentBytes.toFloat() / fileSize.toFloat()).coerceIn(0f, 0.96f))
            }

            currentCoroutineContext().ensureActive()
            finalizeStarted = true
            onProgress(0.97f)

            var mediaUrl: String? = null
            var needsPolling = false

            executeWithAuthRefresh { token ->
                Request.Builder()
                    .url("$baseUrl/api/upload/complete/$uploadId")
                    .header("X-Firebase-Auth", token)
                    .post(ByteArray(0).toRequestBody(octetMedia))
                    .build()
            }.use { resp ->
                val raw = resp.body?.string().orEmpty()
                val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
                if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                    throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
                }
                if (!resp.isSuccessful && resp.code != 202) {
                    throw IllegalStateException(json.optString("error").ifBlank { "Failed to finalize upload." })
                }
                if (resp.code == 202 || json.optBoolean("processing", false)) {
                    needsPolling = true
                } else {
                    mediaUrl = json.optString("url").takeIf { it.isNotBlank() }
                }
            }

            if (needsPolling || mediaUrl.isNullOrBlank()) {
                for (poll in 0 until 140) {
                    currentCoroutineContext().ensureActive()
                    delay(1500L)
                    onProgress(if (poll % 2 == 0) 0.98f else 0.99f)

                    var doneUrl: String? = null
                    executeWithAuthRefresh { token ->
                        Request.Builder()
                            .url("$baseUrl/api/upload/status/$uploadId")
                            .header("X-Firebase-Auth", token)
                            .get()
                            .build()
                    }.use { resp ->
                        val raw = resp.body?.string().orEmpty()
                        val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
                        if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                            throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
                        }
                        when (resp.code) {
                            200 -> {
                                doneUrl = json.optString("url").takeIf { it.isNotBlank() }
                                    ?: throw IllegalStateException("Missing processed video URL.")
                            }
                            202 -> {
                                // Still optimizing on server
                            }
                            else -> {
                                throw IllegalStateException(json.optString("error").ifBlank { "Failed to optimize uploaded video." })
                            }
                        }
                    }
                    if (!doneUrl.isNullOrBlank()) {
                        mediaUrl = doneUrl
                        break
                    }
                }
            }

            val finalUrl = mediaUrl ?: throw IllegalStateException("Video optimization timed out. Please try a shorter clip.")
            onProgress(1f)
            finalUrl
        } catch (ce: CancellationException) {
            if (!finalizeStarted) {
                withContext(NonCancellable) {
                    abortUploadSession(tokenHolder[0], uploadId)
                }
            }
            throw ce
        } catch (t: Throwable) {
            if (!finalizeStarted) {
                withContext(NonCancellable) {
                    abortUploadSession(tokenHolder[0], uploadId)
                }
            }
            throw t
        } finally {
            runCatching { inputStream?.close() }
        }
    }

    private suspend fun abortUploadSession(idToken: String, uploadId: String) = withContext(Dispatchers.IO) {
        runCatching {
            val req = Request.Builder()
                .url("$baseUrl/api/upload/abort/${URLEncoder.encode(uploadId, "UTF-8")}")
                .header("X-Firebase-Auth", idToken)
                .delete()
                .build()
            client.newCall(req).execute().close()
        }
    }

    suspend fun deleteUploadedMedia(
        idToken: String,
        mediaUrl: String,
        ownerId: String,
        ownerParam: String = "postId"
    ) = withContext(Dispatchers.IO) {
        if (!mediaUrl.startsWith("/api/media/") || ownerId.isBlank()) return@withContext
        val filename = mediaUrl.removePrefix("/api/media/").substringBefore('?')
        if (filename.isBlank() || filename.contains('/')) return@withContext
        val safeParam = if (ownerParam == "storyId") "storyId" else "postId"
        runCatching {
            val encodedFile = URLEncoder.encode(filename, "UTF-8")
            val encodedOwner = URLEncoder.encode(ownerId, "UTF-8")
            val req = Request.Builder()
                .url("$baseUrl/api/media/$encodedFile?$safeParam=$encodedOwner")
                .header("X-Firebase-Auth", idToken)
                .delete()
                .build()
            client.newCall(req).execute().close()
        }
    }

    suspend fun registerAndroidPush(
        idToken: String,
        deviceId: String,
        notifyLikes: Boolean,
        notifyComments: Boolean,
        notifyMessages: Boolean,
        notifyPayments: Boolean
    ): String = withContext(Dispatchers.IO) {
        val prefs = JSONObject().apply {
            put("notifyLikes", notifyLikes)
            put("notifyComments", notifyComments)
            put("notifyMessages", notifyMessages)
            put("notifyPayments", notifyPayments)
        }
        val body = JSONObject().apply {
            put("deviceId", deviceId)
            put("prefs", prefs)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/push/register-android")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to enable background notifications." })
            }
            json.optString("pollToken").takeIf { it.startsWith("jnp_") }
                ?: throw IllegalStateException("Missing background notification token.")
        }
    }

    suspend fun unregisterAndroidPush(idToken: String) = withContext(Dispatchers.IO) {
        runCatching {
            val req = Request.Builder()
                .url("$baseUrl/api/push/unregister-android")
                .header("X-Firebase-Auth", idToken)
                .post("{}".toRequestBody(jsonMedia))
                .build()
            executeCall(req).close()
        }
    }

    suspend fun updatePushPreferences(
        idToken: String,
        notifyLikes: Boolean,
        notifyComments: Boolean,
        notifyMessages: Boolean,
        notifyPayments: Boolean
    ) = withContext(Dispatchers.IO) {
        runCatching {
            val body = JSONObject().apply {
                put("notifyLikes", notifyLikes)
                put("notifyComments", notifyComments)
                put("notifyMessages", notifyMessages)
                put("notifyPayments", notifyPayments)
            }
            val req = Request.Builder()
                .url("$baseUrl/api/push/preferences")
                .header("X-Firebase-Auth", idToken)
                .post(body.toString().toRequestBody(jsonMedia))
                .build()
            executeCall(req).close()
        }
    }

    suspend fun sendTestPush(idToken: String): Pair<Int, Boolean> = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/push/test")
            .header("X-Firebase-Auth", idToken)
            .post("{}".toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to send test notification." })
            }
            json.optInt("webDelivered", 0) to json.optBoolean("androidQueued", false)
        }
    }

    suspend fun sendBackgroundPush(
        idToken: String,
        targetUid: String,
        type: String,
        title: String,
        bodyText: String,
        url: String,
        tag: String = ""
    ) = withContext(Dispatchers.IO) {
        runCatching {
            val body = JSONObject().apply {
                put("targetUid", targetUid)
                put("type", type)
                put("title", title.take(80))
                put("body", bodyText.take(200))
                put("url", url)
                if (tag.isNotBlank()) put("tag", tag.take(64))
            }
            val req = Request.Builder()
                .url("$baseUrl/api/push/send")
                .header("X-Firebase-Auth", idToken)
                .post(body.toString().toRequestBody(jsonMedia))
                .build()
            executeCall(req).close()
        }
    }

    /**
     * Compresses avatars/cover photos into Firestore-safe JPEG data URLs matching web size limits.
     */
    suspend fun compressImageUriToDataUrl(
        context: Context,
        uri: Uri,
        maxDimension: Int = 720,
        maxDataUrlLength: Int = 340_000
    ): String = withContext(Dispatchers.IO) {
        val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, boundsOpts)
        }
        val maxSide = max(boundsOpts.outWidth, boundsOpts.outHeight).coerceAtLeast(1)
        var sampleSize = 1
        while (maxSide / sampleSize > maxDimension * 2) {
            sampleSize *= 2
        }

        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val decoded = context.contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, decodeOpts)
        } ?: throw IllegalStateException("Unable to read selected image.")

        val scale = (maxDimension.toFloat() / max(decoded.width, decoded.height).toFloat()).coerceAtMost(1f)
        val scaled = if (scale < 1f) {
            Bitmap.createScaledBitmap(
                decoded,
                (decoded.width * scale).toInt().coerceAtLeast(1),
                (decoded.height * scale).toInt().coerceAtLeast(1),
                true
            )
        } else {
            decoded
        }

        var quality = 84
        var resultDataUrl = ""
        val baos = ByteArrayOutputStream()
        while (quality >= 40) {
            baos.reset()
            scaled.compress(Bitmap.CompressFormat.JPEG, quality, baos)
            val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            val candidate = "data:image/jpeg;base64,$b64"
            resultDataUrl = candidate
            if (candidate.length <= maxDataUrlLength) break
            quality -= 12
        }
        if (scaled !== decoded) decoded.recycle()
        decoded.recycle()
        if (resultDataUrl.length > maxDataUrlLength) {
            throw IllegalStateException("Selected image is too large even after compression.")
        }
        resultDataUrl
    }

    private fun parseCoinWalletJson(obj: JSONObject?): LiveCoinWallet {
        if (obj == null) return LiveCoinWallet()
        return LiveCoinWallet(
            uid = obj.optString("uid", ""),
            coins = obj.optInt("coins", 0).coerceAtLeast(0),
            earnedCoins = obj.optInt("earnedCoins", 0).coerceAtLeast(0),
            earnedNgn = obj.optDouble("earnedNgn", 0.0).coerceAtLeast(0.0),
            totalSentCoins = obj.optInt("totalSentCoins", 0).coerceAtLeast(0),
            totalRechargedCoins = obj.optInt("totalRechargedCoins", 0).coerceAtLeast(0),
            totalRechargedNgn = obj.optDouble("totalRechargedNgn", 0.0).coerceAtLeast(0.0),
            updatedAtMs = obj.optLong("updatedAtMs", 0L)
        )
    }

    private fun parseGiftEventJson(obj: JSONObject?): SentLiveGiftEvent? {
        if (obj == null) return null
        val emoji = obj.optString("giftEmoji", "")
        if (emoji.isBlank()) return null
        return SentLiveGiftEvent(
            id = obj.optString("id", ""),
            streamId = obj.optString("streamId", ""),
            hostUid = obj.optString("hostUid", ""),
            hostName = obj.optString("hostName", ""),
            senderUid = obj.optString("senderUid", ""),
            senderName = obj.optString("senderName", ""),
            senderHandle = obj.optString("senderHandle", ""),
            senderAvatar = obj.optString("senderAvatar", ""),
            giftId = obj.optString("giftId", ""),
            giftName = obj.optString("giftName", ""),
            giftEmoji = emoji,
            giftTier = obj.optString("giftTier", "classic"),
            quantity = obj.optInt("quantity", 1).coerceAtLeast(1),
            coinsTotal = obj.optInt("coinsTotal", 0),
            grossNgn = obj.optDouble("grossNgn", 0.0),
            creatorNgn = obj.optDouble("creatorNgn", 0.0),
            platformFeeNgn = obj.optDouble("platformFeeNgn", 0.0),
            createdAtMs = obj.optLong("createdAtMs", 0L)
        )
    }

    private fun parseStreamGiftSummaryJson(obj: JSONObject): LiveStreamGiftSummary {
        val topList = mutableListOf<LiveTopGifter>()
        val topArr = obj.optJSONArray("topGifters")
        if (topArr != null) {
            for (i in 0 until topArr.length()) {
                val item = topArr.optJSONObject(i) ?: continue
                topList.add(
                    LiveTopGifter(
                        uid = item.optString("uid", ""),
                        name = item.optString("name", "Supporter"),
                        handle = item.optString("handle", "viewer"),
                        avatar = item.optString("avatar", ""),
                        coins = item.optInt("coins", 0),
                        giftsCount = item.optInt("giftsCount", 0)
                    )
                )
            }
        }
        return LiveStreamGiftSummary(
            totalCoins = obj.optInt("totalCoins", 0),
            totalNgn = obj.optDouble("totalNgn", 0.0),
            giftsCount = obj.optInt("giftsCount", 0),
            topGifters = topList
        )
    }

    suspend fun getLiveGiftCatalog(): LiveGiftCatalog = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/live/gifts/catalog")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful || isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            val gifts = mutableListOf<LiveGiftItem>()
            val giftsArr = json.optJSONArray("gifts")
            if (giftsArr != null) {
                for (i in 0 until giftsArr.length()) {
                    val g = giftsArr.optJSONObject(i) ?: continue
                    gifts.add(
                        LiveGiftItem(
                            id = g.optString("id"),
                            name = g.optString("name"),
                            emoji = g.optString("emoji"),
                            coins = g.optInt("coins", 5),
                            priceNgn = g.optDouble("priceNgn", 50.0),
                            tier = g.optString("tier", "classic"),
                            accent = g.optString("accent", "emerald")
                        )
                    )
                }
            }
            val packs = mutableListOf<CoinRechargePack>()
            val packsArr = json.optJSONArray("packs")
            if (packsArr != null) {
                for (i in 0 until packsArr.length()) {
                    val p = packsArr.optJSONObject(i) ?: continue
                    packs.add(
                        CoinRechargePack(
                            id = p.optString("id"),
                            coins = p.optInt("coins", 50),
                            bonusCoins = p.optInt("bonusCoins", 0),
                            totalCoins = p.optInt("totalCoins", p.optInt("coins", 50)),
                            priceNgn = p.optDouble("priceNgn", 500.0),
                            badge = p.optString("badge", "")
                        )
                    )
                }
            }
            LiveGiftCatalog(
                coinValueNgn = json.optInt("coinValueNgn", 10),
                creatorSharePercent = json.optInt("creatorSharePercent", 80),
                paymentMode = json.optString("paymentMode", "unconfigured"),
                gifts = gifts,
                packs = packs
            )
        }
    }

    suspend fun getLiveCoinBalance(idToken: String): LiveCoinBalanceResult = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/live/coins/balance")
            .header("X-Firebase-Auth", idToken)
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error").ifBlank { "Unable to load live coin balance." })
            }
            val recharges = mutableListOf<LiveCoinRechargeRecord>()
            val recArr = json.optJSONArray("recharges")
            if (recArr != null) {
                for (i in 0 until recArr.length()) {
                    val r = recArr.optJSONObject(i) ?: continue
                    recharges.add(
                        LiveCoinRechargeRecord(
                            id = r.optString("id"),
                            uid = r.optString("uid"),
                            packId = r.optString("packId"),
                            coins = r.optInt("coins", 0),
                            amountNgn = r.optDouble("amountNgn", 0.0),
                            reference = r.optString("reference"),
                            createdAtMs = r.optLong("createdAtMs", 0L)
                        )
                    )
                }
            }
            val payouts = mutableListOf<LiveGiftPayoutRecord>()
            val payArr = json.optJSONArray("payouts")
            if (payArr != null) {
                for (i in 0 until payArr.length()) {
                    val p = payArr.optJSONObject(i) ?: continue
                    payouts.add(parseGiftPayoutJson(p))
                }
            }
            LiveCoinBalanceResult(
                wallet = parseCoinWalletJson(json.optJSONObject("wallet")),
                recharges = recharges,
                payouts = payouts,
                minBankPayoutNgn = json.optInt("minBankPayoutNgn", 500).coerceAtLeast(100),
                paymentMode = json.optString("paymentMode", "unconfigured")
            )
        }
    }

    suspend fun initializeCoinRecharge(
        idToken: String,
        packId: String
    ): CoinRechargeInitResult = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("packId", packId)
            put("platform", "android")
            put("callbackUrl", "jnconnect://paystack-callback")
        }
        val req = Request.Builder()
            .url("$baseUrl/api/live/coins/recharge/initialize")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error").ifBlank { "Could not start Paystack coin recharge." }
                )
            }
            CoinRechargeInitResult(
                reference = json.getString("reference"),
                authorizationUrl = json.getString("authorizationUrl"),
                coins = json.optInt("coins", 0),
                amountNgn = json.optDouble("amountNgn", 0.0)
            )
        }
    }

    suspend fun verifyCoinRecharge(
        idToken: String,
        reference: String
    ): CoinRechargeVerifyResult = withContext(Dispatchers.IO) {
        val body = JSONObject().put("reference", reference.trim())
        val req = Request.Builder()
            .url("$baseUrl/api/live/coins/recharge/verify")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@use CoinRechargeVerifyResult(
                    ok = false,
                    error = json.optString("error").ifBlank { "Unable to verify this coin recharge reference." }
                )
            }
            CoinRechargeVerifyResult(
                ok = true,
                alreadyCredited = json.optBoolean("alreadyCredited", false),
                creditedCoins = json.optInt("creditedCoins", 0),
                amountNgn = json.optDouble("amountNgn", 0.0),
                wallet = parseCoinWalletJson(json.optJSONObject("wallet"))
            )
        }
    }

    suspend fun getLiveStreamGiftSummary(streamId: String): LiveStreamGiftSummary = withContext(Dispatchers.IO) {
        val encoded = URLEncoder.encode(streamId, "UTF-8")
        val req = Request.Builder()
            .url("$baseUrl/api/live/gifts/stream/$encoded")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@use LiveStreamGiftSummary()
            }
            parseStreamGiftSummaryJson(json)
        }
    }

    suspend fun sendLiveGift(
        idToken: String,
        streamId: String,
        hostUid: String,
        hostName: String,
        giftId: String,
        quantity: Int,
        sender: PublicProfile
    ): SendLiveGiftResult = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("streamId", streamId)
            put("hostUid", hostUid)
            put("hostName", hostName)
            put("giftId", giftId)
            put("quantity", quantity.coerceIn(1, 20))
            put("senderName", sender.displayName)
            put("senderHandle", sender.handle)
            put("senderAvatar", sender.avatarUrl)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/live/gifts/send")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@use SendLiveGiftResult(
                    ok = false,
                    insufficientCoins = json.optString("code") == "INSUFFICIENT_COINS",
                    error = json.optString("error").ifBlank { "Could not send gift right now." }
                )
            }
            SendLiveGiftResult(
                ok = true,
                gift = parseGiftEventJson(json.optJSONObject("gift")),
                wallet = parseCoinWalletJson(json.optJSONObject("wallet")),
                summary = json.optJSONObject("summary")?.let { parseStreamGiftSummaryJson(it) }
            )
        }
    }

    private fun parseGiftPayoutJson(obj: JSONObject): LiveGiftPayoutRecord {
        return LiveGiftPayoutRecord(
            id = obj.optString("id", ""),
            uid = obj.optString("uid", ""),
            kind = obj.optString("kind", "bank_transfer"),
            amountNgn = obj.optDouble("amountNgn", 0.0),
            coinsDebited = obj.optInt("coinsDebited", 0),
            coinsCredited = obj.optInt("coinsCredited", 0),
            bankCode = obj.optString("bankCode", ""),
            bankName = obj.optString("bankName", ""),
            accountNumber = obj.optString("accountNumber", ""),
            accountName = obj.optString("accountName", ""),
            reference = obj.optString("reference", ""),
            status = obj.optString("status", "pending"),
            error = obj.optString("error", ""),
            createdAtMs = obj.optLong("createdAtMs", 0L)
        )
    }

    suspend fun getLiveGiftLeaderboard(range: String = "week"): LiveGiftLeaderboard = withContext(Dispatchers.IO) {
        val safeRange = if (range == "all") "all" else "week"
        val req = Request.Builder()
            .url("$baseUrl/api/live/gifts/leaderboard?range=$safeRange")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@use LiveGiftLeaderboard(range = safeRange)
            }
            fun parseList(arr: JSONArray?): List<LiveLeaderboardEntry> {
                val out = mutableListOf<LiveLeaderboardEntry>()
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val item = arr.optJSONObject(i) ?: continue
                        out.add(
                            LiveLeaderboardEntry(
                                uid = item.optString("uid", ""),
                                name = item.optString("name", "Member"),
                                handle = item.optString("handle", ""),
                                avatar = item.optString("avatar", ""),
                                coins = item.optInt("coins", 0),
                                amountNgn = item.optDouble("amountNgn", 0.0),
                                giftsCount = item.optInt("giftsCount", 0)
                            )
                        )
                    }
                }
                return out
            }
            LiveGiftLeaderboard(
                range = json.optString("range", safeRange),
                topCreators = parseList(json.optJSONArray("topCreators")),
                topGifters = parseList(json.optJSONArray("topGifters"))
            )
        }
    }

    suspend fun convertGiftEarningsToCoins(
        idToken: String,
        amountNgn: Int
    ): GiftConvertResult = withContext(Dispatchers.IO) {
        val body = JSONObject().put("amountNgn", amountNgn)
        val req = Request.Builder()
            .url("$baseUrl/api/live/coins/convert")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@use GiftConvertResult(
                    ok = false,
                    error = json.optString("error").ifBlank { "Could not convert gift earnings right now." }
                )
            }
            GiftConvertResult(
                ok = true,
                convertedNgn = json.optDouble("convertedNgn", 0.0),
                creditedCoins = json.optInt("creditedCoins", 0),
                wallet = parseCoinWalletJson(json.optJSONObject("wallet")),
                payout = json.optJSONObject("payout")?.let { parseGiftPayoutJson(it) }
            )
        }
    }

    suspend fun withdrawGiftEarningsToBank(
        idToken: String,
        amountNgn: Int,
        bankCode: String,
        bankName: String,
        accountNumber: String,
        accountName: String
    ): GiftWithdrawResult = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("amountNgn", amountNgn)
            put("bankCode", bankCode)
            put("bankName", bankName)
            put("accountNumber", accountNumber)
            put("accountName", accountName)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/live/coins/withdraw")
            .header("X-Firebase-Auth", idToken)
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            val parsedWallet = json.optJSONObject("wallet")?.let { parseCoinWalletJson(it) }
            val parsedPayout = json.optJSONObject("payout")?.let { parseGiftPayoutJson(it) }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@use GiftWithdrawResult(
                    ok = false,
                    wallet = parsedWallet,
                    payout = parsedPayout,
                    error = json.optString("error").ifBlank { "Could not initiate bank withdrawal right now." }
                )
            }
            GiftWithdrawResult(
                ok = true,
                wallet = parsedWallet,
                payout = parsedPayout
            )
        }
    }

    // --- Page Messaging (/api/community/pages/...) ---

    private fun parsePageDirectMessageJson(obj: JSONObject): PageDirectMessage = PageDirectMessage(
        id = obj.optString("id", ""),
        senderUid = obj.optString("senderUid", ""),
        senderRole = obj.optString("senderRole", "user"),
        senderName = obj.optString("senderName", "Member"),
        senderHandle = obj.optString("senderHandle", ""),
        senderAvatar = obj.optString("senderAvatar", ""),
        text = obj.optString("text", ""),
        createdAtMs = obj.optLong("createdAtMs", 0L)
    )

    private fun parsePageMessageThreadJson(obj: JSONObject): PageMessageThread {
        val msgsArr = obj.optJSONArray("messages")
        val messages = mutableListOf<PageDirectMessage>()
        if (msgsArr != null) {
            for (i in 0 until msgsArr.length()) {
                val m = msgsArr.optJSONObject(i) ?: continue
                messages.add(parsePageDirectMessageJson(m))
            }
        }
        return PageMessageThread(
            id = obj.optString("id", ""),
            pageId = obj.optString("pageId", ""),
            pageName = obj.optString("pageName", "Page"),
            pageHandle = obj.optString("pageHandle", "page"),
            pageAvatar = obj.optString("pageAvatar", ""),
            pageOwnerUid = obj.optString("pageOwnerUid", ""),
            visitorUid = obj.optString("visitorUid", ""),
            visitorName = obj.optString("visitorName", "Member"),
            visitorHandle = obj.optString("visitorHandle", "member"),
            visitorAvatar = obj.optString("visitorAvatar", ""),
            messages = messages,
            lastMessage = obj.optString("lastMessage", ""),
            ownerUnread = obj.optInt("ownerUnread", 0),
            visitorUnread = obj.optInt("visitorUnread", 0),
            createdAtMs = obj.optLong("createdAtMs", 0L),
            updatedAtMs = obj.optLong("updatedAtMs", 0L)
        )
    }

    suspend fun getPageThreads(
        idToken: String,
        pageId: String
    ): List<PageMessageThread> = withContext(Dispatchers.IO) {
        val safePageId = URLEncoder.encode(pageId.trim(), "UTF-8")
        val req = Request.Builder()
            .url("$baseUrl/api/community/pages/$safePageId/threads")
            .header("X-Firebase-Auth", idToken)
            .header("Authorization", "Bearer $idToken")
            .get()
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error").ifBlank { "Unable to load Page messages." }
                )
            }
            val arr = json.optJSONArray("threads") ?: return@withContext emptyList()
            val out = mutableListOf<PageMessageThread>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                out.add(parsePageMessageThreadJson(item))
            }
            out
        }
    }

    suspend fun sendPageMessage(
        idToken: String,
        pageId: String,
        text: String,
        senderRole: String,
        threadId: String? = null,
        pageName: String = "",
        pageHandle: String = "",
        pageAvatar: String = "",
        pageOwnerUid: String = "",
        senderName: String = "",
        senderHandle: String = "",
        senderAvatar: String = ""
    ): PageMessageThread = withContext(Dispatchers.IO) {
        val safePageId = URLEncoder.encode(pageId.trim(), "UTF-8")
        val body = JSONObject().apply {
            put("text", text.trim().take(1000))
            put("senderRole", if (senderRole == "page") "page" else "user")
            if (!threadId.isNullOrBlank()) put("threadId", threadId)
            put("pageName", pageName.take(60))
            put("pageHandle", pageHandle.take(24))
            if (!pageAvatar.startsWith("data:")) put("pageAvatar", pageAvatar.take(500))
            put("pageOwnerUid", pageOwnerUid.take(128))
            put("senderName", senderName.take(60))
            put("senderHandle", senderHandle.take(24))
            if (!senderAvatar.startsWith("data:")) put("senderAvatar", senderAvatar.take(500))
        }
        val req = Request.Builder()
            .url("$baseUrl/api/community/pages/$safePageId/messages")
            .header("X-Firebase-Auth", idToken)
            .header("Authorization", "Bearer $idToken")
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        executeCall(req).use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (isHtmlOrUnpublishedBackend(resp.code, raw, json)) {
                throw BackendUnavailableException(resp.code, unpublishedBackendMessage(resp.code))
            }
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error").ifBlank { "Could not send Page message." }
                )
            }
            val threadObj = json.optJSONObject("thread")
                ?: throw IllegalStateException("Server did not return the updated thread.")
            parsePageMessageThreadJson(threadObj)
        }
    }

    suspend fun markPageThreadRead(
        idToken: String,
        pageId: String,
        threadId: String
    ) = withContext(Dispatchers.IO) {
        val safePageId = URLEncoder.encode(pageId.trim(), "UTF-8")
        val safeThreadId = URLEncoder.encode(threadId.trim(), "UTF-8")
        val req = Request.Builder()
            .url("$baseUrl/api/community/pages/$safePageId/threads/$safeThreadId/read")
            .header("X-Firebase-Auth", idToken)
            .header("Authorization", "Bearer $idToken")
            .post("{}".toRequestBody(jsonMedia))
            .build()
        runCatching { executeCall(req).use { } }
    }

    // --- JN AI Assistant (/api/ai/assistant with SSE streaming) ---

    data class JnAiAssistantResult(
        val reply: String,
        val editedMediaUrl: String? = null,
        val editedMediaType: String? = null,
        val editedFileName: String? = null,
        val editedTextPreview: String? = null
    )

    suspend fun streamJnAiAssistant(
        idToken: String,
        message: String,
        history: List<JnAiMessage>,
        imageDataUrl: String? = null,
        mediaUrl: String? = null,
        mediaType: String? = null,
        secondaryImageDataUrl: String? = null,
        documentText: String? = null,
        documentDataUrl: String? = null,
        fileName: String? = null,
        mimeType: String? = null,
        editMode: Boolean = false,
        userName: String = "",
        style: String = "concise",
        language: String = "english",
        onDelta: (String) -> Unit
    ): JnAiAssistantResult = withContext(Dispatchers.IO) {
        val historyArr = JSONArray()
        history.takeLast(6).forEach { turn ->
            val role = if (turn.role == "assistant") "assistant" else "user"
            val text = turn.text.trim().take(900)
            if (text.isNotBlank()) {
                historyArr.put(
                    JSONObject().apply {
                        put("role", role)
                        put("text", text)
                    }
                )
            }
        }
        val wantsDrawOrEditText = Regex(
            "\\b(draw|sketch|paint|illustrate|design|create|generate|make|edit|animate)\\b|\\b(picture|image|logo|poster|sticker|cartoon|video)\\b",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(message)
        val isLongMediaOp = editMode ||
            wantsDrawOrEditText ||
            !mediaUrl.isNullOrBlank() ||
            !imageDataUrl.isNullOrBlank() ||
            !documentText.isNullOrBlank() ||
            !documentDataUrl.isNullOrBlank()
        val body = JSONObject().apply {
            put("message", message.trim().take(4000))
            put("history", historyArr)
            if (!imageDataUrl.isNullOrBlank()) put("imageDataUrl", imageDataUrl)
            if (!mediaUrl.isNullOrBlank()) put("mediaUrl", mediaUrl)
            if (!mediaType.isNullOrBlank()) put("mediaType", mediaType)
            if (!secondaryImageDataUrl.isNullOrBlank()) put("secondaryImageDataUrl", secondaryImageDataUrl)
            if (!documentText.isNullOrBlank()) put("documentText", documentText)
            if (!documentDataUrl.isNullOrBlank()) put("documentDataUrl", documentDataUrl)
            if (!fileName.isNullOrBlank()) put("fileName", fileName)
            if (!mimeType.isNullOrBlank()) put("mimeType", mimeType)
            put("editMode", editMode)
            if (userName.isNotBlank()) put("userName", userName.take(60))
            put("style", style)
            put("language", language)
            put("stream", !isLongMediaOp)
        }

        val req = Request.Builder()
            .url("$baseUrl/api/ai/assistant")
            .header("X-Firebase-Auth", idToken)
            .header("Authorization", "Bearer $idToken")
            .header("Accept", "text/event-stream")
            .post(body.toString().toRequestBody(jsonMedia))
            .build()

        val aiClient = client.newBuilder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(if (isLongMediaOp) 180L else 35L, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        val resp = try {
            aiClient.newCall(req).execute()
        } catch (io: IOException) {
            throw BackendUnavailableException(0, "Unable to reach JN AI Assistant: ${io.message ?: "network error"}")
        }

        resp.use { r ->
            val contentType = r.header("Content-Type").orEmpty().lowercase(Locale.US)
            if (!r.isSuccessful || !contentType.contains("text/event-stream")) {
                val raw = r.body?.string().orEmpty()
                val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
                if (isHtmlOrUnpublishedBackend(r.code, raw, json)) {
                    throw BackendUnavailableException(r.code, unpublishedBackendMessage(r.code))
                }
                if (!r.isSuccessful || !json.optBoolean("ok", false)) {
                    throw IllegalStateException(
                        json.optString("error").ifBlank { "JN AI Assistant could not reply right now." }
                    )
                }
                val editedUrl = json.optString("editedMediaUrl", "").ifBlank { null }
                val reply = json.optString("reply", "").trim().ifBlank {
                    if (editedUrl != null) "Your edited media is ready!" else ""
                }
                if (reply.isBlank() && editedUrl == null) {
                    throw IllegalStateException("JN AI Assistant returned an empty response. Please try again.")
                }
                onDelta(reply)
                return@withContext JnAiAssistantResult(
                    reply = reply,
                    editedMediaUrl = editedUrl,
                    editedMediaType = json.optString("editedMediaType", "").ifBlank { null },
                    editedFileName = json.optString("editedFileName", "").ifBlank { null },
                    editedTextPreview = json.optString("editedTextPreview", "").ifBlank { null }
                )
            }

            val source = r.body?.source()
                ?: throw IllegalStateException("Streaming response was empty. Please try again.")
            val fullBuilder = StringBuilder()

            while (!source.exhausted()) {
                currentCoroutineContext().ensureActive()
                val line = source.readUtf8Line() ?: break
                if (!line.startsWith("data:")) continue
                val jsonStr = line.substring(5).trim()
                if (jsonStr.isEmpty()) continue
                val payload = runCatching { JSONObject(jsonStr) }.getOrNull() ?: continue
                val err = payload.optString("error", "")
                if (err.isNotBlank()) {
                    throw IllegalStateException(err)
                }
                val delta = payload.optString("delta", "")
                if (delta.isNotEmpty()) {
                    fullBuilder.append(delta)
                    onDelta(fullBuilder.toString())
                }
                if (payload.optBoolean("done", false)) {
                    break
                }
            }

            val finalText = fullBuilder.toString().trim()
            if (finalText.isBlank()) {
                throw IllegalStateException("JN AI Assistant returned an empty response. Please rephrase and try again.")
            }
            JnAiAssistantResult(reply = finalText)
        }
    }
}
