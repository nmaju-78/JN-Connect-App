package com.jnconnect.app.ui.screens

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.view.WindowManager
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.automirrored.filled.CallMade
import androidx.compose.material.icons.automirrored.filled.CallReceived
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material.icons.filled.Wifi
import androidx.fragment.app.FragmentActivity
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.text.style.TextAlign
import com.google.firebase.auth.EmailAuthProvider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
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
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.data.NigeriaBills
import com.jnconnect.app.model.BankOption
import com.jnconnect.app.model.BankReceiveAccountResult
import com.jnconnect.app.model.BankResolveResult
import com.jnconnect.app.model.BankTransferCheckRef
import com.jnconnect.app.model.ProviderStatus
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.UserSettings
import com.jnconnect.app.model.Wallet
import com.jnconnect.app.model.WalletTransaction
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose50
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.util.Validation
import com.jnconnect.app.util.WalletBiometricHelper
import com.jnconnect.app.util.WalletBiometricHelper.findFragmentActivity
import kotlinx.coroutines.launch

enum class WalletMode {
    NONE,
    TOPUP,
    TRANSFER,
    RECEIVE,
    AIRTIME,
    DATA,
    ELECTRICITY,
    CABLE,
    WITHDRAWAL
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WalletScreen(
    currentUser: PublicProfile,
    wallet: Wallet,
    settings: UserSettings,
    profiles: List<PublicProfile>,
    transactions: List<WalletTransaction>,
    providerStatus: ProviderStatus,
    repository: JnRepository,
    initialMode: WalletMode = WalletMode.NONE,
    initialRecipient: PublicProfile? = null,
    pendingPaystackRef: String? = null,
    onClearPendingPaystackRef: () -> Unit,
    onOpenPinSettings: () -> Unit,
    onVerifyPaystackDeposit: suspend (String) -> com.jnconnect.app.model.PaystackVerifyResult,
    onInitializePaystackDeposit: suspend (Double, String, List<String>?) -> com.jnconnect.app.model.PaystackInitResult,
    onVerifyBiometric: suspend (FragmentActivity, String, String) -> String
) {
    val context = LocalContext.current
    val fragmentActivity = remember(context) { context.findFragmentActivity() }
    val androidBioReady = remember(settings.biometricCredentialId, settings.biometricType, context) {
        settings.biometricCredentialId.isNotBlank() &&
            settings.biometricType == "android_ecdsa" &&
            WalletBiometricHelper.getAvailability(context).available
    }
    val scope = rememberCoroutineScope()
    DisposableEffect(context) {
        val window = (context as? Activity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }
    val accountNumber = remember(currentUser.uid, currentUser.accountNumber) {
        currentUser.accountNumber.ifBlank { Validation.deriveAccountNumber(currentUser.uid) }
    }

    var mode by remember(initialMode) { mutableStateOf(initialMode) }
    var selectedReceipt by remember { mutableStateOf<WalletTransaction?>(null) }
    var feedbackMsg by remember { mutableStateOf<String?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    // Paystack funding state
    var topupAmount by remember { mutableStateOf("2000") }
    var activePaystackRef by remember { mutableStateOf("") }

    // Send money state
    var recipientQuery by remember(initialRecipient) { mutableStateOf(initialRecipient?.handle ?: "") }
    var foundRecipient by remember(initialRecipient) { mutableStateOf(initialRecipient) }
    var sendAmount by remember { mutableStateOf("") }
    var sendNote by remember { mutableStateOf("") }
    var sendPin by remember { mutableStateOf("") }

    // Airtime / Data state
    var selectedNetwork by remember { mutableStateOf("MTN") }
    var billPhone by remember { mutableStateOf("") }
    var airtimeAmount by remember { mutableStateOf("500") }
    var selectedPlanId by remember { mutableStateOf(NigeriaBills.DATA_PLANS.first().id) }

    // Electricity state
    var selectedDisco by remember { mutableStateOf("IKEDC") }
    var meterType by remember { mutableStateOf("prepaid") }
    var meterNumber by remember { mutableStateOf("") }
    var powerAmount by remember { mutableStateOf("5000") }

    // Cable TV state
    var cableProvider by remember { mutableStateOf("DStv") }
    var smartcardNumber by remember { mutableStateOf("") }
    var selectedCableId by remember { mutableStateOf(NigeriaBills.CABLE_PACKAGES.first().id) }

    // Any-bank Withdrawal / Transfer state
    var banksDirectory by remember {
        mutableStateOf(NigeriaBills.NIGERIAN_BANK_OPTIONS.map { BankOption(it.name, it.code) })
    }
    var bankSearchQuery by remember { mutableStateOf("") }
    var selectedBankOption by remember {
        mutableStateOf(
            NigeriaBills.NIGERIAN_BANK_OPTIONS.first().let { BankOption(it.name, it.code) }
        )
    }
    var bankAccountNum by remember { mutableStateOf("") }
    var withdrawAmount by remember { mutableStateOf("") }
    var resolvedBankAccount by remember { mutableStateOf<BankResolveResult?>(null) }
    var resolvingBank by remember { mutableStateOf(false) }

    // Receive from Other Nigerian Banks state
    var bankReceiveInfo by remember { mutableStateOf<BankReceiveAccountResult?>(null) }
    var bankReceiveLoading by remember { mutableStateOf(false) }
    var bankReceiveAmount by remember { mutableStateOf("5000") }
    var incomingBankRefs by remember { mutableStateOf<List<BankTransferCheckRef>>(emptyList()) }
    var checkingIncoming by remember { mutableStateOf(false) }

    // Generic PIN prompt for bills & withdrawal
    var billPin by remember { mutableStateOf("") }

    // Mandatory Wallet entry PIN lock gate (locks every time user enters Wallet)
    var walletUnlocked by remember { mutableStateOf(false) }
    var gatePin by remember { mutableStateOf("") }
    var forgotPinMode by remember { mutableStateOf(false) }
    var setupLoginPw by remember { mutableStateOf("") }
    var setupNewPin by remember { mutableStateOf("") }
    var setupConfirmPin by remember { mutableStateOf("") }
    var gateBusy by remember { mutableStateOf(false) }
    var gateError by remember { mutableStateOf<String?>(null) }
    var gateInfo by remember { mutableStateOf<String?>(null) }
    val currentFirebaseEmail = remember { repository.currentUser()?.email?.trim().orEmpty() }
    val hasPasswordProvider = remember {
        val u = repository.currentUser()
        u != null &&
            u.providerData.any { it.providerId == EmailAuthProvider.PROVIDER_ID } &&
            !u.email.isNullOrBlank()
    }

    LaunchedEffect(Unit) {
        val loaded = repository.getNigerianBanks()
        if (loaded.isNotEmpty()) {
            banksDirectory = loaded
            if (loaded.none { it.code == selectedBankOption.code }) {
                selectedBankOption = loaded.first()
            }
        }
    }

    LaunchedEffect(walletUnlocked, mode) {
        if (!walletUnlocked) return@LaunchedEffect
        if (mode == WalletMode.RECEIVE && bankReceiveInfo == null && !bankReceiveLoading) {
            bankReceiveLoading = true
            runCatching { repository.getBankReceiveAccount() }
                .onSuccess { bankReceiveInfo = it }
            bankReceiveLoading = false
        }
    }

    // Auto-verify returning Paystack reference from jnconnect://paystack-callback
    LaunchedEffect(walletUnlocked, pendingPaystackRef) {
        if (!walletUnlocked) return@LaunchedEffect
        val ref = pendingPaystackRef ?: return@LaunchedEffect
        busy = true
        errorMsg = null
        feedbackMsg = null
        runCatching { onVerifyPaystackDeposit(ref) }
            .onSuccess { res ->
                if (res.verified && res.receipt != null) {
                    selectedReceipt = res.receipt
                    feedbackMsg = "Verified ${Validation.formatCurrency(res.amount)} deposit via Paystack."
                    activePaystackRef = ""
                } else {
                    errorMsg = res.message
                }
            }
            .onFailure { errorMsg = it.message }
        busy = false
        onClearPendingPaystackRef()
    }

    if (!walletUnlocked) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(SurfaceBg)
                .imePadding(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item {
                JnCard {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Box(
                            modifier = Modifier
                                .size(56.dp)
                                .background(Emerald50, CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Default.Lock,
                                contentDescription = "Wallet locked",
                                tint = Emerald700,
                                modifier = Modifier.size(26.dp)
                            )
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = when {
                                !settings.pinSet -> "Create Wallet PIN to Continue"
                                forgotPinMode -> "Reset Forgotten Wallet PIN"
                                else -> "Enter Wallet PIN"
                            },
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 18.sp,
                            color = Slate900
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = when {
                                !settings.pinSet -> "For your security, set a 4-digit Wallet PIN (different from your Login Password) before opening your Wallet."
                                forgotPinMode -> if (hasPasswordProvider) {
                                    "Verify your account with your Login Password to set a new 4-digit Wallet PIN immediately."
                                } else {
                                    "Set a new 4-digit Wallet PIN using your recent Firebase session."
                                }
                                else -> "Your Naira Wallet is locked. Enter your 4-digit Wallet PIN to view your balance and transact."
                            },
                            fontSize = 12.sp,
                            color = Slate500,
                            textAlign = TextAlign.Center
                        )

                        if (!gateError.isNullOrBlank()) {
                            Spacer(modifier = Modifier.height(10.dp))
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = Rose50,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = gateError!!,
                                    color = Rose600,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                        }

                        if (!gateInfo.isNullOrBlank()) {
                            Spacer(modifier = Modifier.height(10.dp))
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = Emerald50,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = gateInfo!!,
                                    color = Emerald700,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(14.dp))

                        if (settings.pinSet && !forgotPinMode) {
                            // 4-dot PIN indicator
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                repeat(4) { idx ->
                                    val filled = idx < gatePin.length
                                    Box(
                                        modifier = Modifier
                                            .size(16.dp)
                                            .background(
                                                color = if (filled) Emerald600 else Slate200,
                                                shape = CircleShape
                                            )
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.height(12.dp))
                            OutlinedTextField(
                                value = gatePin,
                                onValueChange = { raw ->
                                    gatePin = raw.filter(Char::isDigit).take(4)
                                    gateError = null
                                },
                                label = { Text("4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(12.dp))

                            // On-screen 0-9 keypad for quick PIN entry
                            val rows = listOf(
                                listOf("1", "2", "3"),
                                listOf("4", "5", "6"),
                                listOf("7", "8", "9"),
                                listOf("C", "0", "DEL")
                            )
                            Column(
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                rows.forEach { row ->
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        row.forEach { key ->
                                            Surface(
                                                shape = RoundedCornerShape(12.dp),
                                                color = Slate100,
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .height(48.dp)
                                                    .clickable(enabled = !gateBusy) {
                                                        gateError = null
                                                        when (key) {
                                                            "C" -> gatePin = ""
                                                            "DEL" -> if (gatePin.isNotEmpty()) gatePin = gatePin.dropLast(1)
                                                            else -> if (gatePin.length < 4) gatePin += key
                                                        }
                                                    }
                                            ) {
                                                Box(contentAlignment = Alignment.Center) {
                                                    if (key == "DEL") {
                                                        Icon(
                                                            imageVector = Icons.AutoMirrored.Filled.Backspace,
                                                            contentDescription = "Backspace",
                                                            tint = Slate700,
                                                            modifier = Modifier.size(18.dp)
                                                        )
                                                    } else {
                                                        Text(
                                                            text = key,
                                                            fontSize = 16.sp,
                                                            fontWeight = FontWeight.Bold,
                                                            color = Slate900
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(14.dp))
                            JnPrimaryButton(
                                text = if (gateBusy) "Verifying PIN..." else "Unlock Wallet",
                                enabled = !gateBusy && gatePin.length == 4,
                                onClick = {
                                    scope.launch {
                                        gateBusy = true
                                        gateError = null
                                        gateInfo = null
                                        runCatching { repository.verifyWalletPin(gatePin, settings.pinHash) }
                                            .onSuccess {
                                                gatePin = ""
                                                walletUnlocked = true
                                            }
                                            .onFailure {
                                                gateError = it.message ?: "Incorrect 4-digit Wallet PIN."
                                                gatePin = ""
                                            }
                                        gateBusy = false
                                    }
                                }
                            )
                            if (androidBioReady && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            gateBusy = true
                                            gateError = null
                                            gateInfo = null
                                            runCatching {
                                                onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Unlock JN Naira Wallet",
                                                    "Confirm with Fingerprint or Face Unlock"
                                                )
                                            }.onSuccess {
                                                gatePin = ""
                                                walletUnlocked = true
                                            }.onFailure { err ->
                                                gateError = err.message ?: "Biometric unlock failed."
                                            }
                                            gateBusy = false
                                        }
                                    },
                                    enabled = !gateBusy,
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Unlock with Fingerprint / Face ID", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            } else if (settings.biometricCredentialId.isNotBlank() && settings.biometricType == "webauthn") {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = "Passkey enrolled on Web — enable Android Biometrics in Security Settings for one-tap unlock here.",
                                    fontSize = 11.sp,
                                    color = Slate500,
                                    textAlign = TextAlign.Center
                                )
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            TextButton(
                                onClick = {
                                    forgotPinMode = true
                                    gateError = null
                                    gateInfo = null
                                    setupLoginPw = ""
                                    setupNewPin = ""
                                    setupConfirmPin = ""
                                },
                                enabled = !gateBusy
                            ) {
                                Text("Forgot Wallet PIN? Reset It Now", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                            }
                            TextButton(onClick = onOpenPinSettings, enabled = !gateBusy) {
                                Text("Manage Wallet PIN in Settings", fontSize = 12.sp, color = Slate500)
                            }
                        } else if (settings.pinSet && forgotPinMode) {
                            if (hasPasswordProvider) {
                                OutlinedTextField(
                                    value = setupLoginPw,
                                    onValueChange = { setupLoginPw = it; gateError = null },
                                    label = { Text("Current Login Password") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                            }
                            OutlinedTextField(
                                value = setupNewPin,
                                onValueChange = { setupNewPin = it.filter(Char::isDigit).take(4); gateError = null },
                                label = { Text("New 4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = setupConfirmPin,
                                onValueChange = { setupConfirmPin = it.filter(Char::isDigit).take(4); gateError = null },
                                label = { Text("Confirm New 4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            JnPrimaryButton(
                                text = if (gateBusy) "Resetting PIN..." else "Reset Wallet PIN & Unlock",
                                enabled = !gateBusy,
                                onClick = {
                                    if (!Validation.PIN_REGEX.matches(setupNewPin) || setupNewPin != setupConfirmPin) {
                                        gateError = "New PINs must match and contain exactly 4 digits."
                                        return@JnPrimaryButton
                                    }
                                    if (hasPasswordProvider && setupLoginPw.isBlank()) {
                                        gateError = "Enter your current Login Password to verify your identity."
                                        return@JnPrimaryButton
                                    }
                                    scope.launch {
                                        gateBusy = true
                                        gateError = null
                                        gateInfo = null
                                        runCatching {
                                            repository.recoverWalletPin(
                                                newPinRaw = setupNewPin,
                                                reauthPassword = setupLoginPw.ifBlank { null }
                                            )
                                        }.onSuccess {
                                            setupLoginPw = ""
                                            setupNewPin = ""
                                            setupConfirmPin = ""
                                            forgotPinMode = false
                                            gatePin = ""
                                            walletUnlocked = true
                                        }.onFailure {
                                            gateError = it.message ?: "Unable to reset Wallet PIN."
                                        }
                                        gateBusy = false
                                    }
                                }
                            )
                            if (currentFirebaseEmail.isNotBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                TextButton(
                                    enabled = !gateBusy,
                                    onClick = {
                                        scope.launch {
                                            gateBusy = true
                                            gateError = null
                                            gateInfo = null
                                            runCatching { repository.sendPasswordResetEmail(currentFirebaseEmail) }
                                                .onSuccess {
                                                    gateInfo = "Login password reset email sent to $currentFirebaseEmail."
                                                }
                                                .onFailure {
                                                    gateError = it.message ?: "Could not send password reset email."
                                                }
                                            gateBusy = false
                                        }
                                    }
                                ) {
                                    Text("Send Login Password Reset Email", fontSize = 12.sp, color = Emerald700)
                                }
                            }
                            TextButton(
                                enabled = !gateBusy,
                                onClick = {
                                    forgotPinMode = false
                                    gateError = null
                                    gateInfo = null
                                }
                            ) {
                                Text("Back to PIN Pad", fontSize = 12.sp, color = Slate500)
                            }
                        } else {
                            if (hasPasswordProvider) {
                                OutlinedTextField(
                                    value = setupLoginPw,
                                    onValueChange = { setupLoginPw = it; gateError = null },
                                    label = { Text("Current Login Password (verifies PIN ≠ Password)") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                            }
                            OutlinedTextField(
                                value = setupNewPin,
                                onValueChange = { setupNewPin = it.filter(Char::isDigit).take(4); gateError = null },
                                label = { Text("New 4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = setupConfirmPin,
                                onValueChange = { setupConfirmPin = it.filter(Char::isDigit).take(4); gateError = null },
                                label = { Text("Confirm 4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            JnPrimaryButton(
                                text = if (gateBusy) "Saving PIN..." else "Create PIN & Open Wallet",
                                enabled = !gateBusy,
                                onClick = {
                                    if (!Validation.PIN_REGEX.matches(setupNewPin) || setupNewPin != setupConfirmPin) {
                                        gateError = "PINs must match and contain exactly 4 digits."
                                        return@JnPrimaryButton
                                    }
                                    if (hasPasswordProvider && setupLoginPw.isBlank()) {
                                        gateError = "Enter your Login Password to confirm your Wallet PIN is different."
                                        return@JnPrimaryButton
                                    }
                                    Validation.validatePinDistinctFromPassword(setupNewPin, setupLoginPw.ifBlank { null })?.let {
                                        gateError = it
                                        return@JnPrimaryButton
                                    }
                                    scope.launch {
                                        gateBusy = true
                                        gateError = null
                                        runCatching {
                                            repository.setOrChangeWalletPin(
                                                settings = settings,
                                                newPin = setupNewPin,
                                                currentPin = null,
                                                loginPassword = setupLoginPw.ifBlank { null }
                                            )
                                        }.onSuccess {
                                            setupLoginPw = ""
                                            setupNewPin = ""
                                            setupConfirmPin = ""
                                            walletUnlocked = true
                                        }.onFailure {
                                            gateError = it.message ?: "Unable to create Wallet PIN."
                                        }
                                        gateBusy = false
                                    }
                                }
                            )
                        }
                    }
                }
            }
        }
        return
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .imePadding(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Balance Card
        item {
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = Slate900,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("JN Naira Wallet", color = Color.White.copy(alpha = 0.72f), fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                text = when {
                                    providerStatus.paystackMode == "test" -> "Paystack Test Mode"
                                    providerStatus.paystackConfigured -> "Paystack Live"
                                    else -> "Paystack Setup Pending"
                                },
                                color = if (providerStatus.paystackMode == "test") Color(0xFFFCD34D) else Color(0xFF6EE7B7),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = Color.White.copy(alpha = 0.14f),
                                modifier = Modifier.clickable {
                                    gatePin = ""
                                    gateError = null
                                    walletUnlocked = false
                                }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(Icons.Default.Lock, contentDescription = "Lock Wallet", tint = Color.White, modifier = Modifier.size(12.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Lock", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = Validation.formatCurrency(wallet.balance),
                        color = Color.White,
                        fontSize = 30.sp,
                        fontWeight = FontWeight.ExtraBold,
                        fontFamily = FontFamily.Monospace
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "Acct: $accountNumber  ·  @${currentUser.handle}",
                            color = Color.White.copy(alpha = 0.72f),
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace
                        )
                        IconButton(
                            onClick = {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                cm.setPrimaryClip(ClipData.newPlainText("JN Account", accountNumber))
                                feedbackMsg = "Copied wallet account number: $accountNumber"
                            },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(Icons.Default.ContentCopy, contentDescription = "Copy account", tint = Color(0xFF6EE7B7), modifier = Modifier.size(14.dp))
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        ButtonPill(
                            text = "Add Money",
                            bg = Emerald600,
                            fg = Color.White,
                            modifier = Modifier.weight(1f),
                            onClick = { mode = WalletMode.TOPUP; errorMsg = null; feedbackMsg = null }
                        )
                        ButtonPill(
                            text = "Send Money",
                            bg = Color.White.copy(alpha = 0.14f),
                            fg = Color.White,
                            modifier = Modifier.weight(1f),
                            onClick = { mode = WalletMode.TRANSFER; errorMsg = null; feedbackMsg = null }
                        )
                    }
                }
            }
        }

        if (!settings.pinSet) {
            item {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Color(0xFFFFFBEB),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onOpenPinSettings() }
                ) {
                    Text(
                        text = "Set up your 4-digit Wallet PIN in Settings before sending money or paying bills. Tap here to configure.",
                        color = Color(0xFF92400E),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(14.dp)
                    )
                }
            }
        }

        if (!feedbackMsg.isNullOrBlank()) {
            item {
                Surface(shape = RoundedCornerShape(14.dp), color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                    Text(feedbackMsg!!, color = Emerald700, fontSize = 12.sp, modifier = Modifier.padding(12.dp))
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

        // Quick Actions Grid
        item {
            JnCard {
                Text("Payments & Bills", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                Spacer(modifier = Modifier.height(10.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    maxItemsInEachRow = 4,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    QuickTile("Receive", Icons.AutoMirrored.Filled.CallReceived, mode == WalletMode.RECEIVE, Modifier.weight(1f)) {
                        mode = WalletMode.RECEIVE; errorMsg = null
                    }
                    QuickTile("Airtime", Icons.Default.PhoneAndroid, mode == WalletMode.AIRTIME, Modifier.weight(1f)) {
                        mode = WalletMode.AIRTIME; errorMsg = null
                    }
                    QuickTile("Data", Icons.Default.Wifi, mode == WalletMode.DATA, Modifier.weight(1f)) {
                        mode = WalletMode.DATA; errorMsg = null
                    }
                    QuickTile("Power", Icons.Default.Bolt, mode == WalletMode.ELECTRICITY, Modifier.weight(1f)) {
                        mode = WalletMode.ELECTRICITY; errorMsg = null
                    }
                    QuickTile("Cable TV", Icons.Default.Tv, mode == WalletMode.CABLE, Modifier.weight(1f)) {
                        mode = WalletMode.CABLE; errorMsg = null
                    }
                    QuickTile("To Any Bank", Icons.Default.AccountBalance, mode == WalletMode.WITHDRAWAL, Modifier.weight(1f)) {
                        mode = WalletMode.WITHDRAWAL; errorMsg = null
                    }
                }
            }
        }

        // Active Action Panel
        if (mode != WalletMode.NONE) {
            item {
                JnCard {
                    when (mode) {
                        WalletMode.TOPUP -> {
                            Text("Fund Wallet via Paystack", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Text(
                                text = "Balance remains ${Validation.formatCurrency(wallet.balance)} until Paystack confirms payment.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            OutlinedTextField(
                                value = topupAmount,
                                onValueChange = { topupAmount = it.filter { ch -> ch.isDigit() || ch == '.' } },
                                label = { Text("Amount (₦)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Starting Paystack..." else "Pay with Paystack",
                                enabled = !busy,
                                onClick = {
                                    val amt = topupAmount.toDoubleOrNull() ?: 0.0
                                    scope.launch {
                                        busy = true
                                        errorMsg = null
                                        runCatching {
                                            onInitializePaystackDeposit(amt, Validation.newIdempotencyKey("psinit"), null)
                                        }.onSuccess { init ->
                                            val parsedCheckout = runCatching { Uri.parse(init.authorizationUrl) }.getOrNull()
                                            if (parsedCheckout?.scheme?.equals("https", ignoreCase = true) == true &&
                                                !parsedCheckout.host.isNullOrBlank()
                                            ) {
                                                activePaystackRef = init.reference
                                                CustomTabsIntent.Builder().build()
                                                    .launchUrl(context, parsedCheckout)
                                            } else {
                                                errorMsg = "Blocked unsafe Paystack checkout URL."
                                            }
                                        }.onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (activePaystackRef.isNotBlank()) {
                                Spacer(modifier = Modifier.height(10.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            busy = true
                                            errorMsg = null
                                            runCatching { onVerifyPaystackDeposit(activePaystackRef) }
                                                .onSuccess { res ->
                                                    if (res.verified && res.receipt != null) {
                                                        selectedReceipt = res.receipt
                                                        feedbackMsg = "Verified ${Validation.formatCurrency(res.amount)} deposit."
                                                        activePaystackRef = ""
                                                    } else {
                                                        errorMsg = res.message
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
                                    Text("Verify Paystack Ref: $activePaystackRef", fontSize = 12.sp)
                                }
                            }
                        }

                        WalletMode.TRANSFER -> {
                            Text("Send Money", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = recipientQuery,
                                    onValueChange = { recipientQuery = it; foundRecipient = null },
                                    label = { Text("@username, phone, or acct no.") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            errorMsg = null
                                            runCatching {
                                                repository.lookupPaymentRecipient(currentUser.uid, recipientQuery, profiles)
                                            }.onSuccess { found ->
                                                if (found == null) errorMsg = "Recipient not found."
                                                foundRecipient = found
                                            }.onFailure { errorMsg = it.message }
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp)
                                ) {
                                    Text("Find")
                                }
                            }
                            if (foundRecipient != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                Surface(shape = RoundedCornerShape(12.dp), color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                                    Row(modifier = Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                        UserAvatar(foundRecipient!!.avatarUrl, foundRecipient!!.displayName, 36.dp)
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Column {
                                            Text(foundRecipient!!.displayName, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Slate900)
                                            Text("@${foundRecipient!!.handle}", fontSize = 11.sp, color = Emerald700)
                                        }
                                    }
                                }
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = sendAmount,
                                onValueChange = { sendAmount = it.filter { ch -> ch.isDigit() || ch == '.' } },
                                label = { Text("Amount (₦)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = sendNote,
                                onValueChange = { sendNote = it.take(Validation.TX_NOTE_MAX) },
                                label = { Text("Description (optional)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = sendPin,
                                onValueChange = { sendPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("4-Digit Wallet PIN (different from Login Password)") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Processing..." else "Confirm & Send Naira",
                                enabled = !busy && foundRecipient != null,
                                onClick = {
                                    val target = foundRecipient ?: return@JnPrimaryButton
                                    val amt = sendAmount.toDoubleOrNull() ?: 0.0
                                    scope.launch {
                                        busy = true
                                        errorMsg = null
                                        runCatching {
                                            repository.executeWalletTransaction(
                                                me = currentUser,
                                                wallet = wallet,
                                                settings = settings,
                                                idempotencyKey = Validation.newIdempotencyKey("trf"),
                                                type = "transfer",
                                                amount = amt,
                                                pin = sendPin,
                                                note = sendNote,
                                                recipient = target
                                            )
                                        }.onSuccess { receipt ->
                                            selectedReceipt = receipt
                                            sendAmount = ""; sendNote = ""; sendPin = ""
                                        }.onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (androidBioReady && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    enabled = !busy && foundRecipient != null,
                                    onClick = {
                                        val target = foundRecipient ?: return@OutlinedButton
                                        val amt = sendAmount.toDoubleOrNull() ?: 0.0
                                        Validation.validateAmount(amt, wallet.balance)?.let {
                                            errorMsg = it
                                            return@OutlinedButton
                                        }
                                        scope.launch {
                                            busy = true; errorMsg = null
                                            runCatching {
                                                val bioTok = onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Send ${Validation.formatCurrency(amt)}",
                                                    "Verify Fingerprint or Face Unlock to send to ${target.displayName}"
                                                )
                                                repository.executeWalletTransaction(
                                                    me = currentUser, wallet = wallet, settings = settings,
                                                    idempotencyKey = Validation.newIdempotencyKey("trf"),
                                                    type = "transfer", amount = amt, pin = "", biometricToken = bioTok,
                                                    note = sendNote, recipient = target
                                                )
                                            }.onSuccess { receipt ->
                                                selectedReceipt = receipt
                                                sendAmount = ""; sendNote = ""; sendPin = ""
                                            }.onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Authorize with Fingerprint / Face ID", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            }
                        }

                        WalletMode.RECEIVE -> {
                            Text("Receive Money", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(6.dp))
                            Text("1. From another JN CONNECT user:", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                            Spacer(modifier = Modifier.height(6.dp))
                            Surface(shape = RoundedCornerShape(14.dp), color = Slate100, modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column {
                                        Text("JN Account: $accountNumber", fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = Slate900)
                                        Text("Username: @${currentUser.handle}", fontSize = 12.sp, color = Emerald700)
                                    }
                                    IconButton(
                                        onClick = {
                                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            cm.setPrimaryClip(ClipData.newPlainText("JN Account", accountNumber))
                                            feedbackMsg = "Copied JN wallet number: $accountNumber"
                                        }
                                    ) {
                                        Icon(Icons.Default.ContentCopy, contentDescription = "Copy JN account", tint = Emerald700, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(14.dp))
                            HorizontalDivider(color = Slate200)
                            Spacer(modifier = Modifier.height(12.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("2. Receive from Other Nigerian Banks", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Slate900)
                                TextButton(
                                    onClick = {
                                        scope.launch {
                                            checkingIncoming = true
                                            errorMsg = null
                                            runCatching { repository.checkBankReceiveDeposits() }
                                                .onSuccess { list ->
                                                    incomingBankRefs = list
                                                    feedbackMsg = if (list.isEmpty()) {
                                                        "No new uncredited bank transfers found yet."
                                                    } else {
                                                        "Found ${list.size} settled bank transfer(s) ready to credit."
                                                    }
                                                }
                                                .onFailure { errorMsg = it.message }
                                            checkingIncoming = false
                                        }
                                    },
                                    enabled = !checkingIncoming
                                ) {
                                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(15.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(if (checkingIncoming) "Checking..." else "Check Incoming", fontSize = 11.sp)
                                }
                            }

                            if (bankReceiveLoading) {
                                Text("Loading bank receiving account...", fontSize = 12.sp, color = Slate500)
                            } else if (bankReceiveInfo?.virtualAccountAvailable == true) {
                                val info = bankReceiveInfo!!
                                Surface(shape = RoundedCornerShape(14.dp), color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("${info.bankName} · Dedicated Account", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                            Text(info.accountNumber, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Monospace, color = Slate900)
                                            Text(info.accountName, fontSize = 12.sp, color = Slate700)
                                        }
                                        IconButton(
                                            onClick = {
                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                cm.setPrimaryClip(ClipData.newPlainText("Bank Account", info.accountNumber))
                                                feedbackMsg = "Copied ${info.bankName} account: ${info.accountNumber}"
                                            }
                                        ) {
                                            Icon(Icons.Default.ContentCopy, contentDescription = "Copy bank account", tint = Emerald700, modifier = Modifier.size(18.dp))
                                        }
                                    }
                                }
                            } else {
                                Text(
                                    text = bankReceiveInfo?.message?.takeIf { it.isNotBlank() }
                                        ?: "Receive transfers directly from GTBank, Access, Zenith, OPay, Kuda, or any Nigerian bank via Instant Bank Transfer.",
                                    fontSize = 12.sp,
                                    color = Slate500
                                )
                            }

                            if (incomingBankRefs.isNotEmpty()) {
                                Spacer(modifier = Modifier.height(8.dp))
                                incomingBankRefs.forEach { item ->
                                    Surface(shape = RoundedCornerShape(12.dp), color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                                        Row(
                                            modifier = Modifier.padding(10.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(Validation.formatCurrency(item.amount), fontWeight = FontWeight.Bold, color = Slate900, fontFamily = FontFamily.Monospace)
                                                Text("${item.channel} · ${item.reference}", fontSize = 10.sp, color = Emerald700)
                                            }
                                            OutlinedButton(
                                                onClick = {
                                                    scope.launch {
                                                        busy = true; errorMsg = null
                                                        runCatching { onVerifyPaystackDeposit(item.reference) }
                                                            .onSuccess { res ->
                                                                if (res.verified && res.receipt != null) {
                                                                    selectedReceipt = res.receipt
                                                                    feedbackMsg = "Credited ${Validation.formatCurrency(res.amount)} from Nigerian bank transfer."
                                                                    incomingBankRefs = incomingBankRefs.filterNot { it.reference == item.reference }
                                                                } else {
                                                                    errorMsg = res.message
                                                                }
                                                            }
                                                            .onFailure { errorMsg = it.message }
                                                        busy = false
                                                    }
                                                },
                                                enabled = !busy,
                                                shape = RoundedCornerShape(10.dp)
                                            ) {
                                                Text("Verify & Credit", fontSize = 11.sp)
                                            }
                                        }
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))
                            OutlinedTextField(
                                value = bankReceiveAmount,
                                onValueChange = { bankReceiveAmount = it.filter { ch -> ch.isDigit() || ch == '.' } },
                                label = { Text("Instant Bank Transfer Amount (₦)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            JnPrimaryButton(
                                text = if (busy) "Opening Bank Transfer..." else "Get Transfer Account (Any Bank)",
                                enabled = !busy,
                                onClick = {
                                    val amt = bankReceiveAmount.toDoubleOrNull() ?: 0.0
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching {
                                            onInitializePaystackDeposit(
                                                amt,
                                                Validation.newIdempotencyKey("psbank"),
                                                listOf("bank_transfer", "bank", "ussd")
                                            )
                                        }.onSuccess { init ->
                                            val parsedCheckout = runCatching { Uri.parse(init.authorizationUrl) }.getOrNull()
                                            if (parsedCheckout?.scheme?.equals("https", ignoreCase = true) == true &&
                                                !parsedCheckout.host.isNullOrBlank()
                                            ) {
                                                activePaystackRef = init.reference
                                                CustomTabsIntent.Builder().build()
                                                    .launchUrl(context, parsedCheckout)
                                            } else {
                                                errorMsg = "Blocked unsafe Paystack checkout URL."
                                            }
                                        }.onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (activePaystackRef.isNotBlank()) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            busy = true; errorMsg = null
                                            runCatching { onVerifyPaystackDeposit(activePaystackRef) }
                                                .onSuccess { res ->
                                                    if (res.verified && res.receipt != null) {
                                                        selectedReceipt = res.receipt
                                                        feedbackMsg = "Verified ${Validation.formatCurrency(res.amount)} bank transfer."
                                                        activePaystackRef = ""
                                                    } else {
                                                        errorMsg = res.message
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
                                    Text("Verify Bank Transfer Ref: $activePaystackRef", fontSize = 12.sp)
                                }
                            }
                        }

                        WalletMode.AIRTIME -> {
                            Text("Buy Airtime", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                NigeriaBills.TELECOM_NETWORKS.forEach { net ->
                                    FilterChip(
                                        selected = selectedNetwork == net.id,
                                        onClick = { selectedNetwork = net.id },
                                        label = { Text(net.id, fontSize = 11.sp) }
                                    )
                                }
                            }
                            OutlinedTextField(
                                value = billPhone,
                                onValueChange = { billPhone = it.take(15) },
                                label = { Text("Recipient Phone (e.g. 08031234567)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = airtimeAmount,
                                onValueChange = { airtimeAmount = it.filter(Char::isDigit) },
                                label = { Text("Amount (₦)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = billPin,
                                onValueChange = { billPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("4-Digit Wallet PIN (different from Login Password)") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Purchasing..." else "Confirm Airtime Purchase",
                                enabled = !busy,
                                onClick = {
                                    val amt = airtimeAmount.toDoubleOrNull() ?: 0.0
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching {
                                            repository.executeWalletTransaction(
                                                me = currentUser, wallet = wallet, settings = settings,
                                                idempotencyKey = Validation.newIdempotencyKey("air"),
                                                type = "airtime", amount = amt, pin = billPin,
                                                network = selectedNetwork, phoneNumber = billPhone
                                            )
                                        }.onSuccess { selectedReceipt = it; billPin = "" }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (androidBioReady && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = {
                                        val amt = airtimeAmount.toDoubleOrNull() ?: 0.0
                                        if (Validation.normalizeNigerianPhone(billPhone) == null) {
                                            errorMsg = "Enter a valid 11-digit Nigerian phone number."
                                            return@OutlinedButton
                                        }
                                        Validation.validateAmount(amt, wallet.balance)?.let {
                                            errorMsg = it
                                            return@OutlinedButton
                                        }
                                        scope.launch {
                                            busy = true; errorMsg = null
                                            runCatching {
                                                val bioTok = onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Buy ${Validation.formatCurrency(amt)} $selectedNetwork Airtime",
                                                    "Verify Fingerprint or Face Unlock"
                                                )
                                                repository.executeWalletTransaction(
                                                    me = currentUser, wallet = wallet, settings = settings,
                                                    idempotencyKey = Validation.newIdempotencyKey("air"),
                                                    type = "airtime", amount = amt, pin = "", biometricToken = bioTok,
                                                    network = selectedNetwork, phoneNumber = billPhone
                                                )
                                            }.onSuccess { selectedReceipt = it; billPin = "" }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Pay with Fingerprint / Face ID", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            }
                        }

                        WalletMode.DATA -> {
                            Text("Buy Data Bundle", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                NigeriaBills.TELECOM_NETWORKS.forEach { net ->
                                    FilterChip(
                                        selected = selectedNetwork == net.id,
                                        onClick = {
                                            selectedNetwork = net.id
                                            NigeriaBills.DATA_PLANS.firstOrNull { it.network == net.id }?.let { selectedPlanId = it.id }
                                        },
                                        label = { Text(net.id, fontSize = 11.sp) }
                                    )
                                }
                            }
                            val plans = remember(selectedNetwork) { NigeriaBills.DATA_PLANS.filter { it.network == selectedNetwork } }
                            plans.forEach { plan ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { selectedPlanId = plan.id }
                                        .background(if (selectedPlanId == plan.id) Emerald50 else Color.Transparent, RoundedCornerShape(10.dp))
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text("${plan.name} (${plan.validity})", fontSize = 13.sp, color = Slate900)
                                    Text(Validation.formatCurrency(plan.price), fontWeight = FontWeight.Bold, color = Emerald700, fontSize = 13.sp)
                                }
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = billPhone,
                                onValueChange = { billPhone = it.take(15) },
                                label = { Text("Recipient Phone") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = billPin,
                                onValueChange = { billPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("4-Digit Wallet PIN (different from Login Password)") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            val chosenPlan = plans.firstOrNull { it.id == selectedPlanId } ?: plans.first()
                            JnPrimaryButton(
                                text = if (busy) "Purchasing..." else "Buy ${chosenPlan.dataAllowance} (${Validation.formatCurrency(chosenPlan.price)})",
                                enabled = !busy,
                                onClick = {
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching {
                                            repository.executeWalletTransaction(
                                                me = currentUser, wallet = wallet, settings = settings,
                                                idempotencyKey = Validation.newIdempotencyKey("dat"),
                                                type = "data", amount = chosenPlan.price, pin = billPin,
                                                network = selectedNetwork, phoneNumber = billPhone, planId = chosenPlan.id
                                            )
                                        }.onSuccess { selectedReceipt = it; billPin = "" }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (androidBioReady && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = {
                                        if (Validation.normalizeNigerianPhone(billPhone) == null) {
                                            errorMsg = "Enter a valid 11-digit Nigerian phone number."
                                            return@OutlinedButton
                                        }
                                        Validation.validateAmount(chosenPlan.price, wallet.balance)?.let {
                                            errorMsg = it
                                            return@OutlinedButton
                                        }
                                        scope.launch {
                                            busy = true; errorMsg = null
                                            runCatching {
                                                val bioTok = onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Buy ${chosenPlan.dataAllowance} Data",
                                                    "Verify Fingerprint or Face Unlock (${Validation.formatCurrency(chosenPlan.price)})"
                                                )
                                                repository.executeWalletTransaction(
                                                    me = currentUser, wallet = wallet, settings = settings,
                                                    idempotencyKey = Validation.newIdempotencyKey("dat"),
                                                    type = "data", amount = chosenPlan.price, pin = "", biometricToken = bioTok,
                                                    network = selectedNetwork, phoneNumber = billPhone, planId = chosenPlan.id
                                                )
                                            }.onSuccess { selectedReceipt = it; billPin = "" }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Pay with Fingerprint / Face ID", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            }
                        }

                        WalletMode.ELECTRICITY -> {
                            Text("Pay Electricity Bill", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(8.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                NigeriaBills.ELECTRICITY_DISCOS.forEach { d ->
                                    FilterChip(
                                        selected = selectedDisco == d.code,
                                        onClick = { selectedDisco = d.code },
                                        label = { Text(d.code, fontSize = 11.sp) }
                                    )
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(selected = meterType == "prepaid", onClick = { meterType = "prepaid" }, label = { Text("Prepaid") })
                                FilterChip(selected = meterType == "postpaid", onClick = { meterType = "postpaid" }, label = { Text("Postpaid") })
                            }
                            OutlinedTextField(
                                value = meterNumber,
                                onValueChange = { meterNumber = it.filter(Char::isDigit).take(16) },
                                label = { Text("Meter Number") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = powerAmount,
                                onValueChange = { powerAmount = it.filter(Char::isDigit) },
                                label = { Text("Amount (₦)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = billPin,
                                onValueChange = { billPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("4-Digit Wallet PIN (different from Login Password)") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Processing..." else "Confirm Power Payment",
                                enabled = !busy,
                                onClick = {
                                    val amt = powerAmount.toDoubleOrNull() ?: 0.0
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching {
                                            repository.executeWalletTransaction(
                                                me = currentUser, wallet = wallet, settings = settings,
                                                idempotencyKey = Validation.newIdempotencyKey("pwr"),
                                                type = "electricity", amount = amt, pin = billPin,
                                                disco = selectedDisco, meterNumber = meterNumber, meterType = meterType
                                            )
                                        }.onSuccess { selectedReceipt = it; billPin = "" }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (androidBioReady && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = {
                                        val amt = powerAmount.toDoubleOrNull() ?: 0.0
                                        if (meterNumber.trim().length < 6) {
                                            errorMsg = "Enter a valid meter number."
                                            return@OutlinedButton
                                        }
                                        Validation.validateAmount(amt, wallet.balance)?.let {
                                            errorMsg = it
                                            return@OutlinedButton
                                        }
                                        scope.launch {
                                            busy = true; errorMsg = null
                                            runCatching {
                                                val bioTok = onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Pay $selectedDisco (${Validation.formatCurrency(amt)})",
                                                    "Verify Fingerprint or Face Unlock"
                                                )
                                                repository.executeWalletTransaction(
                                                    me = currentUser, wallet = wallet, settings = settings,
                                                    idempotencyKey = Validation.newIdempotencyKey("pwr"),
                                                    type = "electricity", amount = amt, pin = "", biometricToken = bioTok,
                                                    disco = selectedDisco, meterNumber = meterNumber, meterType = meterType
                                                )
                                            }.onSuccess { selectedReceipt = it; billPin = "" }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Pay with Fingerprint / Face ID", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            }
                        }

                        WalletMode.CABLE -> {
                            Text("Pay Cable TV", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                NigeriaBills.CABLE_PROVIDERS.forEach { p ->
                                    FilterChip(
                                        selected = cableProvider == p,
                                        onClick = {
                                            cableProvider = p
                                            NigeriaBills.CABLE_PACKAGES.firstOrNull { it.provider == p }?.let { selectedCableId = it.id }
                                        },
                                        label = { Text(p, fontSize = 12.sp) }
                                    )
                                }
                            }
                            val pkgs = remember(cableProvider) { NigeriaBills.CABLE_PACKAGES.filter { it.provider == cableProvider } }
                            pkgs.forEach { pkg ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { selectedCableId = pkg.id }
                                        .background(if (selectedCableId == pkg.id) Emerald50 else Color.Transparent, RoundedCornerShape(10.dp))
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(pkg.name, fontSize = 13.sp, color = Slate900)
                                    Text(Validation.formatCurrency(pkg.price), fontWeight = FontWeight.Bold, color = Emerald700, fontSize = 13.sp)
                                }
                            }
                            OutlinedTextField(
                                value = smartcardNumber,
                                onValueChange = { smartcardNumber = it.filter(Char::isDigit).take(16) },
                                label = { Text("Smartcard / IUC Number") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = billPin,
                                onValueChange = { billPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("4-Digit Wallet PIN (different from Login Password)") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            val chosenPkg = pkgs.firstOrNull { it.id == selectedCableId } ?: pkgs.first()
                            JnPrimaryButton(
                                text = if (busy) "Renewing..." else "Pay ${chosenPkg.name} (${Validation.formatCurrency(chosenPkg.price)})",
                                enabled = !busy,
                                onClick = {
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching {
                                            repository.executeWalletTransaction(
                                                me = currentUser, wallet = wallet, settings = settings,
                                                idempotencyKey = Validation.newIdempotencyKey("tv"),
                                                type = "cable_tv", amount = chosenPkg.price, pin = billPin,
                                                cableProvider = cableProvider, smartcardNumber = smartcardNumber, packageId = chosenPkg.id
                                            )
                                        }.onSuccess { selectedReceipt = it; billPin = "" }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (androidBioReady && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = {
                                        if (smartcardNumber.trim().length < 6) {
                                            errorMsg = "Enter a valid smartcard or IUC number."
                                            return@OutlinedButton
                                        }
                                        Validation.validateAmount(chosenPkg.price, wallet.balance)?.let {
                                            errorMsg = it
                                            return@OutlinedButton
                                        }
                                        scope.launch {
                                            busy = true; errorMsg = null
                                            runCatching {
                                                val bioTok = onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Renew $cableProvider (${Validation.formatCurrency(chosenPkg.price)})",
                                                    "Verify Fingerprint or Face Unlock"
                                                )
                                                repository.executeWalletTransaction(
                                                    me = currentUser, wallet = wallet, settings = settings,
                                                    idempotencyKey = Validation.newIdempotencyKey("tv"),
                                                    type = "cable_tv", amount = chosenPkg.price, pin = "", biometricToken = bioTok,
                                                    cableProvider = cableProvider, smartcardNumber = smartcardNumber, packageId = chosenPkg.id
                                                )
                                            }.onSuccess { selectedReceipt = it; billPin = "" }
                                                .onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Pay with Fingerprint / Face ID", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            }
                        }

                        WalletMode.WITHDRAWAL -> {
                            Text("Transfer to Any Nigerian Bank", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            if (providerStatus.paystackMode == "test") {
                                Spacer(modifier = Modifier.height(6.dp))
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color(0xFFFFFBEB),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(
                                            text = "Paystack Test Mode (sk_test_) allows max 3 real NUBAN lookups/day. Switch PAYSTACK_SECRET_KEY to sk_live_ for live bank transfers, or test with Paystack Test Bank (001).",
                                            fontSize = 11.sp,
                                            color = Color(0xFF92400E)
                                        )
                                        OutlinedButton(
                                            onClick = {
                                                bankSearchQuery = ""
                                                selectedBankOption = BankOption("Paystack Test Bank (001)", "001")
                                                if (bankAccountNum.length != 10) {
                                                    bankAccountNum = "0000000000"
                                                }
                                                resolvedBankAccount = null
                                                errorMsg = null
                                            },
                                            shape = RoundedCornerShape(10.dp)
                                        ) {
                                            Text("Use Test Bank (001)", fontSize = 11.sp)
                                        }
                                    }
                                }
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = bankSearchQuery,
                                onValueChange = { bankSearchQuery = it.take(40) },
                                label = { Text("Search Nigerian bank (e.g. GTBank, OPay, Access)") },
                                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            val filteredBanks = remember(banksDirectory, bankSearchQuery, selectedBankOption) {
                                val q = bankSearchQuery.trim().lowercase()
                                val matches = if (q.isBlank()) banksDirectory else banksDirectory.filter {
                                    it.name.lowercase().contains(q) || it.code.contains(q)
                                }
                                val list = matches.take(12).toMutableList()
                                if (list.none { it.code == selectedBankOption.code }) {
                                    list.add(0, selectedBankOption)
                                }
                                list
                            }
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                filteredBanks.forEach { bank ->
                                    FilterChip(
                                        selected = selectedBankOption.code == bank.code,
                                        onClick = {
                                            selectedBankOption = bank
                                            resolvedBankAccount = null
                                        },
                                        label = { Text(bank.name.substringBefore(" ("), fontSize = 11.sp) }
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = bankAccountNum,
                                    onValueChange = {
                                        bankAccountNum = it.filter(Char::isDigit).take(10)
                                        resolvedBankAccount = null
                                    },
                                    label = { Text("10-Digit NUBAN Account Number") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            resolvingBank = true
                                            errorMsg = null
                                            runCatching {
                                                repository.resolveBankAccount(
                                                    accountNumber = bankAccountNum,
                                                    bankCode = selectedBankOption.code,
                                                    bankName = selectedBankOption.name
                                                )
                                            }.onSuccess { resolvedBankAccount = it }
                                                .onFailure { errorMsg = it.message }
                                            resolvingBank = false
                                        }
                                    },
                                    enabled = !resolvingBank && bankAccountNum.length == 10,
                                    shape = RoundedCornerShape(14.dp)
                                ) {
                                    Text(if (resolvingBank) "..." else "Verify Name", fontSize = 11.sp)
                                }
                            }
                            if (resolvedBankAccount != null) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Surface(shape = RoundedCornerShape(12.dp), color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                                    Column(modifier = Modifier.padding(10.dp)) {
                                        Text(resolvedBankAccount!!.accountName, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Slate900)
                                        Text("${selectedBankOption.name} · $bankAccountNum", fontSize = 11.sp, color = Emerald700)
                                    }
                                }
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = withdrawAmount,
                                onValueChange = { withdrawAmount = it.filter(Char::isDigit) },
                                label = { Text("Amount (₦)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedTextField(
                                value = billPin,
                                onValueChange = { billPin = it.filter(Char::isDigit).take(4) },
                                label = { Text("4-Digit Wallet PIN (different from Login Password)") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Sending..." else "Send to ${selectedBankOption.name.substringBefore(" ")}",
                                enabled = !busy,
                                onClick = {
                                    val amt = withdrawAmount.toDoubleOrNull() ?: 0.0
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching {
                                            repository.executeWalletTransaction(
                                                me = currentUser,
                                                wallet = wallet,
                                                settings = settings,
                                                idempotencyKey = Validation.newIdempotencyKey("wdr"),
                                                type = "withdrawal",
                                                amount = amt,
                                                pin = billPin,
                                                bankName = selectedBankOption.name,
                                                bankCode = selectedBankOption.code,
                                                accountNumber = bankAccountNum,
                                                resolvedAccountName = resolvedBankAccount?.accountName.orEmpty()
                                            )
                                        }.onSuccess {
                                            selectedReceipt = it
                                            billPin = ""; withdrawAmount = ""; resolvedBankAccount = null
                                        }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
                            if (androidBioReady && fragmentActivity != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = {
                                        val amt = withdrawAmount.toDoubleOrNull() ?: 0.0
                                        if (bankAccountNum.trim().length != 10) {
                                            errorMsg = "Enter a valid 10-digit NUBAN account number."
                                            return@OutlinedButton
                                        }
                                        Validation.validateAmount(amt, wallet.balance)?.let {
                                            errorMsg = it
                                            return@OutlinedButton
                                        }
                                        scope.launch {
                                            busy = true; errorMsg = null
                                            runCatching {
                                                val bioTok = onVerifyBiometric(
                                                    fragmentActivity,
                                                    "Send ${Validation.formatCurrency(amt)} to Bank",
                                                    "Verify Fingerprint or Face Unlock"
                                                )
                                                repository.executeWalletTransaction(
                                                    me = currentUser,
                                                    wallet = wallet,
                                                    settings = settings,
                                                    idempotencyKey = Validation.newIdempotencyKey("wdr"),
                                                    type = "withdrawal",
                                                    amount = amt,
                                                    pin = "",
                                                    biometricToken = bioTok,
                                                    bankName = selectedBankOption.name,
                                                    bankCode = selectedBankOption.code,
                                                    accountNumber = bankAccountNum,
                                                    resolvedAccountName = resolvedBankAccount?.accountName.orEmpty()
                                                )
                                            }.onSuccess {
                                                selectedReceipt = it
                                                billPin = ""; withdrawAmount = ""; resolvedBankAccount = null
                                            }.onFailure { errorMsg = it.message }
                                            busy = false
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Emerald700, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Authorize Bank Transfer with Biometrics", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            }
                        }

                        WalletMode.NONE -> Unit
                    }
                }
            }
        }

        // Transaction History
        item {
            Text(
                text = "Transaction History",
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
                color = Slate900,
                modifier = Modifier.padding(top = 4.dp)
            )
        }

        if (transactions.isEmpty()) {
            item {
                JnCard {
                    Text("No transactions yet", fontWeight = FontWeight.SemiBold, color = Slate900)
                    Text("Your Paystack deposits, transfers, and bill receipts appear here.", fontSize = 12.sp, color = Slate500)
                }
            }
        } else {
            items(transactions, key = { it.id }) { tx ->
                val isIncoming = tx.type == "topup" || (tx.type == "transfer" && tx.recipientUid == currentUser.uid)
                val statusColor = when (tx.status) {
                    "completed" -> Emerald700
                    "pending" -> Color(0xFFB45309)
                    else -> Rose600
                }
                JnCard(modifier = Modifier.clickable { selectedReceipt = tx }) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .background(if (isIncoming) Emerald50 else Slate100, RoundedCornerShape(12.dp)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = if (isIncoming) Icons.AutoMirrored.Filled.CallReceived else Icons.AutoMirrored.Filled.CallMade,
                                    contentDescription = null,
                                    tint = if (isIncoming) Emerald700 else Slate700,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Text(tx.title, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                                Text(
                                    text = "${tx.status.uppercase()} · ${Validation.formatFullDate(tx.createdAt)}",
                                    fontSize = 11.sp,
                                    color = statusColor
                                )
                            }
                        }
                        Text(
                            text = "${if (isIncoming) "+" else "-"}${Validation.formatCurrency(tx.amount)}",
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            fontSize = 14.sp,
                            color = if (isIncoming && tx.status == "completed") Emerald700 else Slate900
                        )
                    }
                }
            }
        }
    }

    if (selectedReceipt != null) {
        val tx = selectedReceipt!!
        AlertDialog(
            onDismissRequest = { selectedReceipt = null },
            confirmButton = {
                TextButton(onClick = { selectedReceipt = null }) { Text("Close") }
            },
            title = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Emerald600)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Transaction Receipt", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(Validation.formatCurrency(tx.amount), fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = Slate900, fontFamily = FontFamily.Monospace)
                    HorizontalDivider(color = Slate200)
                    ReceiptRow("Title", tx.title)
                    ReceiptRow("Status", tx.status.uppercase())
                    ReceiptRow("Reference", tx.reference.ifBlank { tx.id })
                    if (tx.provider.isNotBlank()) ReceiptRow("Provider", tx.provider)
                    if (tx.targetIdentifier.isNotBlank()) ReceiptRow("Target", tx.targetIdentifier)
                    if (tx.tokenCode.isNotBlank()) ReceiptRow("Power Token", tx.tokenCode)
                    if (tx.note.isNotBlank()) ReceiptRow("Note", tx.note)
                }
            }
        )
    }
}

@Composable
private fun ButtonPill(text: String, bg: Color, fg: Color, modifier: Modifier, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = bg,
        modifier = modifier.clickable(onClick = onClick)
    ) {
        Box(modifier = Modifier.padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
            Text(text, color = fg, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
        }
    }
}

@Composable
private fun QuickTile(label: String, icon: ImageVector, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (selected) Emerald50 else Slate100,
        modifier = modifier.clickable(onClick = onClick)
    ) {
        Column(
            modifier = Modifier.padding(vertical = 10.dp, horizontal = 6.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(icon, contentDescription = label, tint = if (selected) Emerald700 else Slate700, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.height(4.dp))
            Text(label, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = Slate900)
        }
    }
}

@Composable
private fun ReceiptRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, fontSize = 12.sp, color = Slate500)
        Text(value, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate900)
    }
}
