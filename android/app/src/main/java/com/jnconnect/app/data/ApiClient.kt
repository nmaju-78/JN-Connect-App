package com.jnconnect.app.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import com.jnconnect.app.BuildConfig
import com.jnconnect.app.model.PaystackInitResult
import com.jnconnect.app.model.PaystackVerifyResult
import com.jnconnect.app.model.ProviderStatus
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

class ApiClient(
    private val baseUrl: String = BuildConfig.API_BASE_URL.trimEnd('/')
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(90, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val octetMedia = "application/octet-stream".toMediaType()

    suspend fun getProviderStatus(): ProviderStatus = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/provider-status")
            .get()
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            ProviderStatus(
                paystackConfigured = json.optBoolean("paystackConfigured", false),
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
            .header("X-Firebase-Auth", "Bearer $idToken")
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error", "Unable to save Wallet PIN."))
            }
            json.getString("pinHash") to json.optString("pinUpdatedAt", "")
        }
    }

    suspend fun initializePaystackDeposit(
        idToken: String,
        amount: Double,
        idempotencyKey: String
    ): PaystackInitResult = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("amount", amount)
            put("idempotencyKey", idempotencyKey)
            put("platform", "android")
            put("callbackUrl", "jnconnect://paystack-callback")
        }
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/paystack/initialize")
            .header("X-Firebase-Auth", "Bearer $idToken")
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                throw IllegalStateException(
                    json.optString("error", "Unable to start Paystack checkout. Wallet balance unchanged.")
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
            .header("X-Firebase-Auth", "Bearer $idToken")
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            val verified = resp.isSuccessful &&
                json.optBoolean("verified", false) &&
                json.optString("gatewayStatus") == "success"
            PaystackVerifyResult(
                verified = verified,
                gatewayStatus = json.optString("gatewayStatus", if (verified) "success" else "failed"),
                reference = json.optString("reference", reference),
                amount = json.optDouble("amount", 0.0),
                message = json.optString(
                    "error",
                    if (verified) "Verified via Paystack (${json.optString("channel", "Paystack")})"
                    else "Payment not verified. Wallet balance unchanged."
                )
            )
        }
    }

    suspend fun processWalletTransaction(
        idToken: String,
        payload: JSONObject
    ): ServerProcessResult = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("$baseUrl/api/wallet/process")
            .header("X-Firebase-Auth", "Bearer $idToken")
            .post(payload.toString().toRequestBody(jsonMedia))
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful || !json.optBoolean("ok", false)) {
                return@withContext ServerProcessResult(
                    ok = false,
                    gatewayStatus = json.optString("gatewayStatus", "failed"),
                    error = json.optString("error", "Transaction declined. Wallet balance unchanged."),
                    httpStatus = resp.code
                )
            }
            ServerProcessResult(
                ok = true,
                gatewayStatus = "success",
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
     * Streams video or high-res photo from Android URI in 4 MB chunks (up to 100 MB),
     * matching /api/upload/init -> /chunk -> /complete without exhausting RAM on Tecno Pop 10.
     */
    suspend fun uploadMediaChunked(
        context: Context,
        idToken: String,
        uri: Uri,
        isVideo: Boolean = true,
        onProgress: (Float) -> Unit
    ): String = withContext(Dispatchers.IO) {
        val cr = context.contentResolver
        val defaultMime = if (isVideo) "video/mp4" else "image/jpeg"
        val defaultExt = if (isVideo) "mp4" else "jpg"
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
        if (fileSize > 100L * 1024L * 1024L) {
            throw IllegalStateException("File exceeds the 100 MB upload limit.")
        }

        val initBody = JSONObject().apply {
            put("filename", fileName)
            put("mimeType", mimeType)
            put("totalSize", fileSize)
        }
        val initReq = Request.Builder()
            .url("$baseUrl/api/upload/init")
            .header("X-Firebase-Auth", "Bearer $idToken")
            .post(initBody.toString().toRequestBody(jsonMedia))
            .build()

        val (uploadId, chunkLimit) = client.newCall(initReq).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error", "Unable to start upload."))
            }
            json.getString("uploadId") to json.optInt("maxChunkBytes", 4 * 1024 * 1024)
        }

        val chunkSize = chunkLimit.coerceIn(512 * 1024, 4 * 1024 * 1024)
        val buffer = ByteArray(chunkSize)
        var sentBytes = 0L

        try {
            cr.openInputStream(uri)?.use { input ->
                while (true) {
                    currentCoroutineContext().ensureActive()
                    var offset = 0
                    while (offset < buffer.size) {
                        val read = input.read(buffer, offset, buffer.size - offset)
                        if (read == -1) break
                        offset += read
                    }
                    if (offset == 0) break

                    val chunkBody = buffer.toRequestBody(octetMedia, 0, offset)
                    var lastErr: Exception? = null
                    var chunkSucceeded = false

                    for (attempt in 0..1) {
                        currentCoroutineContext().ensureActive()
                        val chunkReq = Request.Builder()
                            .url("$baseUrl/api/upload/chunk/$uploadId")
                            .header("X-Firebase-Auth", "Bearer $idToken")
                            .post(chunkBody)
                            .build()
                        try {
                            client.newCall(chunkReq).execute().use { resp ->
                                if (!resp.isSuccessful) {
                                    val raw = resp.body?.string().orEmpty()
                                    val msg = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                                    throw IllegalStateException(msg?.takeIf { it.isNotBlank() } ?: "Upload chunk failed.")
                                }
                            }
                            chunkSucceeded = true
                            break
                        } catch (e: IOException) {
                            lastErr = e
                            if (attempt == 0) delay(750)
                        }
                    }

                    if (!chunkSucceeded) {
                        throw lastErr ?: IllegalStateException("Network error while uploading video.")
                    }

                    sentBytes += offset
                    onProgress((sentBytes.toFloat() / fileSize.toFloat()).coerceIn(0f, 0.96f))
                }
            } ?: throw IllegalStateException("Cannot open selected file.")

            currentCoroutineContext().ensureActive()
            val completeReq = Request.Builder()
                .url("$baseUrl/api/upload/complete/$uploadId")
                .header("X-Firebase-Auth", "Bearer $idToken")
                .post(ByteArray(0).toRequestBody(octetMedia))
                .build()

            val mediaUrl = client.newCall(completeReq).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val json = runCatching { JSONObject(raw) }.getOrNull() ?: JSONObject()
                if (!resp.isSuccessful) {
                    throw IllegalStateException(json.optString("error", "Failed to finalize upload."))
                }
                json.getString("url")
            }
            onProgress(1f)
            mediaUrl
        } catch (ce: CancellationException) {
            withContext(NonCancellable) {
                abortUploadSession(idToken, uploadId)
            }
            throw ce
        }
    }

    private suspend fun abortUploadSession(idToken: String, uploadId: String) = withContext(Dispatchers.IO) {
        runCatching {
            val req = Request.Builder()
                .url("$baseUrl/api/upload/abort/${URLEncoder.encode(uploadId, "UTF-8")}")
                .header("X-Firebase-Auth", "Bearer $idToken")
                .delete()
                .build()
            client.newCall(req).execute().close()
        }
    }

    suspend fun deleteUploadedMedia(
        idToken: String,
        mediaUrl: String,
        postId: String
    ) = withContext(Dispatchers.IO) {
        if (!mediaUrl.startsWith("/api/media/") || postId.isBlank()) return@withContext
        val filename = mediaUrl.removePrefix("/api/media/").substringBefore('?')
        if (filename.isBlank() || filename.contains('/')) return@withContext
        runCatching {
            val encodedFile = URLEncoder.encode(filename, "UTF-8")
            val encodedPost = URLEncoder.encode(postId, "UTF-8")
            val req = Request.Builder()
                .url("$baseUrl/api/media/$encodedFile?postId=$encodedPost")
                .header("X-Firebase-Auth", "Bearer $idToken")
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
