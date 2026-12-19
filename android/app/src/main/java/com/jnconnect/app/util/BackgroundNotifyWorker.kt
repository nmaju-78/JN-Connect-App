package com.jnconnect.app.util

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.jnconnect.app.data.ServerConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class BackgroundNotifyWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        ServerConfig.init(applicationContext)
        if (!NotificationHelper.isBackgroundEnabled(applicationContext)) {
            return@withContext Result.success()
        }
        val token = NotificationHelper.getPollToken(applicationContext)
            ?: return@withContext Result.success()

        val baseUrl = ServerConfig.getApiBaseUrl().trimEnd('/')
        val req = Request.Builder()
            .url("$baseUrl/api/notifications/pending")
            .header("Authorization", "Bearer $token")
            .get()
            .build()

        val deliveredIds = mutableListOf<String>()
        try {
            client.newCall(req).execute().use { resp ->
                if (resp.code == 401) {
                    // Token expired or revoked (e.g., server restarted or user signed out elsewhere)
                    return@withContext Result.success()
                }
                if (!resp.isSuccessful) {
                    return@withContext Result.retry()
                }
                val raw = resp.body?.string().orEmpty()
                val json = runCatching { JSONObject(raw) }.getOrNull() ?: return@withContext Result.success()
                val alerts = json.optJSONArray("alerts") ?: return@withContext Result.success()
                for (i in 0 until alerts.length()) {
                    val item = alerts.optJSONObject(i) ?: continue
                    val id = item.optString("id", "").trim()
                    val type = item.optString("type", "message").trim()
                    val title = item.optString("title", "JN CONNECT").trim()
                    val body = item.optString("body", "").trim()
                    val url = item.optString("url", "/?tab=feed").trim()
                    if (id.isBlank() || body.isBlank()) continue
                    NotificationHelper.showNotification(
                        context = applicationContext,
                        id = id,
                        type = type,
                        title = title,
                        body = body,
                        url = url
                    )
                    deliveredIds.add(id)
                }
            }

            if (deliveredIds.isNotEmpty()) {
                val ackParam = URLEncoder.encode(deliveredIds.joinToString(","), "UTF-8")
                val ackReq = Request.Builder()
                    .url("$baseUrl/api/notifications/pending?ack=$ackParam")
                    .header("Authorization", "Bearer $token")
                    .get()
                    .build()
                runCatching { client.newCall(ackReq).execute().close() }
            }
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
