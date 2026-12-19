package com.jnconnect.app.ui.screens

import android.Manifest
import android.app.Activity
import android.os.Build
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Pin
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Security
import androidx.fragment.app.FragmentActivity
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.firebase.auth.FirebaseUser
import com.jnconnect.app.BuildConfig
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.data.ServerConfig
import com.jnconnect.app.model.BlockedUser
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.UserAccount
import com.jnconnect.app.model.UserSettings
import com.jnconnect.app.util.NotificationHelper
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose50
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.util.Validation
import com.jnconnect.app.util.WalletBiometricHelper
import com.jnconnect.app.util.WalletBiometricHelper.findFragmentActivity
import kotlinx.coroutines.launch

enum class SettingsSection(val title: String) {
    MENU("Settings"),
    ACCOUNT("Account Information"),
    PASSWORD("Change Password"),
    PRIVACY("Privacy Settings"),
    NOTIFICATIONS("Notification Settings"),
    SECURITY("Security Settings"),
    WALLET_PIN("Wallet PIN Settings"),
    BLOCKED("Blocked Users"),
    HELP("Help & Support"),
    ABOUT("About JN CONNECT")
}

@Composable
fun SettingsScreen(
    firebaseUser: FirebaseUser,
    profile: PublicProfile,
    account: UserAccount?,
    settings: UserSettings,
    blockedUsers: List<BlockedUser>,
    repository: JnRepository,
    initialSection: SettingsSection = SettingsSection.MENU,
    onBackToProfile: () -> Unit,
    onOpenEditProfile: () -> Unit,
    onSignOut: () -> Unit,
    onEnrollBiometric: suspend (FragmentActivity, String?) -> String,
    onVerifyBiometric: suspend (FragmentActivity, String, String) -> String,
    onRemoveBiometric: suspend () -> Unit
) {
    val context = LocalContext.current
    val fragmentActivity = remember(context) { context.findFragmentActivity() }
    val bioAvailability = remember(context) { WalletBiometricHelper.getAvailability(context) }
    val scope = rememberCoroutineScope()
    DisposableEffect(context) {
        val window = (context as? Activity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }
    var section by remember(initialSection) { mutableStateOf(initialSection) }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    var phoneInput by remember(account) { mutableStateOf(account?.phone ?: "") }
    var emailVerifiedState by remember(firebaseUser.uid, firebaseUser.isEmailVerified) {
        mutableStateOf(firebaseUser.isEmailVerified)
    }
    var serverUrlInput by remember { mutableStateOf(ServerConfig.getApiBaseUrl()) }
    var downloadingZip by remember { mutableStateOf(false) }
    var currentPw by remember { mutableStateOf("") }
    var newPw by remember { mutableStateOf("") }
    var confirmPw by remember { mutableStateOf("") }
    var pinForPwCheck by remember { mutableStateOf("") }
    var curPin by remember { mutableStateOf("") }
    var newPin by remember { mutableStateOf("") }
    var confPin by remember { mutableStateOf("") }
    var loginPwForPin by remember { mutableStateOf("") }
    var forgotPinMode by remember { mutableStateOf(false) }
    var supportCat by remember { mutableStateOf("Wallet & Payments") }
    var supportSub by remember { mutableStateOf("") }
    var supportMsg by remember { mutableStateOf("") }
    var bioVerifyPin by remember { mutableStateOf("") }

    val acctNum = profile.accountNumber.ifBlank { Validation.deriveAccountNumber(profile.uid) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .imePadding()
    ) {
        Surface(color = Color.White, shadowElevation = 1.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = {
                    statusMsg = null; errorMsg = null
                    currentPw = ""; newPw = ""; confirmPw = ""; pinForPwCheck = ""
                    curPin = ""; newPin = ""; confPin = ""; loginPwForPin = ""
                    if (section == SettingsSection.MENU) onBackToProfile() else section = SettingsSection.MENU
                }) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                }
                Text(section.title, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Slate900)
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (!statusMsg.isNullOrBlank()) {
                item {
                    Surface(shape = RoundedCornerShape(14.dp), color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                        Text(statusMsg!!, color = Emerald700, fontSize = 12.sp, modifier = Modifier.padding(12.dp))
                    }
                }
            }
            if (!errorMsg.isNullOrBlank()) {
                item {
                    Surface(shape = RoundedCornerShape(14.dp), color = Rose50, modifier = Modifier.fillMaxWidth()) {
                        Text(errorMsg!!, color = Rose600, fontSize = 12.sp, modifier = Modifier.padding(12.dp))
                    }
                }
            }

            when (section) {
                SettingsSection.MENU -> {
                    item {
                        JnCard {
                            SettingsNavRow(Icons.Default.Person, "Edit Profile", "Name, username, bio, work, school, photos", onOpenEditProfile)
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(Icons.Default.Info, "Account Information", "@${profile.handle} · Acct $acctNum") { section = SettingsSection.ACCOUNT }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(Icons.Default.Key, "Change Password", "Update or link email password") { section = SettingsSection.PASSWORD }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(Icons.Default.Lock, "Privacy Settings", "Profile visibility, DMs & phone lookup") { section = SettingsSection.PRIVACY }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(Icons.Default.Notifications, "Notification Settings", "Likes, comments, chat & payment alerts") { section = SettingsSection.NOTIFICATIONS }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(
                                Icons.Default.Security,
                                "Security Settings",
                                "Fingerprint, Face ID, login alerts & confirmation"
                            ) { section = SettingsSection.SECURITY }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(
                                Icons.Default.Pin,
                                "Wallet PIN Settings",
                                "${if (settings.pinSet) "4-digit PIN active" else "Required for payments"} · Different from password"
                            ) { section = SettingsSection.WALLET_PIN }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(Icons.Default.Block, "Blocked Users", "${blockedUsers.size} blocked account(s)") { section = SettingsSection.BLOCKED }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(Icons.AutoMirrored.Filled.HelpOutline, "Help and Support", "FAQs & support requests") { section = SettingsSection.HELP }
                            HorizontalDivider(color = Slate200)
                            SettingsNavRow(Icons.Default.Info, "About JN CONNECT", "Platform & payment security overview") { section = SettingsSection.ABOUT }
                            HorizontalDivider(color = Slate200)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onSignOut() }
                                    .padding(vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.AutoMirrored.Filled.ExitToApp, contentDescription = null, tint = Rose600)
                                Spacer(modifier = Modifier.width(12.dp))
                                Text("Logout", fontWeight = FontWeight.SemiBold, color = Rose600, fontSize = 14.sp)
                            }
                        }
                    }
                }

                SettingsSection.ACCOUNT -> {
                    item {
                        JnCard {
                            val displayEmail = (account?.email?.takeIf { it.isNotBlank() } ?: firebaseUser.email.orEmpty())
                            val verifiedPhone = firebaseUser.phoneNumber.orEmpty()
                            InfoLine("Email", displayEmail.ifBlank { "Not added (Phone Auth account)" })
                            if (displayEmail.isNotBlank()) {
                                InfoLine(
                                    "Email Status",
                                    if (emailVerifiedState) "Verified" else "Pending verification"
                                )
                            }
                            if (verifiedPhone.isNotBlank()) {
                                InfoLine("Verified Phone", "$verifiedPhone (SMS OTP)")
                            }
                            InfoLine("Username", "@${profile.handle}")
                            InfoLine("Wallet Account No.", acctNum)
                            if (displayEmail.isNotBlank() && !emailVerifiedState) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            busy = true; errorMsg = null; statusMsg = null
                                            runCatching { repository.sendEmailVerificationLink() }
                                                .onSuccess { statusMsg = "Verification email sent to $displayEmail." }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    enabled = !busy,
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Send Email Verification Link", fontSize = 12.sp)
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            busy = true; errorMsg = null; statusMsg = null
                                            runCatching { repository.reloadCurrentUser() }
                                                .onSuccess { verifiedNow ->
                                                    emailVerifiedState = verifiedNow
                                                    statusMsg = if (verifiedNow) {
                                                        "Email verified successfully!"
                                                    } else {
                                                        "Still pending verification. Open the link in your email inbox, then tap Refresh again."
                                                    }
                                                }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    enabled = !busy,
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Refresh Verification Status", fontSize = 12.sp)
                                }
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            OutlinedTextField(
                                value = phoneInput,
                                onValueChange = { phoneInput = it.take(32) },
                                label = { Text("Phone Number (Private)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Saving..." else "Save Phone Number",
                                enabled = !busy,
                                onClick = {
                                    scope.launch {
                                        busy = true; errorMsg = null; statusMsg = null
                                        runCatching { repository.updateAccountPhone(profile, settings, phoneInput) }
                                            .onSuccess { statusMsg = "Phone number saved." }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                        }
                    }
                }

                SettingsSection.PASSWORD -> {
                    item {
                        JnCard {
                            val hasPw = firebaseUser.providerData.any { it.providerId == "password" }
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = Emerald50,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = "Login Password must be at least 8 characters and strictly different from your 4-digit Wallet Transfer PIN.",
                                    color = Emerald700,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            if (hasPw) {
                                OutlinedTextField(
                                    value = currentPw, onValueChange = { currentPw = it },
                                    label = { Text("Current Login Password") }, visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                            }
                            OutlinedTextField(
                                value = newPw, onValueChange = { newPw = it },
                                label = { Text("New Login Password (min 8 chars)") }, visualTransformation = PasswordVisualTransformation(),
                                singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = confirmPw, onValueChange = { confirmPw = it },
                                label = { Text("Confirm Login Password") }, visualTransformation = PasswordVisualTransformation(),
                                singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
                            )
                            if (settings.pinSet) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedTextField(
                                    value = pinForPwCheck,
                                    onValueChange = { pinForPwCheck = it.filter(Char::isDigit).take(4) },
                                    label = { Text("Current 4-Digit Wallet PIN (verifies Password ≠ PIN)") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp)
                                )
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Updating..." else if (hasPw) "Update Login Password" else "Create Login Password",
                                enabled = !busy,
                                onClick = {
                                    if (newPw != confirmPw) {
                                        errorMsg = "Passwords do not match."
                                        return@JnPrimaryButton
                                    }
                                    if (settings.pinSet && !Validation.PIN_REGEX.matches(pinForPwCheck)) {
                                        errorMsg = "Enter your 4-digit Wallet Transfer PIN to confirm your Login Password is different."
                                        return@JnPrimaryButton
                                    }
                                    scope.launch {
                                        busy = true; errorMsg = null; statusMsg = null
                                        runCatching {
                                            repository.changeOrCreatePassword(
                                                currentPassword = currentPw,
                                                newPassword = newPw,
                                                currentPinCheck = pinForPwCheck.ifBlank { null },
                                                pinSet = settings.pinSet,
                                                existingPinHash = settings.pinHash
                                            )
                                        }
                                            .onSuccess {
                                                statusMsg = it
                                                currentPw = ""; newPw = ""; confirmPw = ""; pinForPwCheck = ""
                                            }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                        }
                    }
                }

                SettingsSection.PRIVACY -> {
                    item {
                        JnCard {
                            Text("Direct Messages From", fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(
                                    selected = settings.allowDmsFrom == "everyone",
                                    onClick = { scope.launch { repository.saveSettings(profile.uid, mapOf("allowDmsFrom" to "everyone")); statusMsg = "Saved." } },
                                    label = { Text("Everyone") }
                                )
                                FilterChip(
                                    selected = settings.allowDmsFrom == "followers",
                                    onClick = { scope.launch { repository.saveSettings(profile.uid, mapOf("allowDmsFrom" to "followers")); statusMsg = "Saved." } },
                                    label = { Text("Followers Only") }
                                )
                            }
                            ToggleSettingRow("Phone Lookup for Payments", settings.privacyPhoneLookup) { v ->
                                scope.launch { repository.saveSettings(profile.uid, mapOf("privacyPhoneLookup" to v)); statusMsg = "Saved." }
                            }
                            ToggleSettingRow("Show in Friend Discovery", settings.profileDiscoverable) { v ->
                                scope.launch { repository.saveSettings(profile.uid, mapOf("profileDiscoverable" to v)); statusMsg = "Saved." }
                            }
                        }
                    }
                }

                SettingsSection.NOTIFICATIONS -> {
                    item {
                        var bgEnabled by remember {
                            mutableStateOf(
                                NotificationHelper.isBackgroundEnabled(context) &&
                                    NotificationHelper.hasNotificationPermission(context)
                            )
                        }
                        var pushBusy by remember { mutableStateOf(false) }

                        val notifPermLauncher = rememberLauncherForActivityResult(
                            contract = ActivityResultContracts.RequestPermission()
                        ) { granted ->
                            if (granted) {
                                scope.launch {
                                    pushBusy = true
                                    errorMsg = null
                                    statusMsg = null
                                    runCatching { repository.registerAndroidPush(context, settings) }
                                        .onSuccess {
                                            bgEnabled = true
                                            statusMsg = "Background notifications enabled! You will get alerts even when the app is closed."
                                        }
                                        .onFailure { err ->
                                            errorMsg = err.message ?: "Could not enable background notifications."
                                        }
                                    pushBusy = false
                                }
                            } else {
                                bgEnabled = false
                                errorMsg = "Notification permission denied. Enable it in Android App Settings to receive background alerts."
                            }
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            JnCard {
                                Text(
                                    "Background Alerts (When App Is Closed)",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    color = Slate900
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    "Receive alerts for messages, calls, wallet transfers, likes, and comments even when you are not using JN CONNECT.",
                                    fontSize = 12.sp,
                                    color = Slate500
                                )
                                Spacer(modifier = Modifier.height(10.dp))
                                ToggleSettingRow("Enable Background Alerts", bgEnabled) { checked ->
                                    if (checked) {
                                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                                            !NotificationHelper.hasNotificationPermission(context)
                                        ) {
                                            notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                        } else {
                                            scope.launch {
                                                pushBusy = true
                                                errorMsg = null
                                                statusMsg = null
                                                runCatching { repository.registerAndroidPush(context, settings) }
                                                    .onSuccess {
                                                        bgEnabled = true
                                                        statusMsg = "Background notifications enabled!"
                                                    }
                                                    .onFailure { err ->
                                                        errorMsg = err.message ?: "Could not enable background notifications."
                                                    }
                                                pushBusy = false
                                            }
                                        }
                                    } else {
                                        scope.launch {
                                            pushBusy = true
                                            repository.unregisterAndroidPush(context)
                                            bgEnabled = false
                                            statusMsg = "Background notifications turned off on this device."
                                            pushBusy = false
                                        }
                                    }
                                }
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            pushBusy = true
                                            errorMsg = null
                                            statusMsg = null
                                            runCatching {
                                                if (!bgEnabled) {
                                                    repository.registerAndroidPush(context, settings)
                                                    bgEnabled = true
                                                }
                                                repository.sendTestPush()
                                                NotificationHelper.enqueueImmediateCheck(context)
                                            }.onSuccess {
                                                statusMsg = "Test alert queued! Check your notification tray in a moment."
                                            }.onFailure { err ->
                                                errorMsg = err.message ?: "Could not send test alert."
                                            }
                                            pushBusy = false
                                        }
                                    },
                                    enabled = !pushBusy,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(if (pushBusy) "Working..." else "Send Test Notification")
                                }
                            }

                            JnCard {
                                ToggleSettingRow("Post Likes", settings.notifyLikes) { v ->
                                    scope.launch {
                                        repository.saveSettings(profile.uid, mapOf("notifyLikes" to v))
                                        repository.syncPushPreferences(v, settings.notifyComments, settings.notifyMessages, settings.notifyPayments)
                                        statusMsg = "Saved."
                                    }
                                }
                                ToggleSettingRow("Comments & Replies", settings.notifyComments) { v ->
                                    scope.launch {
                                        repository.saveSettings(profile.uid, mapOf("notifyComments" to v))
                                        repository.syncPushPreferences(settings.notifyLikes, v, settings.notifyMessages, settings.notifyPayments)
                                        statusMsg = "Saved."
                                    }
                                }
                                ToggleSettingRow("Private Messages", settings.notifyMessages) { v ->
                                    scope.launch {
                                        repository.saveSettings(profile.uid, mapOf("notifyMessages" to v))
                                        repository.syncPushPreferences(settings.notifyLikes, settings.notifyComments, v, settings.notifyPayments)
                                        statusMsg = "Saved."
                                    }
                                }
                                ToggleSettingRow("Wallet & Bill Receipts", settings.notifyPayments) { v ->
                                    scope.launch {
                                        repository.saveSettings(profile.uid, mapOf("notifyPayments" to v))
                                        repository.syncPushPreferences(settings.notifyLikes, settings.notifyComments, settings.notifyMessages, v)
                                        statusMsg = "Saved."
                                    }
                                }
                            }
                        }
                    }
                }

                SettingsSection.SECURITY -> {
                    item {
                        JnCard {
                            InfoLine("Email Verified", if (emailVerifiedState) "Verified" else "Pending")
                            InfoLine("Wallet PIN", if (settings.pinSet) "Enabled (scrypt)" else "Not Set")
                            InfoLine(
                                "Fingerprint / Face ID",
                                when {
                                    settings.biometricCredentialId.isBlank() -> "Not Set"
                                    settings.biometricType == "android_ecdsa" -> settings.biometricLabel.ifBlank { "Android Biometric Ready" }
                                    else -> "${settings.biometricLabel.ifBlank { "Web Passkey" }} (Web only)"
                                }
                            )
                            ToggleSettingRow("Two-Step Payment Review", settings.twoFactorPrompt) { v ->
                                scope.launch { repository.saveSettings(profile.uid, mapOf("twoFactorPrompt" to v)); statusMsg = "Saved." }
                            }
                            ToggleSettingRow("Sign-In Alerts", settings.loginAlerts) { v ->
                                scope.launch { repository.saveSettings(profile.uid, mapOf("loginAlerts" to v)); statusMsg = "Saved." }
                            }
                            ToggleSettingRow("Biometric Wallet Unlock", settings.biometricLock) { v ->
                                scope.launch { repository.saveSettings(profile.uid, mapOf("biometricLock" to v)); statusMsg = "Saved." }
                            }
                        }
                    }

                    item {
                        JnCard {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(20.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Fingerprint & Face ID Wallet Lock", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = "Use your device Fingerprint or Face Unlock (hardware Android Keystore ECDSA) to unlock your Naira Wallet and authorize payments instead of typing your PIN.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (bioAvailability.available) Emerald50 else Rose50,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = bioAvailability.reason,
                                    fontSize = 11.sp,
                                    color = if (bioAvailability.available) Emerald700 else Rose600,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                            if (settings.pinSet && settings.biometricType != "android_ecdsa") {
                                Spacer(modifier = Modifier.height(10.dp))
                                OutlinedTextField(
                                    value = bioVerifyPin,
                                    onValueChange = { bioVerifyPin = it.filter(Char::isDigit).take(4) },
                                    label = { Text("4-Digit Wallet PIN (required if not recently signed in)") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp)
                                )
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = when {
                                    busy -> "Verifying Biometric..."
                                    settings.biometricType == "android_ecdsa" && settings.biometricCredentialId.isNotBlank() ->
                                        "Re-enroll Fingerprint / Face Unlock"
                                    else -> "Enable Fingerprint / Face Unlock"
                                },
                                enabled = !busy && bioAvailability.available && fragmentActivity != null,
                                onClick = {
                                    val act = fragmentActivity ?: return@JnPrimaryButton
                                    scope.launch {
                                        busy = true; errorMsg = null; statusMsg = null
                                        runCatching {
                                            onEnrollBiometric(act, bioVerifyPin.ifBlank { null })
                                        }.onSuccess { msg ->
                                            bioVerifyPin = ""
                                            statusMsg = msg
                                        }.onFailure { err ->
                                            errorMsg = err.message ?: "Unable to enable biometric wallet lock."
                                        }
                                        busy = false
                                    }
                                }
                            )
                            if (settings.biometricType == "android_ecdsa" && settings.biometricCredentialId.isNotBlank() && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = {
                                        scope.launch {
                                            busy = true; errorMsg = null; statusMsg = null
                                            runCatching {
                                                onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Test Wallet Biometrics",
                                                    "Verify Fingerprint or Face Unlock"
                                                )
                                            }.onSuccess {
                                                statusMsg = "Biometric cryptographic signature verified cleanly!"
                                            }.onFailure { err ->
                                                errorMsg = err.message ?: "Biometric test failed."
                                            }
                                            busy = false
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Test Fingerprint / Face Unlock", fontSize = 12.sp)
                                }
                            }
                            if (settings.biometricCredentialId.isNotBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                TextButton(
                                    enabled = !busy,
                                    onClick = {
                                        scope.launch {
                                            busy = true; errorMsg = null; statusMsg = null
                                            runCatching { onRemoveBiometric() }
                                                .onSuccess { statusMsg = "Fingerprint / Face Unlock removed from wallet." }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Remove Biometric Wallet Lock", color = Rose600, fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }

                SettingsSection.WALLET_PIN -> {
                    item {
                        JnCard {
                            val hasPw = firebaseUser.providerData.any { it.providerId == "password" }
                            val userEmail = firebaseUser.email?.trim().orEmpty()
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = Emerald50,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = if (forgotPinMode && settings.pinSet) {
                                        if (hasPw) {
                                            "Forgot your Wallet PIN? Enter your current Login Password below to set a new 4-digit PIN without the old PIN."
                                        } else {
                                            "Forgot your Wallet PIN? Reset it using your fresh Firebase login session (sign out and back in if prompted)."
                                        }
                                    } else {
                                        "Your 4-digit Wallet Transfer PIN must be different from your Login Password. PINs are hashed with salted scrypt and never stored in plain text."
                                    },
                                    color = Emerald700,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            if (settings.pinSet && !forgotPinMode) {
                                OutlinedTextField(
                                    value = curPin, onValueChange = { curPin = it.filter(Char::isDigit).take(4) },
                                    label = { Text("Current 4-Digit Wallet PIN") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                            }
                            if (hasPw) {
                                OutlinedTextField(
                                    value = loginPwForPin,
                                    onValueChange = { loginPwForPin = it },
                                    label = { Text("Current Login Password (verifies PIN ≠ Password)") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                            }
                            OutlinedTextField(
                                value = newPin, onValueChange = { newPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("New 4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = confPin, onValueChange = { confPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("Confirm 4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = when {
                                    busy -> "Saving PIN..."
                                    forgotPinMode && settings.pinSet -> "Reset Wallet PIN"
                                    settings.pinSet -> "Update Wallet PIN"
                                    else -> "Create Wallet PIN"
                                },
                                enabled = !busy,
                                onClick = {
                                    if (!Validation.PIN_REGEX.matches(newPin) || newPin != confPin) {
                                        errorMsg = "PINs must match and contain exactly 4 digits."
                                        return@JnPrimaryButton
                                    }
                                    if (hasPw && loginPwForPin.isBlank()) {
                                        errorMsg = "Enter your current Login Password to verify your Wallet PIN is different."
                                        return@JnPrimaryButton
                                    }
                                    Validation.validatePinDistinctFromPassword(newPin, loginPwForPin.ifBlank { null })?.let {
                                        errorMsg = it
                                        return@JnPrimaryButton
                                    }
                                    scope.launch {
                                        busy = true; errorMsg = null; statusMsg = null
                                        runCatching {
                                            if (forgotPinMode && settings.pinSet) {
                                                repository.recoverWalletPin(
                                                    newPinRaw = newPin,
                                                    reauthPassword = loginPwForPin.ifBlank { null }
                                                )
                                            } else {
                                                repository.setOrChangeWalletPin(
                                                    settings = settings,
                                                    newPin = newPin,
                                                    currentPin = if (settings.pinSet) curPin else null,
                                                    loginPassword = loginPwForPin.ifBlank { null }
                                                )
                                            }
                                        }.onSuccess {
                                            statusMsg = if (forgotPinMode && settings.pinSet) {
                                                "Wallet Transfer PIN reset successfully."
                                            } else {
                                                "Wallet Transfer PIN saved securely (separate from your Login Password)."
                                            }
                                            curPin = ""; newPin = ""; confPin = ""; loginPwForPin = ""
                                            forgotPinMode = false
                                        }.onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (settings.pinSet) {
                                Spacer(modifier = Modifier.height(6.dp))
                                TextButton(
                                    enabled = !busy,
                                    onClick = {
                                        forgotPinMode = !forgotPinMode
                                        errorMsg = null
                                        statusMsg = null
                                        curPin = ""
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        text = if (forgotPinMode) "I remember my current PIN" else "Forgot Current PIN? Reset Without Old PIN",
                                        fontSize = 12.sp,
                                        color = Emerald700,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                }
                            }
                            if (userEmail.isNotBlank()) {
                                TextButton(
                                    enabled = !busy,
                                    onClick = {
                                        scope.launch {
                                            busy = true; errorMsg = null; statusMsg = null
                                            runCatching { repository.sendPasswordResetEmail(userEmail) }
                                                .onSuccess { statusMsg = "Login password reset email sent to $userEmail." }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Send Login Password Reset Email", fontSize = 12.sp, color = Slate700)
                                }
                            }
                        }
                    }
                }

                SettingsSection.BLOCKED -> {
                    item {
                        JnCard {
                            if (blockedUsers.isEmpty()) {
                                Text("No blocked users.", fontSize = 13.sp, color = Slate500)
                            } else {
                                blockedUsers.forEach { entry ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 6.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            UserAvatar(entry.blockedAvatar, entry.blockedName, 36.dp)
                                            Spacer(modifier = Modifier.width(10.dp))
                                            Column {
                                                Text(entry.blockedName, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                                                Text("@${entry.blockedHandle}", fontSize = 11.sp, color = Slate500)
                                            }
                                        }
                                        OutlinedButton(
                                            onClick = {
                                                scope.launch {
                                                    repository.unblockUser(profile.uid, entry.blockedUid)
                                                    statusMsg = "Unblocked @${entry.blockedHandle}"
                                                }
                                            },
                                            shape = RoundedCornerShape(10.dp)
                                        ) { Text("Unblock", fontSize = 11.sp) }
                                    }
                                }
                            }
                        }
                    }
                }

                SettingsSection.HELP -> {
                    item {
                        JnCard {
                            Text("Support Request", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("Wallet & Payments", "Account & Security", "Feed & Video").forEach { cat ->
                                    FilterChip(selected = supportCat == cat, onClick = { supportCat = cat }, label = { Text(cat.substringBefore(" "), fontSize = 11.sp) })
                                }
                            }
                            OutlinedTextField(value = supportSub, onValueChange = { supportSub = it.take(100) }, label = { Text("Subject") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(value = supportMsg, onValueChange = { supportMsg = it.take(1000) }, label = { Text("Describe the issue...") }, minLines = 3, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp))
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Submitting..." else "Submit Support Request",
                                enabled = !busy && supportSub.length >= 3 && supportMsg.length >= 5,
                                onClick = {
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching { repository.submitSupportTicket(profile.uid, supportCat, supportSub, supportMsg) }
                                            .onSuccess { statusMsg = "Support request submitted."; supportSub = ""; supportMsg = "" }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                        }
                    }
                }

                SettingsSection.ABOUT -> {
                    item {
                        JnCard {
                            Text("JN CONNECT", fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, color = Slate900)
                            Text("Social, Reels, Multi-Window Live & Nigerian Naira Mobile Wallet", fontSize = 12.sp, color = Slate500)
                            Spacer(modifier = Modifier.height(6.dp))
                            InfoLine("App Version", "v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                "Every wallet starts at ₦0.00. Paystack deposits, VTpass bills, HD media uploads, and Live Studio run securely through your live server.",
                                fontSize = 13.sp,
                                color = Slate700
                            )
                        }
                    }

                    item {
                        JnCard {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Dns, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Live Server Connection", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                            }
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                "Used for video/music uploads, built-in music streaming, Live Studio WebSockets, and Paystack verification.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            OutlinedTextField(
                                value = serverUrlInput,
                                onValueChange = { serverUrlInput = it.trim().take(240) },
                                label = { Text("Server Base URL") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Testing Server..." else "Save & Test Connection",
                                enabled = !busy && serverUrlInput.isNotBlank(),
                                onClick = {
                                    scope.launch {
                                        busy = true; errorMsg = null; statusMsg = null
                                        runCatching { ServerConfig.setCustomBaseUrl(serverUrlInput) }
                                            .onSuccess { savedUrl ->
                                                serverUrlInput = savedUrl
                                                val (ok, msg) = repository.testServerHealth(savedUrl)
                                                if (ok) statusMsg = msg else errorMsg = msg
                                            }
                                            .onFailure { err ->
                                                errorMsg = err.message ?: "Enter a valid HTTPS server URL."
                                            }
                                        busy = false
                                    }
                                }
                            )
                            if (ServerConfig.hasCustomBaseUrl() || serverUrlInput != ServerConfig.defaultBaseUrl()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = {
                                        val def = ServerConfig.resetToDefault()
                                        serverUrlInput = def
                                        statusMsg = "Reset server URL to default: $def"
                                        errorMsg = null
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Reset Default Server URL", fontSize = 12.sp)
                                }
                            }
                        }
                    }

                    val isOwner = firebaseUser.email?.trim()?.equals(Validation.OWNER_LIVE_EMAIL, ignoreCase = true) == true
                    if (isOwner) {
                        item {
                            JnCard {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.CloudDone, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Owner Project Source ZIP", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                                }
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    "Owner tools for ${Validation.OWNER_LIVE_EMAIL}: download a clean Android-extractable source ZIP directly into your Downloads folder.",
                                    fontSize = 12.sp,
                                    color = Slate500
                                )
                                Spacer(modifier = Modifier.height(10.dp))
                                JnPrimaryButton(
                                    text = if (downloadingZip) "Preparing & Saving ZIP..." else "Download Clean Project ZIP",
                                    enabled = !downloadingZip && !busy,
                                    onClick = {
                                        scope.launch {
                                            downloadingZip = true; errorMsg = null; statusMsg = null
                                            runCatching { repository.downloadProjectZip(context) }
                                                .onSuccess { (_, msg) -> statusMsg = msg }
                                                .onFailure { errorMsg = it.message ?: "Unable to download ZIP." }
                                            downloadingZip = false
                                        }
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsNavRow(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
            Icon(icon, contentDescription = null, tint = Slate700, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.width(12.dp))
            Column {
                Text(title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = Slate900)
                Text(subtitle, fontSize = 11.sp, color = Slate500)
            }
        }
        Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Slate500)
    }
}

@Composable
private fun ToggleSettingRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = Slate900, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
private fun InfoLine(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, fontSize = 12.sp, color = Slate500)
        Text(value, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate900, fontFamily = FontFamily.Monospace)
    }
}
