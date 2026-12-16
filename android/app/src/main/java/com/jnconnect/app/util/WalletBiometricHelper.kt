package com.jnconnect.app.util

import android.content.Context
import android.content.ContextWrapper
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class BiometricAvailability(
    val available: Boolean,
    val reason: String
)

data class EnrolledAndroidKey(
    val credentialId: String,
    val publicKeySpkiBase64: String
)

object WalletBiometricHelper {

    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val ALIAS_PREFIX = "jn_wallet_bio_"

    fun keyAliasForUid(uid: String): String {
        val clean = uid.replace(Regex("[^a-zA-Z0-9_-]"), "").take(24).ifBlank { "default" }
        return "$ALIAS_PREFIX$clean"
    }

    tailrec fun Context.findFragmentActivity(): FragmentActivity? = when (this) {
        is FragmentActivity -> this
        is ContextWrapper -> baseContext.findFragmentActivity()
        else -> null
    }

    fun getAvailability(context: Context): BiometricAvailability {
        val manager = BiometricManager.from(context)
        return when (manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)) {
            BiometricManager.BIOMETRIC_SUCCESS ->
                BiometricAvailability(true, "Hardware Fingerprint / Face Unlock ready")
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ->
                BiometricAvailability(false, "Enroll a Fingerprint or Face Unlock in Android Settings first.")
            BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE ->
                BiometricAvailability(false, "This device does not have a strong biometric sensor.")
            BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE ->
                BiometricAvailability(false, "Biometric sensor is currently unavailable.")
            BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED ->
                BiometricAvailability(false, "Device security update required before using biometrics.")
            else ->
                BiometricAvailability(false, "Biometric authentication is not available on this device.")
        }
    }

    private fun generateHardwareKeyPair(alias: String): ByteArray {
        val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        if (ks.containsAlias(alias)) {
            runCatching { ks.deleteEntry(alias) }
        }
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, KEYSTORE_PROVIDER)
        val builder = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
        } else {
            @Suppress("DEPRECATION")
            builder.setUserAuthenticationValidityDurationSeconds(-1)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setInvalidatedByBiometricEnrollment(true)
        }

        kpg.initialize(builder.build())
        val pair = kpg.generateKeyPair()
        return pair.public.encoded
    }

    private fun initSignatureForAlias(alias: String): Signature {
        val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val entry = ks.getEntry(alias, null) as? KeyStore.PrivateKeyEntry
            ?: throw IllegalStateException("Biometric wallet key not found on this device. Re-enable Fingerprint / Face Unlock in Settings.")
        val privateKey: PrivateKey = entry.privateKey
        return try {
            Signature.getInstance("SHA256withECDSA").apply {
                initSign(privateKey)
            }
        } catch (_: KeyPermanentlyInvalidatedException) {
            runCatching { ks.deleteEntry(alias) }
            throw IllegalStateException("Device biometrics changed. Remove and re-enable Fingerprint / Face Unlock in Settings.")
        }
    }

    suspend fun enrollWithBiometricPrompt(
        activity: FragmentActivity,
        uid: String
    ): EnrolledAndroidKey {
        val availability = getAvailability(activity)
        if (!availability.available) {
            throw IllegalStateException(availability.reason)
        }
        val alias = keyAliasForUid(uid)
        val spkiBytes = withContext(Dispatchers.Default) {
            generateHardwareKeyPair(alias)
        }
        val signature = withContext(Dispatchers.Default) {
            initSignatureForAlias(alias)
        }
        authenticateAndSign(
            activity = activity,
            signature = signature,
            payload = "jn_enroll_${System.currentTimeMillis()}".toByteArray(Charsets.UTF_8),
            title = "Enable Wallet Biometrics",
            subtitle = "Verify Fingerprint or Face Unlock to protect your Naira Wallet"
        )
        return EnrolledAndroidKey(
            credentialId = alias,
            publicKeySpkiBase64 = Base64.encodeToString(spkiBytes, Base64.NO_WRAP)
        )
    }

    suspend fun signChallengeWithBiometricPrompt(
        activity: FragmentActivity,
        uid: String,
        credentialId: String,
        challenge: String,
        title: String,
        subtitle: String
    ): String {
        val availability = getAvailability(activity)
        if (!availability.available) {
            throw IllegalStateException(availability.reason)
        }
        val alias = credentialId.takeIf { it.isNotBlank() } ?: keyAliasForUid(uid)
        val signature = withContext(Dispatchers.Default) {
            initSignatureForAlias(alias)
        }
        val sigBytes = authenticateAndSign(
            activity = activity,
            signature = signature,
            payload = challenge.toByteArray(Charsets.UTF_8),
            title = title,
            subtitle = subtitle
        )
        return Base64.encodeToString(sigBytes, Base64.NO_WRAP)
    }

    private suspend fun authenticateAndSign(
        activity: FragmentActivity,
        signature: Signature,
        payload: ByteArray,
        title: String,
        subtitle: String
    ): ByteArray = withContext(Dispatchers.Main) {
        suspendCancellableCoroutine { cont ->
            val executor = ContextCompat.getMainExecutor(activity)
            val prompt = BiometricPrompt(
                activity,
                executor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        if (!cont.isActive) return
                        try {
                            val unlockedSig = result.cryptoObject?.signature ?: signature
                            unlockedSig.update(payload)
                            val signed = unlockedSig.sign()
                            cont.resume(signed)
                        } catch (err: Throwable) {
                            cont.resumeWithException(
                                IllegalStateException(err.message ?: "Biometric signature failed.")
                            )
                        }
                    }

                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        if (!cont.isActive) return
                        val msg = if (errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                            errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                            errorCode == BiometricPrompt.ERROR_CANCELED
                        ) {
                            "Biometric verification cancelled."
                        } else {
                            errString.toString().ifBlank { "Biometric authentication failed." }
                        }
                        cont.resumeWithException(IllegalStateException(msg))
                    }

                    override fun onAuthenticationFailed() {
                        // BiometricPrompt stays open for retry; do not complete continuation here.
                    }
                }
            )

            val promptInfo = BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setNegativeButtonText("Use Wallet PIN")
                .build()

            cont.invokeOnCancellation {
                runCatching { prompt.cancelAuthentication() }
            }

            prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(signature))
        }
    }
}
