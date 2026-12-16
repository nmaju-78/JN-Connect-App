package com.jnconnect.app.data

import android.content.Context
import android.content.SharedPreferences
import android.net.Uri
import com.jnconnect.app.BuildConfig

object ServerConfig {
    private const val PREFS_NAME = "jn_server_config_v1"
    private const val KEY_CUSTOM_BASE_URL = "custom_api_base_url"

    @Volatile
    private var prefs: SharedPreferences? = null

    @Volatile
    private var cachedBaseUrl: String = BuildConfig.API_BASE_URL.trimEnd('/')

    private fun isTrustedServerUrl(candidate: String): Boolean {
        val uri = runCatching { Uri.parse(candidate) }.getOrNull() ?: return false
        val scheme = uri.scheme?.lowercase() ?: return false
        val host = uri.host?.lowercase() ?: return false
        if (!uri.userInfo.isNullOrBlank()) return false
        if (scheme == "https") {
            return host.isNotBlank() && !host.contains(" ")
        }
        if (scheme == "http" && BuildConfig.DEBUG) {
            return host == "10.0.2.2" || host == "localhost" || host == "127.0.0.1"
        }
        return false
    }

    fun init(context: Context) {
        val sp = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs = sp
        val saved = sp.getString(KEY_CUSTOM_BASE_URL, null)?.trim()?.trimEnd('/')
        cachedBaseUrl = if (!saved.isNullOrBlank() && isTrustedServerUrl(saved)) {
            saved
        } else {
            if (!saved.isNullOrBlank()) {
                sp.edit().remove(KEY_CUSTOM_BASE_URL).apply()
            }
            defaultBaseUrl()
        }
    }

    fun defaultBaseUrl(): String = BuildConfig.API_BASE_URL.trimEnd('/')

    fun getApiBaseUrl(): String = cachedBaseUrl.ifBlank { defaultBaseUrl() }

    fun hasCustomBaseUrl(): Boolean = getApiBaseUrl() != defaultBaseUrl()

    fun getLiveWebSocketUrl(): String {
        val base = getApiBaseUrl()
        val wsBase = when {
            base.startsWith("https://", ignoreCase = true) -> "wss://${base.substring(8)}"
            base.startsWith("http://", ignoreCase = true) -> "ws://${base.substring(7)}"
            else -> "wss://$base"
        }
        return "$wsBase/ws/live"
    }

    fun getChatWebSocketUrl(): String {
        val base = getApiBaseUrl()
        val wsBase = when {
            base.startsWith("https://", ignoreCase = true) -> "wss://${base.substring(8)}"
            base.startsWith("http://", ignoreCase = true) -> "ws://${base.substring(7)}"
            else -> "wss://$base"
        }
        return "$wsBase/ws/chat"
    }

    fun setCustomBaseUrl(rawUrl: String): String {
        val cleaned = rawUrl.trim().trimEnd('/')
        if (cleaned.isBlank()) {
            return resetToDefault()
        }
        if (cleaned.startsWith("http://", ignoreCase = true) && !isTrustedServerUrl(cleaned)) {
            throw IllegalArgumentException("Cleartext HTTP servers are blocked. Enter an HTTPS server URL.")
        }
        val normalized = if (cleaned.startsWith("https://", ignoreCase = true) || cleaned.startsWith("http://", ignoreCase = true)) {
            cleaned
        } else {
            "https://$cleaned"
        }
        if (!isTrustedServerUrl(normalized)) {
            throw IllegalArgumentException("Enter a valid HTTPS server URL (for example, https://your-server.run.app).")
        }
        if (normalized == defaultBaseUrl()) {
            prefs?.edit()?.remove(KEY_CUSTOM_BASE_URL)?.apply()
        } else {
            prefs?.edit()?.putString(KEY_CUSTOM_BASE_URL, normalized)?.apply()
        }
        cachedBaseUrl = normalized
        return normalized
    }

    fun resetToDefault(): String {
        prefs?.edit()?.remove(KEY_CUSTOM_BASE_URL)?.apply()
        val def = defaultBaseUrl()
        cachedBaseUrl = def
        return def
    }
}
