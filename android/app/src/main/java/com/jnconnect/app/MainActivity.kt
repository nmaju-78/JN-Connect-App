package com.jnconnect.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.fragment.app.FragmentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.jnconnect.app.model.AppTab
import com.jnconnect.app.ui.theme.JnConnectTheme
import com.jnconnect.app.util.NotificationHelper
import kotlinx.coroutines.launch

class MainActivity : FragmentActivity() {

    private val viewModel: JnViewModel by viewModels()
    private var signingIn by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLinkIntent(intent)

        setContent {
            JnConnectTheme {
                JnConnectRoot(
                    viewModel = viewModel,
                    signingIn = signingIn,
                    onGoogleSignInClick = { startGoogleSignIn() },
                    onSendPhoneOtp = { e164Phone, isResend ->
                        viewModel.startPhoneVerification(this@MainActivity, e164Phone, isResend)
                    }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLinkIntent(intent)
    }

    override fun onStop() {
        super.onStop()
        NotificationHelper.enqueueImmediateCheck(applicationContext)
    }

    private fun handleDeepLinkIntent(intent: Intent?) {
        val openTab = intent?.getStringExtra(NotificationHelper.EXTRA_OPEN_TAB)?.trim()
        if (!openTab.isNullOrBlank()) {
            val mappedTab = when (openTab) {
                "messages" -> AppTab.MESSAGES
                "wallet" -> AppTab.WALLET
                "live" -> AppTab.LIVE
                "reels" -> AppTab.REELS
                "pages" -> AppTab.PAGES
                "profile" -> AppTab.PROFILE
                "settings" -> AppTab.SETTINGS
                else -> AppTab.FEED
            }
            viewModel.selectTab(mappedTab)
            intent.removeExtra(NotificationHelper.EXTRA_OPEN_TAB)
            return
        }
        if (intent?.action != Intent.ACTION_VIEW) return
        val data = intent.data ?: return
        if (data.scheme == "jnconnect" && data.host == "paystack-callback") {
            val rawRef = (data.getQueryParameter("reference") ?: data.getQueryParameter("trxref"))?.trim()
            val safeRef = rawRef?.takeIf { Regex("^[a-zA-Z0-9_-]{6,100}$").matches(it) }
            viewModel.handlePaystackDeepLink(safeRef)
        }
    }

    private fun startGoogleSignIn() {
        lifecycleScope.launch {
            signingIn = true
            viewModel.setAuthError(null)
            try {
                val credentialManager = CredentialManager.create(this@MainActivity)
                val googleIdOption = GetGoogleIdOption.Builder()
                    .setFilterByAuthorizedAccounts(false)
                    .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
                    .setAutoSelectEnabled(false)
                    .build()

                val request = GetCredentialRequest.Builder()
                    .addCredentialOption(googleIdOption)
                    .build()

                val result = credentialManager.getCredential(this@MainActivity, request)
                val credential = result.credential
                if (credential is CustomCredential &&
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val googleToken = GoogleIdTokenCredential.createFrom(credential.data)
                    viewModel.signInWithGoogleToken(googleToken.idToken)
                } else {
                    viewModel.setAuthError("Unexpected credential type returned by Google Sign-In.")
                }
            } catch (err: Exception) {
                viewModel.setAuthError(
                    err.localizedMessage
                        ?: "Google Sign-In failed. Ensure google-services.json and SHA-1 fingerprint are registered in Firebase Console."
                )
            } finally {
                signingIn = false
            }
        }
    }
}
