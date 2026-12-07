package com.jnconnect.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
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
import androidx.compose.material.icons.automirrored.filled.CallMade
import androidx.compose.material.icons.automirrored.filled.CallReceived
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material.icons.filled.Wifi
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
import androidx.compose.runtime.Composable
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
    onInitializePaystackDeposit: suspend (Double, String) -> com.jnconnect.app.model.PaystackInitResult
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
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

    // Bank Withdrawal state
    var selectedBank by remember { mutableStateOf(NigeriaBills.NIGERIAN_BANKS.first()) }
    var bankAccountNum by remember { mutableStateOf("") }
    var withdrawAmount by remember { mutableStateOf("") }

    // Generic PIN prompt for bills & withdrawal
    var billPin by remember { mutableStateOf("") }

    // Auto-verify returning Paystack reference from jnconnect://paystack-callback
    LaunchedEffect(pendingPaystackRef) {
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
                        Text(
                            text = if (providerStatus.paystackConfigured) "Paystack Ready" else "Paystack Setup Pending",
                            color = Color(0xFF6EE7B7),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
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
                    QuickTile("Withdraw", Icons.Default.AccountBalance, mode == WalletMode.WITHDRAWAL, Modifier.weight(1f)) {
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
                                            onInitializePaystackDeposit(amt, Validation.newIdempotencyKey("psinit"))
                                        }.onSuccess { init ->
                                            activePaystackRef = init.reference
                                            CustomTabsIntent.Builder().build()
                                                .launchUrl(context, Uri.parse(init.authorizationUrl))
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
                                label = { Text("4-Digit Wallet PIN") },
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
                        }

                        WalletMode.RECEIVE -> {
                            Text("Receive Money", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(8.dp))
                            Text("Share your JN Wallet details with senders:", fontSize = 12.sp, color = Slate500)
                            Spacer(modifier = Modifier.height(8.dp))
                            Surface(shape = RoundedCornerShape(14.dp), color = Slate100, modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(14.dp)) {
                                    Text("Account Number: $accountNumber", fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = Slate900)
                                    Text("Username: @${currentUser.handle}", fontSize = 13.sp, color = Emerald700)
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
                                label = { Text("4-Digit Wallet PIN") },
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
                                label = { Text("4-Digit Wallet PIN") },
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
                                label = { Text("4-Digit Wallet PIN") },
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
                                label = { Text("4-Digit Wallet PIN") },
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
                        }

                        WalletMode.WITHDRAWAL -> {
                            Text("Withdraw to Bank", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = Slate900)
                            Spacer(modifier = Modifier.height(8.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                NigeriaBills.NIGERIAN_BANKS.forEach { bank ->
                                    FilterChip(
                                        selected = selectedBank == bank,
                                        onClick = { selectedBank = bank },
                                        label = { Text(bank.substringBefore(" "), fontSize = 11.sp) }
                                    )
                                }
                            }
                            OutlinedTextField(
                                value = bankAccountNum,
                                onValueChange = { bankAccountNum = it.filter(Char::isDigit).take(10) },
                                label = { Text("10-Digit NUBAN Account Number") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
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
                                label = { Text("4-Digit Wallet PIN") },
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            JnPrimaryButton(
                                text = if (busy) "Submitting..." else "Confirm Withdrawal",
                                enabled = !busy,
                                onClick = {
                                    val amt = withdrawAmount.toDoubleOrNull() ?: 0.0
                                    scope.launch {
                                        busy = true; errorMsg = null
                                        runCatching {
                                            repository.executeWalletTransaction(
                                                me = currentUser, wallet = wallet, settings = settings,
                                                idempotencyKey = Validation.newIdempotencyKey("wdr"),
                                                type = "withdrawal", amount = amt, pin = billPin,
                                                bankName = selectedBank, accountNumber = bankAccountNum
                                            )
                                        }.onSuccess { selectedReceipt = it; billPin = ""; withdrawAmount = "" }
                                            .onFailure { errorMsg = it.message }
                                        busy = false
                                    }
                                }
                            )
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
