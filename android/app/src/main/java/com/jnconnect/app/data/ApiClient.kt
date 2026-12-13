package com.jnconnect.app.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import com.jnconnect.app.BuildConfig
import com.jnconnect.app.model.BankOption
import com.jnconnect.app.model.BankReceiveAccountResult
import com.jnconnect.app.model.BankResolveResult
import com.jnconnect.app.model.BankTransferCheckRef
import com.jnconnect.app.model.LiveEligibilityResponse
import com.jnconnect.app.model.MusicCatalogTrack
import com.jnconnect.app.model.PaystackInitResult
import com.jnconnect.app.model.PaystackVerifyResult
import com.jnconnect.app.model.ProviderStatus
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
import java.io.IOException
import java.net.URLEncoder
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
    private val baseUrl: String = BuildConfig.API_BASE_URL.trimEnd('/')
) {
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
}
