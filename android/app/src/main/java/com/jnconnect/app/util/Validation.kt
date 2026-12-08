package com.jnconnect.app.util

import com.google.firebase.Timestamp
import java.security.MessageDigest
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.math.abs

object Validation {
    val ID_REGEX = Regex("^[a-zA-Z0-9_\\-]+$")
    val HANDLE_REGEX = Regex("^[a-z0-9_]{3,24}$")
    val PIN_REGEX = Regex("^\\d{4}$")

    const val HANDLE_MIN = 3
    const val HANDLE_MAX = 24
    const val DISPLAY_NAME_MIN = 2
    const val DISPLAY_NAME_MAX = 60
    const val BIO_MAX = 240
    const val WORK_MAX = 80
    const val SCHOOL_MAX = 80
    const val LOCATION_MAX = 60
    const val PHONE_MAX = 32
    const val CAPTION_MAX = 2000
    const val COMMENT_MAX = 500
    const val MESSAGE_MAX = 1000
    const val TX_TITLE_MAX = 120
    const val TX_NOTE_MAX = 200
    const val TX_AMOUNT_MAX = 1_000_000.0
    const val WALLET_BALANCE_MAX = 50_000_000.0

    val RELATIONSHIP_OPTIONS = listOf(
        "",
        "Single",
        "In a relationship",
        "Engaged",
        "Married",
        "Complicated",
        "Prefer not to say"
    )

    fun sanitizeHandle(raw: String): String =
        raw.lowercase(Locale.US)
            .replace(Regex("[^a-z0-9_]"), "")
            .take(HANDLE_MAX)

    fun validateHandle(handle: String): String? {
        if (!HANDLE_REGEX.matches(handle)) {
            return "Username must be $HANDLE_MIN–$HANDLE_MAX lowercase letters, numbers, or underscores."
        }
        return null
    }

    fun validateDisplayName(name: String): String? {
        val trimmed = name.trim()
        if (trimmed.length !in DISPLAY_NAME_MIN..DISPLAY_NAME_MAX) {
            return "Full name must be $DISPLAY_NAME_MIN–$DISPLAY_NAME_MAX characters."
        }
        return null
    }

    fun validateAmount(amount: Double, maxBalance: Double? = null): String? {
        if (!amount.isFinite() || amount <= 0.0) {
            return "Enter an amount greater than ₦0.00."
        }
        if (amount > TX_AMOUNT_MAX) {
            return "Single transaction limit is ${formatCurrency(TX_AMOUNT_MAX)}."
        }
        if (maxBalance != null && amount > maxBalance) {
            return "Insufficient wallet balance for this transaction."
        }
        return null
    }

    data class CountryDialCode(
        val code: String,
        val name: String,
        val dialCode: String,
        val flag: String
    )

    val SUPPORTED_COUNTRIES = listOf(
        CountryDialCode("NG", "Nigeria", "+234", "🇳🇬"),
        CountryDialCode("GH", "Ghana", "+233", "🇬🇭"),
        CountryDialCode("KE", "Kenya", "+254", "🇰🇪"),
        CountryDialCode("ZA", "South Africa", "+27", "🇿🇦"),
        CountryDialCode("GB", "United Kingdom", "+44", "🇬🇧"),
        CountryDialCode("US", "United States / Canada", "+1", "🇺🇸"),
        CountryDialCode("IN", "India", "+91", "🇮🇳"),
        CountryDialCode("DE", "Germany", "+49", "🇩🇪")
    )

    private val EMAIL_REGEX = Regex("^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")

    fun validateEmail(rawEmail: String): String? {
        val clean = rawEmail.trim()
        if (clean.isEmpty()) return "Enter your email address."
        if (clean.length > 160 || !EMAIL_REGEX.matches(clean)) {
            return "Enter a valid email address (for example, name@example.com)."
        }
        return null
    }

    fun validatePassword(password: String): String? {
        if (password.length < 8) return "Password must be at least 8 characters."
        if (password.length > 128) return "Password is too long."
        if (!password.any { it.isLetter() } || !password.any { it.isDigit() }) {
            return "Password must include at least one letter and one number."
        }
        return null
    }

    fun formatToE164(dialCode: String, rawLocalPhone: String): String? {
        val dialDigits = dialCode.replace(Regex("\\D"), "")
        if (dialDigits.isEmpty()) return null
        var digits = rawLocalPhone.trim().replace(Regex("\\D"), "")
        if (digits.isEmpty()) return null

        if (rawLocalPhone.trim().startsWith("+") && digits.startsWith(dialDigits)) {
            digits = digits.removePrefix(dialDigits)
        } else if (digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 7) {
            digits = digits.removePrefix(dialDigits)
        }

        if (dialCode in setOf("+234", "+233", "+254", "+27", "+44") && digits.startsWith("0")) {
            digits = digits.drop(1)
        }

        if (dialCode == "+234") {
            if (digits.length != 10) return null
        } else {
            val totalLen = dialDigits.length + digits.length
            if (digits.length < 6 || totalLen !in 8..15) return null
        }

        return "+$dialDigits$digits"
    }

    fun normalizeNigerianPhone(raw: String): String? {
        val digits = raw.replace(Regex("\\D"), "")
        return when {
            digits.length == 11 && Regex("^0[789][01]\\d{8}$").matches(digits) -> digits
            digits.length == 13 && Regex("^234[789][01]\\d{8}$").matches(digits) -> "0${digits.substring(3)}"
            digits.length == 10 && Regex("^[789][01]\\d{8}$").matches(digits) -> "0$digits"
            else -> null
        }
    }

    /**
     * Exact bitwise match of JS FNV-1a Math.imul derivation in src/lib/validation.ts
     */
    fun deriveAccountNumber(uid: String): String {
        var hash: Int = 2166136261L.toInt()
        for (ch in uid) {
            hash = (hash xor ch.code) * 16777619
        }
        val suffix = (abs(hash.toLong()) % 100_000_000L).toString().padStart(8, '0')
        return "81$suffix"
    }

    fun hashPhoneLookupKey(rawPhone: String): String? {
        val normalized = normalizeNigerianPhone(rawPhone)
        val digits = normalized ?: rawPhone.replace(Regex("\\D"), "")
        if (digits.length < 7) return null
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(digits.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }.take(32)
        return "p_$hex"
    }

    fun sanitizeTxId(raw: String): String =
        raw.replace(Regex("[^a-zA-Z0-9_-]"), "_").take(110)

    fun newIdempotencyKey(prefix: String = "tx"): String =
        "${prefix}_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(10)}"

    fun formatCurrency(amount: Double): String {
        val nf = NumberFormat.getNumberInstance(Locale("en", "NG")).apply {
            minimumFractionDigits = 2
            maximumFractionDigits = 2
        }
        return "₦${nf.format(amount)}"
    }

    fun formatRelativeTime(timestamp: Timestamp?): String {
        val date = timestamp?.toDate() ?: return "Just now"
        val diffSec = ((System.currentTimeMillis() - date.time) / 1000L).coerceAtLeast(0L)
        if (diffSec < 60) return "Just now"
        val diffMin = diffSec / 60
        if (diffMin < 60) return "${diffMin}m"
        val diffHr = diffMin / 60
        if (diffHr < 24) return "${diffHr}h"
        val diffDay = diffHr / 24
        if (diffDay < 7) return "${diffDay}d"
        return SimpleDateFormat("MMM d", Locale.US).format(date)
    }

    fun formatFullDate(timestamp: Timestamp?): String {
        val date = timestamp?.toDate() ?: Date()
        return SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.US).format(date)
    }

    fun resolveMediaUrl(rawUrl: String, apiBaseUrl: String): String {
        val trimmed = rawUrl.trim()
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("data:")) {
            return trimmed
        }
        if (trimmed.startsWith("/")) {
            return "${apiBaseUrl.trimEnd('/')}$trimmed"
        }
        return trimmed
    }
}
