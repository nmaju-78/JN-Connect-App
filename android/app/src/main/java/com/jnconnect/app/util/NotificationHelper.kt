package com.jnconnect.app.util

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.jnconnect.app.MainActivity
import com.jnconnect.app.R
import java.util.UUID
import java.util.concurrent.TimeUnit

object NotificationHelper {
    const val EXTRA_OPEN_TAB = "jn_open_tab"

    const val CHANNEL_MESSAGES = "jn_messages"
    const val CHANNEL_CALLS = "jn_calls"
    const val CHANNEL_PAYMENTS = "jn_payments"
    const val CHANNEL_SOCIAL = "jn_social"

    private const val PREFS_NAME = "jn_push_prefs_v1"
    private const val KEY_POLL_TOKEN = "poll_token"
    private const val KEY_DEVICE_ID = "device_id"
    private const val KEY_ENABLED = "background_enabled"

    private const val PERIODIC_WORK_NAME = "jn_bg_notify_periodic"
    private const val IMMEDIATE_WORK_NAME = "jn_bg_notify_once"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getOrCreateDeviceId(context: Context): String {
        val sp = prefs(context)
        val existing = sp.getString(KEY_DEVICE_ID, null)
        if (!existing.isNullOrBlank()) return existing
        val created = "and_${UUID.randomUUID().toString().replace("-", "").take(20)}"
        sp.edit().putString(KEY_DEVICE_ID, created).apply()
        return created
    }

    fun savePollToken(context: Context, token: String) {
        prefs(context).edit()
            .putString(KEY_POLL_TOKEN, token)
            .putBoolean(KEY_ENABLED, true)
            .apply()
    }

    fun getPollToken(context: Context): String? =
        prefs(context).getString(KEY_POLL_TOKEN, null)?.takeIf { it.startsWith("jnp_") }

    fun isBackgroundEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ENABLED, true) && !getPollToken(context).isNullOrBlank()

    fun setBackgroundEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_ENABLED, enabled).apply()
    }

    fun clearSession(context: Context) {
        prefs(context).edit()
            .remove(KEY_POLL_TOKEN)
            .putBoolean(KEY_ENABLED, false)
            .apply()
        cancelBackgroundWorker(context)
    }

    fun hasNotificationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val channels = listOf(
            NotificationChannel(
                CHANNEL_MESSAGES,
                "Messages",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Alerts for new direct messages and voice notes"
                enableVibration(true)
            },
            NotificationChannel(
                CHANNEL_CALLS,
                "Calls",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Alerts for incoming voice and video calls"
                enableVibration(true)
            },
            NotificationChannel(
                CHANNEL_PAYMENTS,
                "Wallet & Payments",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Alerts for incoming Naira transfers and receipts"
                enableVibration(true)
            },
            NotificationChannel(
                CHANNEL_SOCIAL,
                "Likes & Comments",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Alerts for post reactions, comments, and live activity"
            }
        )
        nm.createNotificationChannels(channels)
    }

    private fun extractTabFromUrl(rawUrl: String?): String {
        val cleaned = rawUrl?.trim().orEmpty()
        if (cleaned.startsWith("/")) {
            val tab = runCatching { Uri.parse("https://jn.local$cleaned").getQueryParameter("tab") }.getOrNull()
            if (tab in setOf("feed", "messages", "wallet", "live", "reels", "pages", "profile", "settings")) {
                return tab!!
            }
        }
        return "feed"
    }

    fun showNotification(
        context: Context,
        id: String,
        type: String,
        title: String,
        body: String,
        url: String?
    ) {
        if (!hasNotificationPermission(context)) return
        ensureChannels(context)

        val channelId = when (type) {
            "message" -> CHANNEL_MESSAGES
            "call" -> CHANNEL_CALLS
            "payment" -> CHANNEL_PAYMENTS
            else -> CHANNEL_SOCIAL
        }

        val targetTab = extractTabFromUrl(url)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_OPEN_TAB, targetTab)
        }
        val reqCode = (id.hashCode() and 0x7FFFFFFF)
        val pendingIntent = PendingIntent.getActivity(
            context,
            reqCode,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val priority = when (type) {
            "message", "call", "payment" -> NotificationCompat.PRIORITY_HIGH
            else -> NotificationCompat.PRIORITY_DEFAULT
        }

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title.ifBlank { "JN CONNECT" }.take(80))
            .setContentText(body.take(200))
            .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(200)))
            .setPriority(priority)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        runCatching {
            NotificationManagerCompat.from(context).notify(reqCode, notification)
        }
    }

    fun scheduleBackgroundWorker(context: Context) {
        if (!isBackgroundEnabled(context)) return
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = PeriodicWorkRequestBuilder<BackgroundNotifyWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
            PERIODIC_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun enqueueImmediateCheck(context: Context) {
        if (!isBackgroundEnabled(context)) return
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = OneTimeWorkRequestBuilder<BackgroundNotifyWorker>()
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            IMMEDIATE_WORK_NAME,
            ExistingWorkPolicy.REPLACE,
            request
        )
    }

    fun cancelBackgroundWorker(context: Context) {
        val wm = WorkManager.getInstance(context.applicationContext)
        wm.cancelUniqueWork(PERIODIC_WORK_NAME)
        wm.cancelUniqueWork(IMMEDIATE_WORK_NAME)
    }
}
