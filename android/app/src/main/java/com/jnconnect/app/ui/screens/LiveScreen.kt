package com.jnconnect.app.ui.screens

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.view.ViewGroup
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.CardGiftcard
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PictureInPictureAlt
import androidx.compose.material.icons.filled.ScreenShare
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material.icons.filled.StopScreenShare
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideocamOff
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.live.LiveRoomSocketManager
import com.jnconnect.app.live.ScreenCaptureService
import com.jnconnect.app.model.CoinRechargePack
import com.jnconnect.app.model.LiveCoinRechargeRecord
import com.jnconnect.app.model.LiveCoinWallet
import com.jnconnect.app.model.LiveComment
import com.jnconnect.app.model.LiveGiftItem
import com.jnconnect.app.model.LiveGiftPayoutRecord
import com.jnconnect.app.model.LiveStream
import com.jnconnect.app.model.LiveStreamGiftSummary
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.SentLiveGiftEvent
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Amber500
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

@Composable
fun LiveScreen(
    currentUser: PublicProfile,
    userEmail: String? = null,
    userEmailVerified: Boolean = false,
    profiles: List<PublicProfile>,
    liveStreams: List<LiveStream>,
    followingIds: Set<String>,
    blockedUids: Set<String>,
    repository: JnRepository,
    onStartLive: suspend (
        title: String,
        topic: String,
        layoutMode: String,
        broadcastSource: String,
        gameTitle: String
    ) -> String,
    onUpdateLiveLayout: suspend (
        streamId: String,
        layoutMode: String,
        broadcastSource: String,
        gameTitle: String
    ) -> Unit = { _, _, _, _ -> },
    onEndLive: suspend (streamId: String) -> Unit,
    onJoinViewer: suspend (streamId: String) -> Unit,
    onLeaveViewer: suspend (streamId: String) -> Unit,
    onLikeLive: suspend (streamId: String) -> Unit,
    onSendLiveComment: suspend (streamId: String, text: String, kind: String, tipAmount: Double) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit,
    onOpenWallet: () -> Unit = {},
    onViewProfile: (PublicProfile) -> Unit,
    onOpenComposeVideo: () -> Unit,
    pendingCoinRef: String? = null,
    onClearPendingCoinRef: () -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var activeStreamId by remember { mutableStateOf<String?>(null) }

    // Shared Live Coins & Gifts state (catalog, wallet, Paystack recharge)
    var giftCatalog by remember { mutableStateOf<List<LiveGiftItem>>(emptyList()) }
    var rechargePacks by remember { mutableStateOf<List<CoinRechargePack>>(emptyList()) }
    var coinValueNgn by remember { mutableIntStateOf(10) }
    var creatorSharePercent by remember { mutableIntStateOf(80) }
    var coinPaymentMode by remember { mutableStateOf("unconfigured") }
    var coinWallet by remember { mutableStateOf(LiveCoinWallet()) }
    var coinRecharges by remember { mutableStateOf<List<LiveCoinRechargeRecord>>(emptyList()) }
    var coinPayouts by remember { mutableStateOf<List<LiveGiftPayoutRecord>>(emptyList()) }
    var minBankPayoutNgn by remember { mutableIntStateOf(500) }
    var rechargeSheetOpen by remember { mutableStateOf(false) }
    var coinSheetInitialTab by remember { mutableStateOf("recharge") }
    var rechargeBusy by remember { mutableStateOf(false) }
    var coinError by remember { mutableStateOf<String?>(null) }
    var coinInfo by remember { mutableStateOf<String?>(null) }

    val refreshCoinBalance: () -> Unit = {
        scope.launch {
            runCatching { repository.getLiveCoinBalance() }
                .onSuccess { res ->
                    coinWallet = res.wallet
                    coinRecharges = res.recharges
                    coinPayouts = res.payouts
                    minBankPayoutNgn = res.minBankPayoutNgn
                    coinPaymentMode = res.paymentMode
                }
        }
    }

    LaunchedEffect(currentUser.uid) {
        runCatching { repository.getLiveGiftCatalog() }
            .onSuccess { cat ->
                giftCatalog = cat.gifts
                rechargePacks = cat.packs
                coinValueNgn = cat.coinValueNgn
                creatorSharePercent = cat.creatorSharePercent
                coinPaymentMode = cat.paymentMode
            }
        runCatching { repository.getLiveCoinBalance() }
            .onSuccess { res ->
                coinWallet = res.wallet
                coinRecharges = res.recharges
                coinPayouts = res.payouts
                minBankPayoutNgn = res.minBankPayoutNgn
                coinPaymentMode = res.paymentMode
            }
    }

    val convertEarningsAction: (Int) -> Unit = { amountNgn ->
        scope.launch {
            rechargeBusy = true
            coinError = null
            coinInfo = null
            runCatching { repository.convertGiftEarningsToCoins(amountNgn) }
                .onSuccess { res ->
                    if (res.ok) {
                        res.wallet?.let { coinWallet = it }
                        coinInfo = "Converted ${formatNgnInt(res.convertedNgn)} into +${formatCount(res.creditedCoins)} Live Coins!"
                        refreshCoinBalance()
                    } else {
                        coinError = res.error ?: "Could not convert gift earnings right now."
                    }
                }
                .onFailure { err ->
                    coinError = err.localizedMessage ?: "Network error while converting gift earnings."
                }
            rechargeBusy = false
        }
    }

    val withdrawEarningsAction: (Int, String, String, String, String) -> Unit =
        { amountNgn, bankCode, bankName, accountNumber, accountName ->
            scope.launch {
                rechargeBusy = true
                coinError = null
                coinInfo = null
                runCatching {
                    repository.withdrawGiftEarningsToBank(
                        amountNgn = amountNgn,
                        bankCode = bankCode,
                        bankName = bankName,
                        accountNumber = accountNumber,
                        accountName = accountName
                    )
                }.onSuccess { res ->
                    res.wallet?.let { coinWallet = it }
                    if (res.ok) {
                        coinInfo = if (res.payout?.status == "completed") {
                            "${formatNgnInt(amountNgn.toDouble())} sent to ${res.payout.accountName} ($bankName)!"
                        } else {
                            "Withdrawal of ${formatNgnInt(amountNgn.toDouble())} to $bankName is processing."
                        }
                        refreshCoinBalance()
                    } else {
                        coinError = res.error ?: "Could not initiate bank withdrawal right now."
                        refreshCoinBalance()
                    }
                }.onFailure { err ->
                    coinError = err.localizedMessage ?: "Network error while submitting withdrawal."
                }
                rechargeBusy = false
            }
        }

    val verifyCoinRefAction: (String) -> Unit = { rawRef ->
        val clean = rawRef.trim()
        if (clean.isNotEmpty()) {
            scope.launch {
                rechargeBusy = true
                coinError = null
                coinInfo = null
                runCatching { repository.verifyCoinRecharge(clean) }
                    .onSuccess { res ->
                        if (res.ok) {
                            coinWallet = res.wallet
                            coinInfo = if (res.alreadyCredited) {
                                "${formatCount(res.creditedCoins)} coins were already credited to your balance."
                            } else {
                                "Recharge successful! +${formatCount(res.creditedCoins)} coins added to your Live balance."
                            }
                            refreshCoinBalance()
                        } else {
                            coinError = res.error ?: "Unable to verify this coin recharge reference."
                        }
                    }
                    .onFailure { err ->
                        coinError = err.localizedMessage ?: "Unable to verify coin recharge right now."
                    }
                rechargeBusy = false
            }
        }
    }

    val startCoinRechargeAction: (String) -> Unit = { packId ->
        scope.launch {
            rechargeBusy = true
            coinError = null
            coinInfo = null
            runCatching { repository.initializeCoinRecharge(packId) }
                .onSuccess { init ->
                    val parsed = runCatching { Uri.parse(init.authorizationUrl) }.getOrNull()
                    if (parsed?.scheme?.equals("https", ignoreCase = true) == true &&
                        !parsed.host.isNullOrBlank()
                    ) {
                        coinInfo = "Complete payment in Paystack for ${formatCount(init.coins)} coins..."
                        CustomTabsIntent.Builder().build().launchUrl(context, parsed)
                    } else {
                        coinError = "Blocked unsafe Paystack checkout URL."
                    }
                }
                .onFailure { err ->
                    coinError = err.localizedMessage ?: "Could not start Paystack coin recharge."
                }
            rechargeBusy = false
        }
    }

    LaunchedEffect(pendingCoinRef) {
        val ref = pendingCoinRef?.trim()
        if (!ref.isNullOrBlank()) {
            onClearPendingCoinRef()
            coinSheetInitialTab = "recharge"
            rechargeSheetOpen = true
            verifyCoinRefAction(ref)
        }
    }

    val visibleStreams = remember(liveStreams, blockedUids) {
        liveStreams.filter { it.hostUid !in blockedUids }
    }
    val activeStream = remember(visibleStreams, activeStreamId) {
        visibleStreams.firstOrNull { it.id == activeStreamId }
    }

    if (activeStream != null) {
        LiveRoomView(
            stream = activeStream,
            currentUser = currentUser,
            profiles = profiles,
            followingIds = followingIds,
            repository = repository,
            giftCatalog = giftCatalog,
            coinWallet = coinWallet,
            coinValueNgn = coinValueNgn,
            creatorSharePercent = creatorSharePercent,
            onWalletUpdated = { coinWallet = it },
            onRefreshBalance = refreshCoinBalance,
            onOpenRecharge = {
                coinError = null
                coinSheetInitialTab = "recharge"
                rechargeSheetOpen = true
            },
            onBack = { activeStreamId = null },
            onUpdateLiveLayout = onUpdateLiveLayout,
            onEndLive = onEndLive,
            onJoinViewer = onJoinViewer,
            onLeaveViewer = onLeaveViewer,
            onLikeLive = onLikeLive,
            onSendLiveComment = onSendLiveComment,
            onToggleFollow = onToggleFollow,
            onOpenSendMoney = onOpenSendMoney,
            onViewProfile = onViewProfile
        )
        if (rechargeSheetOpen) {
            CoinRechargeSheet(
                packs = rechargePacks,
                wallet = coinWallet,
                recharges = coinRecharges,
                payouts = coinPayouts,
                minBankPayoutNgn = minBankPayoutNgn,
                initialTab = coinSheetInitialTab,
                coinValueNgn = coinValueNgn,
                creatorSharePercent = creatorSharePercent,
                paymentMode = coinPaymentMode,
                busy = rechargeBusy,
                errorText = coinError,
                infoText = coinInfo,
                onDismiss = { rechargeSheetOpen = false },
                onSelectPack = startCoinRechargeAction,
                onVerifyRef = verifyCoinRefAction,
                onRefresh = refreshCoinBalance,
                onConvertEarnings = convertEarningsAction,
                onWithdrawEarnings = withdrawEarningsAction,
                onLoadBanks = { repository.getNigerianBanks() },
                onResolveBank = { acct, code, name ->
                    runCatching { repository.resolveBankAccount(acct, code, name).accountName }
                },
                onLoadLeaderboard = { range -> repository.getLiveGiftLeaderboard(range) },
                onOpenWallet = onOpenWallet
            )
        }
        return
    }

    val eligibility = remember(currentUser.followersCount, currentUser.createdAt, userEmail, userEmailVerified) {
        Validation.getLiveEligibility(currentUser.followersCount, currentUser.createdAt, userEmail, userEmailVerified)
    }
    val isEligible = eligibility.isEligible

    var titleDraft by remember { mutableStateOf("") }
    var selectedTopic by remember { mutableStateOf("General") }
    var selectedLayout by remember { mutableStateOf("solo") }
    var gameTitleDraft by remember { mutableStateOf("") }
    var starting by remember { mutableStateOf(false) }
    var studioError by remember { mutableStateOf<String?>(null) }

    var camGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }
    var micGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        )
    }
    var studioUseFrontCam by remember { mutableStateOf(true) }
    val studioLifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(studioLifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                camGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                micGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            }
        }
        studioLifecycleOwner.lifecycle.addObserver(observer)
        onDispose { studioLifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val isScreenCapturing by ScreenCaptureService.isCapturing.collectAsState()
    val captureError by ScreenCaptureService.errorMessage.collectAsState()

    val mediaPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        camGranted = results[Manifest.permission.CAMERA] ?: (
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
        micGranted = results[Manifest.permission.RECORD_AUDIO] ?: (
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        )
        if (!camGranted && !micGranted) {
            studioError = "Camera and Microphone permissions are required to broadcast live."
        } else {
            studioError = null
        }
    }

    val screenCaptureLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            ScreenCaptureService.start(context, result.resultCode, result.data!!)
            if (selectedLayout == "solo") selectedLayout = "game_pip"
            if (selectedTopic == "General") selectedTopic = "Sports & Gaming"
            studioError = null
        } else {
            studioError = "Screen / Video Game broadcast permission was declined."
        }
    }

    val activeNow = remember(visibleStreams) { visibleStreams.filter { it.status == "live" } }
    val recentEnded = remember(visibleStreams) { visibleStreams.filter { it.status == "ended" }.take(8) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item(key = "live_header") {
            JnCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Rose50),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Default.Sensors, contentDescription = null, tint = Rose600, modifier = Modifier.size(20.dp))
                        }
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text("JN Live Studio", fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = Slate900)
                            Text(
                                "Multi-window camera + video game broadcasting",
                                fontSize = 11.sp,
                                color = Slate500
                            )
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = if (activeNow.isNotEmpty()) Rose50 else Slate100
                    ) {
                        Text(
                            text = "${activeNow.size} Live",
                            color = if (activeNow.isNotEmpty()) Rose600 else Slate700,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                        )
                    }
                }
                Spacer(modifier = Modifier.height(12.dp))
                HorizontalDivider(color = Slate100)
                Spacer(modifier = Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column {
                            Text("Coin Balance", fontSize = 10.sp, color = Slate500)
                            Text(
                                text = "${formatCount(coinWallet.coins)} coins",
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 13.sp,
                                color = Slate900
                            )
                        }
                        Column {
                            Text("Gift Earnings", fontSize = 10.sp, color = Slate500)
                            Text(
                                text = formatNgnInt(coinWallet.earnedNgn),
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 13.sp,
                                color = Emerald700
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Button(
                            onClick = {
                                coinError = null
                                coinSheetInitialTab = "recharge"
                                rechargeSheetOpen = true
                            },
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFFBBF24), contentColor = Slate900)
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(3.dp))
                            Text("Recharge", fontWeight = FontWeight.ExtraBold, fontSize = 11.sp)
                        }
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            coinError = null
                            coinSheetInitialTab = "cashout"
                            rechargeSheetOpen = true
                        },
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Cash Out Earnings", fontWeight = FontWeight.Bold, fontSize = 11.sp, color = Emerald700)
                    }
                    OutlinedButton(
                        onClick = {
                            coinError = null
                            coinSheetInitialTab = "leaderboard"
                            rechargeSheetOpen = true
                        },
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.EmojiEvents, contentDescription = null, tint = Amber500, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Leaderboard", fontWeight = FontWeight.Bold, fontSize = 11.sp, color = Slate900)
                    }
                }
                if (!coinInfo.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(coinInfo!!, fontSize = 11.sp, color = Emerald700, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        item(key = "live_studio_or_gate") {
            JnCard {
                if (isEligible) {
                    val unlockReason = when {
                        eligibility.ownerBypass ->
                            "Owner Live Access Verified · Instant Go Live"
                        eligibility.eligibleByFollowers && eligibility.eligibleByAge ->
                            "2,000+ Followers & 7+ Months Verified · Ready to Go Live"
                        eligibility.eligibleByFollowers ->
                            "2,000+ Followers Verified · Ready to Go Live"
                        else ->
                            "Account Age ${eligibility.accountAgeDays} Days (7+ Months) · Ready to Go Live"
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Emerald600, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = unlockReason,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = Emerald700
                        )
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = titleDraft,
                        onValueChange = {
                            titleDraft = it.take(Validation.LIVE_TITLE_MAX)
                            studioError = null
                        },
                        label = { Text("Live Stream Title") },
                        placeholder = { Text("What are you streaming or playing today?") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = gameTitleDraft,
                        onValueChange = {
                            gameTitleDraft = it.take(Validation.LIVE_GAME_TITLE_MAX)
                        },
                        label = { Text("Game / Broadcast Label (optional)") },
                        placeholder = { Text("e.g. Call of Duty Mobile, FIFA, Studio Set") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Topic", fontWeight = FontWeight.SemiBold, fontSize = 12.sp, color = Slate700)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Validation.LIVE_TOPICS.forEach { topic ->
                            FilterChip(
                                selected = selectedTopic == topic,
                                onClick = { selectedTopic = topic },
                                label = { Text(topic, fontSize = 12.sp) }
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    Text("Multi-Window Layout", fontWeight = FontWeight.SemiBold, fontSize = 12.sp, color = Slate700)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Validation.LIVE_LAYOUT_OPTIONS.forEach { opt ->
                            FilterChip(
                                selected = selectedLayout == opt.id,
                                onClick = { selectedLayout = opt.id },
                                leadingIcon = {
                                    val icon = when (opt.id) {
                                        "game_pip" -> Icons.Default.PictureInPictureAlt
                                        "multi_grid" -> Icons.Default.GridView
                                        "split" -> Icons.Default.ScreenShare
                                        else -> Icons.Default.Videocam
                                    }
                                    Icon(icon, contentDescription = null, modifier = Modifier.size(15.dp))
                                },
                                label = { Text(opt.label, fontSize = 12.sp) }
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Slate100,
                        border = BorderStroke(1.dp, Slate200),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = "Device Permissions Needed to Go Live",
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                                color = Slate900
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Grant Camera, Microphone, and optional Screen / Video Game Broadcast access.",
                                fontSize = 11.sp,
                                color = Slate500
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    onClick = {
                                        val reqs = mutableListOf(
                                            Manifest.permission.CAMERA,
                                            Manifest.permission.RECORD_AUDIO
                                        )
                                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                            reqs.add(Manifest.permission.POST_NOTIFICATIONS)
                                        }
                                        mediaPermissionLauncher.launch(reqs.toTypedArray())
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        imageVector = if (camGranted && micGranted) Icons.Default.CheckCircle else Icons.Default.Videocam,
                                        contentDescription = null,
                                        tint = if (camGranted && micGranted) Emerald600 else Slate700,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(
                                        text = if (camGranted && micGranted) "Cam & Mic Ready" else "Allow Cam + Mic",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (camGranted && micGranted) Emerald700 else Slate900
                                    )
                                }

                                OutlinedButton(
                                    onClick = {
                                        if (isScreenCapturing) {
                                            ScreenCaptureService.stop(context)
                                        } else {
                                            val mgr = context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                                            screenCaptureLauncher.launch(mgr.createScreenCaptureIntent())
                                        }
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        imageVector = if (isScreenCapturing) Icons.Default.StopScreenShare else Icons.Default.SportsEsports,
                                        contentDescription = null,
                                        tint = if (isScreenCapturing) Rose600 else Slate700,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(
                                        text = if (isScreenCapturing) "Stop Game Screen" else "Share Game Screen",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (isScreenCapturing) Rose600 else Slate900
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                PermissionBadge("Cam", camGranted)
                                PermissionBadge("Mic", micGranted)
                                PermissionBadge("Game Screen", isScreenCapturing)
                            }
                        }
                    }

                    if (camGranted) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(16f / 9f)
                                .clip(RoundedCornerShape(14.dp))
                                .background(Color(0xFF090D16))
                        ) {
                            CameraPreviewCaptureTile(
                                useFrontCamera = studioUseFrontCam,
                                enableStreamCapture = false,
                                onFrameEncoded = {}
                            )
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = Color.Black.copy(alpha = 0.62f),
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .padding(8.dp)
                            ) {
                                Text(
                                    text = "Camera Preview · Ready",
                                    color = Color.White,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                )
                            }
                            Surface(
                                shape = CircleShape,
                                color = Color.Black.copy(alpha = 0.62f),
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(8.dp)
                                    .clickable { studioUseFrontCam = !studioUseFrontCam }
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Cameraswitch,
                                    contentDescription = "Flip camera",
                                    tint = Color.White,
                                    modifier = Modifier
                                        .padding(7.dp)
                                        .size(16.dp)
                                )
                            }
                        }
                    }

                    val shownErr = studioError ?: captureError
                    if (!shownErr.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(shownErr, color = Rose600, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    JnPrimaryButton(
                        text = if (starting) "Starting Live Studio..." else "Go Live Now",
                        containerColor = Rose600,
                        enabled = !starting,
                        onClick = {
                            if (titleDraft.trim().length < Validation.LIVE_TITLE_MIN) {
                                studioError = "Enter a live title (at least ${Validation.LIVE_TITLE_MIN} characters)."
                                return@JnPrimaryButton
                            }
                            if (!camGranted && !isScreenCapturing) {
                                val reqs = mutableListOf(
                                    Manifest.permission.CAMERA,
                                    Manifest.permission.RECORD_AUDIO
                                )
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                    reqs.add(Manifest.permission.POST_NOTIFICATIONS)
                                }
                                mediaPermissionLauncher.launch(reqs.toTypedArray())
                                studioError = "Allow Camera & Microphone (or Share Game Screen) to start your broadcast."
                                return@JnPrimaryButton
                            }
                            val source = when {
                                isScreenCapturing && camGranted -> "camera_plus_game"
                                isScreenCapturing -> "game_screen"
                                else -> "camera"
                            }
                            starting = true
                            studioError = null
                            scope.launch {
                                runCatching {
                                    onStartLive(
                                        titleDraft,
                                        selectedTopic,
                                        selectedLayout,
                                        source,
                                        gameTitleDraft
                                    )
                                }.onSuccess { createdId ->
                                    titleDraft = ""
                                    activeStreamId = createdId
                                }.onFailure { err ->
                                    studioError = err.localizedMessage ?: "Unable to start live broadcast."
                                }
                                starting = false
                            }
                        }
                    )
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Slate100),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Default.Lock, contentDescription = null, tint = Slate700, modifier = Modifier.size(18.dp))
                        }
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Host Live Unlocks at 2,000 Followers or 7 Months",
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                color = Slate900
                            )
                            Text(
                                text = "Unlock by reaching either goal below. You can watch, chat, and tip in all live rooms anytime.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Followers / Friends: ${eligibility.followersCount} / 2,000",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Slate700,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = "${eligibility.followersRemaining} left",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Emerald700,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    LinearProgressIndicator(
                        progress = { eligibility.followersProgress },
                        color = Emerald600,
                        trackColor = Slate200,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(RoundedCornerShape(999.dp))
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Account Age: ${eligibility.accountAgeDays} / 210 days (7 mo)",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Slate700,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = "${eligibility.daysRemaining}d left",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Emerald700,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    LinearProgressIndicator(
                        progress = { eligibility.ageProgress },
                        color = Emerald600,
                        trackColor = Slate200,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(RoundedCornerShape(999.dp))
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    OutlinedButton(
                        onClick = onOpenComposeVideo,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.Movie, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Post a Reel to Grow Followers", color = Emerald700, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                    }
                }
            }
        }

        item(key = "live_now_title") {
            Text(
                text = "Live Now",
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                color = Slate900,
                modifier = Modifier.padding(horizontal = 4.dp)
            )
        }

        if (activeNow.isEmpty()) {
            item(key = "empty_live") {
                JnCard {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(Icons.Default.Videocam, contentDescription = null, tint = Slate500, modifier = Modifier.size(30.dp))
                        Spacer(modifier = Modifier.height(8.dp))
                        Text("No broadcasts live right now", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate900)
                        Spacer(modifier = Modifier.height(3.dp))
                        Text(
                            text = "When creators with 2,000+ followers or 7+ month accounts go live, you can join and watch here.",
                            fontSize = 12.sp,
                            color = Slate500
                        )
                    }
                }
            }
        } else {
            items(activeNow, key = { it.id }) { stream ->
                val isHost = stream.hostUid == currentUser.uid
                Surface(
                    shape = RoundedCornerShape(22.dp),
                    color = Slate900,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { activeStreamId = stream.id }
                ) {
                    Column(
                        modifier = Modifier
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(Color(0xFF1E293B), Slate900)
                                )
                            )
                            .padding(16.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Surface(shape = RoundedCornerShape(8.dp), color = Rose600) {
                                    Text(
                                        text = "LIVE",
                                        color = Color.White,
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 11.sp,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                                Surface(shape = RoundedCornerShape(8.dp), color = Color.White.copy(alpha = 0.14f)) {
                                    Text(
                                        text = stream.topic,
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                                if (stream.layoutMode != "solo") {
                                    Surface(shape = RoundedCornerShape(8.dp), color = Emerald600.copy(alpha = 0.35f)) {
                                        Text(
                                            text = layoutShortLabel(stream.layoutMode),
                                            color = Emerald50,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                                        )
                                    }
                                }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Visibility, contentDescription = null, tint = Color.White.copy(alpha = 0.85f), modifier = Modifier.size(14.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = "${stream.viewerCount}",
                                    color = Color.White,
                                    fontSize = 12.sp,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = stream.title,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (stream.gameTitle.isNotBlank()) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Playing: ${stream.gameTitle}",
                                color = Emerald50,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }
                        Spacer(modifier = Modifier.height(12.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                                UserAvatar(avatarUrl = stream.hostAvatar, name = stream.hostName, size = 34.dp)
                                Spacer(modifier = Modifier.width(8.dp))
                                Column {
                                    Text(stream.hostName, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text("@${stream.hostHandle}", color = Color.White.copy(alpha = 0.7f), fontSize = 11.sp)
                                }
                            }
                            Button(
                                onClick = { activeStreamId = stream.id },
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = if (isHost) Emerald600 else Color.White,
                                    contentColor = if (isHost) Color.White else Slate900
                                )
                            ) {
                                Text(
                                    text = if (isHost) "Open Studio" else "Watch",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }
                }
            }
        }

        if (recentEnded.isNotEmpty()) {
            item(key = "recent_live_title") {
                Text(
                    text = "Recent Broadcasts",
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    color = Slate900,
                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)
                )
            }
            items(recentEnded, key = { it.id }) { ended ->
                JnCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            UserAvatar(avatarUrl = ended.hostAvatar, name = ended.hostName, size = 36.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Text(ended.title, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Slate900, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    text = "@${ended.hostHandle} · ${ended.topic} · ${Validation.formatRelativeTime(ended.startedAt)}",
                                    fontSize = 11.sp,
                                    color = Slate500
                                )
                            }
                        }
                        Surface(shape = RoundedCornerShape(8.dp), color = Slate100) {
                            Text(
                                text = "Ended",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Slate500,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }
                }
            }
        }
    }

    if (rechargeSheetOpen) {
        CoinRechargeSheet(
            packs = rechargePacks,
            wallet = coinWallet,
            recharges = coinRecharges,
            payouts = coinPayouts,
            minBankPayoutNgn = minBankPayoutNgn,
            initialTab = coinSheetInitialTab,
            coinValueNgn = coinValueNgn,
            creatorSharePercent = creatorSharePercent,
            paymentMode = coinPaymentMode,
            busy = rechargeBusy,
            errorText = coinError,
            infoText = coinInfo,
            onDismiss = { rechargeSheetOpen = false },
            onSelectPack = startCoinRechargeAction,
            onVerifyRef = verifyCoinRefAction,
            onRefresh = refreshCoinBalance,
            onConvertEarnings = convertEarningsAction,
            onWithdrawEarnings = withdrawEarningsAction,
            onLoadBanks = { repository.getNigerianBanks() },
            onResolveBank = { acct, code, name ->
                runCatching { repository.resolveBankAccount(acct, code, name).accountName }
            },
            onLoadLeaderboard = { range -> repository.getLiveGiftLeaderboard(range) },
            onOpenWallet = onOpenWallet
        )
    }
}

@Composable
private fun PermissionBadge(label: String, granted: Boolean) {
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = if (granted) Emerald50 else Color.White
    ) {
        Text(
            text = "$label: ${if (granted) "Allowed" else "Off"}",
            color = if (granted) Emerald700 else Slate500,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
        )
    }
}

private fun layoutShortLabel(mode: String): String = when (mode) {
    "split" -> "Split View"
    "game_pip" -> "Game + PiP"
    "multi_grid" -> "Multi Grid"
    else -> "Solo"
}

@Composable
private fun LiveRoomView(
    stream: LiveStream,
    currentUser: PublicProfile,
    profiles: List<PublicProfile>,
    followingIds: Set<String>,
    repository: JnRepository,
    giftCatalog: List<LiveGiftItem>,
    coinWallet: LiveCoinWallet,
    coinValueNgn: Int,
    creatorSharePercent: Int,
    onWalletUpdated: (LiveCoinWallet) -> Unit,
    onRefreshBalance: () -> Unit,
    onOpenRecharge: () -> Unit,
    onBack: () -> Unit,
    onUpdateLiveLayout: suspend (streamId: String, layoutMode: String, broadcastSource: String, gameTitle: String) -> Unit,
    onEndLive: suspend (streamId: String) -> Unit,
    onJoinViewer: suspend (streamId: String) -> Unit,
    onLeaveViewer: suspend (streamId: String) -> Unit,
    onLikeLive: suspend (streamId: String) -> Unit,
    onSendLiveComment: suspend (streamId: String, text: String, kind: String, tipAmount: Double) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit,
    onViewProfile: (PublicProfile) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isHost = stream.hostUid == currentUser.uid
    val isLive = stream.status == "live"
    val comments by remember(stream.id) { repository.observeLiveComments(stream.id) }
        .collectAsState(initial = emptyList())
    val hostProfile = remember(profiles, stream) {
        profiles.firstOrNull { it.uid == stream.hostUid } ?: PublicProfile(
            uid = stream.hostUid,
            handle = stream.hostHandle,
            displayName = stream.hostName,
            avatarUrl = stream.hostAvatar
        )
    }
    val isFollowing = stream.hostUid in followingIds

    var chatDraft by remember { mutableStateOf("") }
    var ending by remember { mutableStateOf(false) }
    val chatListState = rememberLazyListState()

    var giftDrawerOpen by remember { mutableStateOf(false) }
    var sendingGift by remember { mutableStateOf(false) }
    var giftError by remember { mutableStateOf<String?>(null) }
    var giftNotice by remember { mutableStateOf<String?>(null) }
    var streamGiftSummary by remember(stream.id) { mutableStateOf<LiveStreamGiftSummary?>(null) }
    var activeGiftBanner by remember { mutableStateOf<SentLiveGiftEvent?>(null) }

    val socketManager = remember(stream.id) { LiveRoomSocketManager() }
    val wsConnected by socketManager.wsConnected.collectAsState()
    val remoteCamBitmap by socketManager.remoteCamBitmap.collectAsState()
    val remoteGameBitmap by socketManager.remoteGameBitmap.collectAsState()
    val remoteGuestBitmap by socketManager.remoteGuestBitmap.collectAsState()
    val guestName by socketManager.guestName.collectAsState()
    val wsLayoutMode by socketManager.layoutMode.collectAsState()
    val wsGameTitle by socketManager.gameTitle.collectAsState()
    val wsViewerCount by socketManager.viewerCount.collectAsState()
    val reactionBurst by socketManager.reactionBurst.collectAsState()
    val incomingGiftEvent by socketManager.giftEvent.collectAsState()

    LaunchedEffect(stream.id) {
        runCatching { repository.getLiveStreamGiftSummary(stream.id) }
            .onSuccess { streamGiftSummary = it }
    }

    LaunchedEffect(incomingGiftEvent?.nonce) {
        val ev = incomingGiftEvent ?: return@LaunchedEffect
        activeGiftBanner = ev.gift
        runCatching { repository.getLiveStreamGiftSummary(stream.id) }
            .onSuccess { streamGiftSummary = it }
        if (isHost) {
            onRefreshBalance()
        }
        delay(3600L)
        if (activeGiftBanner?.id == ev.gift.id) {
            activeGiftBanner = null
        }
    }

    LaunchedEffect(giftNotice) {
        if (!giftNotice.isNullOrBlank()) {
            delay(3200L)
            giftNotice = null
        }
    }

    val isScreenCapturing by ScreenCaptureService.isCapturing.collectAsState()
    val localGameBitmap by ScreenCaptureService.latestPreview.collectAsState()
    val localGameDataUrl by ScreenCaptureService.latestFrameDataUrl.collectAsState()

    var camGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }
    var micGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        )
    }
    var localVideoEnabled by remember(stream.id) { mutableStateOf(camGranted) }
    var localAudioEnabled by remember(stream.id) { mutableStateOf(micGranted) }
    var useFrontCamera by remember { mutableStateOf(true) }
    var currentLayout by remember(stream.id) { mutableStateOf(stream.layoutMode.ifBlank { "solo" }) }
    var currentGameTitle by remember(stream.id) { mutableStateOf(stream.gameTitle) }
    var guestCamActive by remember(stream.id) { mutableStateOf(false) }
    var stageError by remember { mutableStateOf<String?>(null) }

    val roomLifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(roomLifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                val c = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                val m = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                if (c != camGranted) {
                    camGranted = c
                    if (c) localVideoEnabled = true
                }
                if (m != micGranted) {
                    micGranted = m
                    if (m) localAudioEnabled = true
                }
            }
        }
        roomLifecycleOwner.lifecycle.addObserver(observer)
        onDispose { roomLifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val mediaPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val c = results[Manifest.permission.CAMERA] ?: (
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
        val m = results[Manifest.permission.RECORD_AUDIO] ?: (
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        )
        camGranted = c
        micGranted = m
        localVideoEnabled = c
        localAudioEnabled = m
        socketManager.sendHostMediaState(localVideoEnabled, localAudioEnabled)
    }

    LaunchedEffect(stream.id, isHost, isLive) {
        if (isHost && isLive && (!camGranted || !micGranted)) {
            val reqs = mutableListOf(
                Manifest.permission.CAMERA,
                Manifest.permission.RECORD_AUDIO
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                reqs.add(Manifest.permission.POST_NOTIFICATIONS)
            }
            mediaPermissionLauncher.launch(reqs.toTypedArray())
        }
    }

    val screenCaptureLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            ScreenCaptureService.start(context, result.resultCode, result.data!!)
            val nextLayout = if (currentLayout == "solo") "game_pip" else currentLayout
            currentLayout = nextLayout
            val nextSrc = if (localVideoEnabled) "camera_plus_game" else "game_screen"
            socketManager.sendHostLayout(nextLayout, nextSrc, currentGameTitle)
            scope.launch {
                onUpdateLiveLayout(stream.id, nextLayout, nextSrc, currentGameTitle)
            }
            stageError = null
        } else {
            stageError = "Screen / Video Game permission was declined."
        }
    }

    // Connect LiveRoomSocketManager cleanly
    LaunchedEffect(stream.id, isHost, isLive) {
        if (!isLive) return@LaunchedEffect
        val token = runCatching { repository.freshIdToken(false) }.getOrNull() ?: return@LaunchedEffect
        val initSource = when {
            isScreenCapturing && localVideoEnabled -> "camera_plus_game"
            isScreenCapturing -> "game_screen"
            else -> stream.broadcastSource.ifBlank { "camera" }
        }
        socketManager.connect(
            streamId = stream.id,
            role = if (isHost) "host" else "viewer",
            idToken = token,
            displayName = currentUser.displayName,
            videoEnabled = localVideoEnabled,
            audioEnabled = localAudioEnabled,
            initialLayoutMode = currentLayout,
            initialBroadcastSource = initSource,
            initialGameTitle = currentGameTitle
        )
    }

    // Stream game/screen snapshots to viewers via /ws/live
    LaunchedEffect(isHost, isLive, wsConnected, localGameDataUrl) {
        val data = localGameDataUrl
        if (isHost && isLive && wsConnected && !data.isNullOrBlank()) {
            socketManager.sendLiveFrame("game", data, currentUser.displayName)
        }
    }

    DisposableEffect(stream.id, isHost, isLive) {
        if (!isHost && isLive) {
            scope.launch { onJoinViewer(stream.id) }
        }
        onDispose {
            if (!isHost) {
                scope.launch { onLeaveViewer(stream.id) }
            }
            if (isHost) {
                ScreenCaptureService.stop(context)
            }
            socketManager.release()
        }
    }

    LaunchedEffect(comments.size) {
        if (comments.isNotEmpty()) {
            chatListState.animateScrollToItem(comments.size - 1)
        }
    }

    val effectiveLayout = if (isHost) currentLayout else wsLayoutMode.ifBlank { stream.layoutMode }
    val effectiveGameTitle = if (isHost) currentGameTitle else wsGameTitle.ifBlank { stream.gameTitle }
    val displayViewerCount = stream.viewerCount.coerceAtLeast(wsViewerCount.toLong())

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .imePadding()
    ) {
        // Multi-Window Live Broadcast Header + Stage
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(Slate900)
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    IconButton(onClick = onBack, modifier = Modifier.size(34.dp)) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Color.White)
                    }
                    Spacer(modifier = Modifier.width(6.dp))
                    UserAvatar(
                        avatarUrl = stream.hostAvatar,
                        name = stream.hostName,
                        size = 34.dp,
                        modifier = Modifier.clickable { onViewProfile(hostProfile) }
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Column {
                        Text(
                            text = stream.title,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "@${stream.hostHandle} · ${displayViewerCount} watching · ${if (wsConnected) "Synced" else "Connecting"}",
                            color = Color.White.copy(alpha = 0.72f),
                            fontSize = 10.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = Color(0xFFFBBF24).copy(alpha = 0.2f),
                        border = BorderStroke(1.dp, Color(0xFFFBBF24).copy(alpha = 0.45f)),
                        modifier = Modifier.clickable { onOpenRecharge() }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.MonetizationOn, contentDescription = "Coins", tint = Color(0xFFFCD34D), modifier = Modifier.size(13.dp))
                            Spacer(modifier = Modifier.width(3.dp))
                            Text(
                                text = formatCount(coinWallet.coins),
                                color = Color(0xFFFCD34D),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                    if (isHost && isLive) {
                        Button(
                            enabled = !ending,
                            onClick = {
                                ending = true
                                scope.launch {
                                    socketManager.sendHostEnded()
                                    ScreenCaptureService.stop(context)
                                    runCatching { onEndLive(stream.id) }
                                    ending = false
                                    onBack()
                                }
                            },
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Rose600, contentColor = Color.White)
                        ) {
                            Text(if (ending) "Ending..." else "End Live", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    } else if (!isHost) {
                        TextButton(
                            onClick = { onToggleFollow(hostProfile) },
                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                        ) {
                            Text(
                                text = if (isFollowing) "Following" else "Follow",
                                color = if (isFollowing) Color.White.copy(alpha = 0.7f) else Emerald50,
                                fontWeight = FontWeight.Bold,
                                fontSize = 11.sp
                            )
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = Color(0xFFFBBF24),
                            modifier = Modifier.clickable {
                                giftError = null
                                giftDrawerOpen = true
                            }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Default.CardGiftcard, contentDescription = "Send Gift", tint = Slate900, modifier = Modifier.size(13.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Gift", color = Slate900, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // Multi-Window Video Stage
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 10f)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0xFF090D16))
            ) {
                MultiWindowStage(
                    layoutMode = effectiveLayout,
                    isHost = isHost,
                    camGranted = camGranted,
                    localVideoEnabled = localVideoEnabled,
                    useFrontCamera = useFrontCamera,
                    guestCamActive = guestCamActive,
                    isScreenCapturing = isScreenCapturing,
                    localGameBitmap = localGameBitmap,
                    remoteCamBitmap = remoteCamBitmap,
                    remoteGameBitmap = remoteGameBitmap,
                    remoteGuestBitmap = remoteGuestBitmap,
                    hostName = stream.hostName,
                    guestName = guestName,
                    gameTitle = effectiveGameTitle,
                    viewerCount = displayViewerCount,
                    onCameraFrame = { dataUrl ->
                        if (isLive && wsConnected) {
                            val slot = if (isHost) "cam" else "guest"
                            socketManager.sendLiveFrame(slot, dataUrl, currentUser.displayName)
                        }
                    }
                )

                // Top-left Live + Layout badge
                Row(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(8.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Surface(shape = RoundedCornerShape(8.dp), color = if (isLive) Rose600 else Slate700) {
                        Text(
                            text = if (isLive) "LIVE" else "ENDED",
                            color = Color.White,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 10.sp,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                        )
                    }
                    Surface(shape = RoundedCornerShape(8.dp), color = Color.Black.copy(alpha = 0.6f)) {
                        Text(
                            text = layoutShortLabel(effectiveLayout),
                            color = Color.White,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                        )
                    }
                }

                // Server-verified animated gift banner
                LiveGiftBannerOverlay(
                    event = activeGiftBanner,
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .padding(start = 10.dp, bottom = 10.dp, end = 52.dp)
                )

                // Floating Reaction Burst overlay
                reactionBurst?.let { burst ->
                    Surface(
                        shape = CircleShape,
                        color = Color.Black.copy(alpha = 0.55f),
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(10.dp)
                    ) {
                        Text(burst.emoji, fontSize = 22.sp, modifier = Modifier.padding(8.dp))
                    }
                }
            }

            if (isLive) {
                Spacer(modifier = Modifier.height(8.dp))
                if (isHost) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        StageControlChip(
                            label = if (localVideoEnabled) "Cam On" else "Cam Off",
                            icon = if (localVideoEnabled) Icons.Default.Videocam else Icons.Default.VideocamOff,
                            active = localVideoEnabled,
                            onClick = {
                                if (!camGranted) {
                                    mediaPermissionLauncher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                                } else {
                                    localVideoEnabled = !localVideoEnabled
                                    socketManager.sendHostMediaState(localVideoEnabled, localAudioEnabled)
                                }
                            }
                        )
                        StageControlChip(
                            label = if (localAudioEnabled) "Mic On" else "Mic Off",
                            icon = if (localAudioEnabled) Icons.Default.Mic else Icons.Default.MicOff,
                            active = localAudioEnabled,
                            onClick = {
                                if (!micGranted) {
                                    mediaPermissionLauncher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                                } else {
                                    localAudioEnabled = !localAudioEnabled
                                    socketManager.sendHostMediaState(localVideoEnabled, localAudioEnabled)
                                }
                            }
                        )
                        if (camGranted && localVideoEnabled) {
                            StageControlChip(
                                label = "Flip",
                                icon = Icons.Default.Cameraswitch,
                                active = false,
                                onClick = { useFrontCamera = !useFrontCamera }
                            )
                        }
                        StageControlChip(
                            label = if (isScreenCapturing) "Stop Game" else "Game Screen",
                            icon = if (isScreenCapturing) Icons.Default.StopScreenShare else Icons.Default.SportsEsports,
                            active = isScreenCapturing,
                            onClick = {
                                if (isScreenCapturing) {
                                    ScreenCaptureService.stop(context)
                                    val nextSrc = "camera"
                                    socketManager.sendHostLayout(currentLayout, nextSrc, currentGameTitle)
                                    scope.launch { onUpdateLiveLayout(stream.id, currentLayout, nextSrc, currentGameTitle) }
                                } else {
                                    val mgr = context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                                    screenCaptureLauncher.launch(mgr.createScreenCaptureIntent())
                                }
                            }
                        )
                        Validation.LIVE_LAYOUT_OPTIONS.forEach { opt ->
                            StageControlChip(
                                label = layoutShortLabel(opt.id),
                                icon = Icons.Default.GridView,
                                active = currentLayout == opt.id,
                                onClick = {
                                    currentLayout = opt.id
                                    val nextSrc = when {
                                        isScreenCapturing && localVideoEnabled -> "camera_plus_game"
                                        isScreenCapturing -> "game_screen"
                                        else -> "camera"
                                    }
                                    socketManager.sendHostLayout(opt.id, nextSrc, currentGameTitle)
                                    scope.launch { onUpdateLiveLayout(stream.id, opt.id, nextSrc, currentGameTitle) }
                                }
                            )
                        }
                    }
                } else {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        StageControlChip(
                            label = if (guestCamActive) "Leave Co-Host" else "Join Multi-Window",
                            icon = if (guestCamActive) Icons.Default.VideocamOff else Icons.Default.Videocam,
                            active = guestCamActive,
                            onClick = {
                                if (!camGranted) {
                                    mediaPermissionLauncher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                                } else {
                                    guestCamActive = !guestCamActive
                                }
                            }
                        )
                        listOf("❤️", "🔥", "👏", "🎮").forEach { emoji ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = Color.White.copy(alpha = 0.14f),
                                modifier = Modifier.clickable {
                                    socketManager.sendReaction(emoji, currentUser.displayName)
                                    scope.launch { onLikeLive(stream.id) }
                                }
                            ) {
                                Text(emoji, fontSize = 15.sp, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
                            }
                        }
                    }
                }
            }

            if (!stageError.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(6.dp))
                Text(stageError!!, color = Color(0xFFFCA5A5), fontSize = 11.sp)
            }
            if (!giftNotice.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(6.dp))
                Text(giftNotice!!, color = Color(0xFF6EE7B7), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        // Stream Gifts & Top Supporters Bar
        val sum = streamGiftSummary
        if (isHost || (sum != null && sum.totalCoins > 0)) {
            Surface(
                color = Color.White,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.EmojiEvents, contentDescription = null, tint = Amber500, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Column {
                            Text(
                                text = buildString {
                                    append("${formatCount(sum?.totalCoins ?: 0)} coins gifted")
                                    if (isHost && coinWallet.earnedNgn > 0) {
                                        append(" · Earned ${formatNgnInt(coinWallet.earnedNgn)}")
                                    }
                                },
                                fontWeight = FontWeight.Bold,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace,
                                color = Slate900
                            )
                            Text(
                                text = sum?.topGifters?.firstOrNull()?.let {
                                    "Top supporter: ${it.name} (${formatCount(it.coins)}c)"
                                } ?: "Viewers can send gifts inside this live room ($creatorSharePercent% goes to you)",
                                fontSize = 10.sp,
                                color = Slate500,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    TextButton(
                        onClick = { onOpenRecharge() },
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                    ) {
                        Text("Recharge", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Emerald700)
                    }
                }
            }
            HorizontalDivider(color = Slate200)
        }

        // Live Room Chat Stream
        LazyColumn(
            state = chatListState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            contentPadding = PaddingValues(vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (comments.isEmpty()) {
                item(key = "empty_live_chat") {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, Slate200),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = if (isLive) "Live chat is open. Say hello to @${stream.hostHandle}!" else "This live broadcast has ended.",
                            color = Slate500,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(14.dp)
                        )
                    }
                }
            } else {
                items(comments, key = { it.id }) { item ->
                    LiveChatBubble(comment = item)
                }
            }
        }

        HorizontalDivider(color = Slate200)
        if (isLive) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color.White)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = chatDraft,
                    onValueChange = { chatDraft = it.take(Validation.LIVE_COMMENT_MAX) },
                    placeholder = { Text("Join live chat...", fontSize = 13.sp) },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                Spacer(modifier = Modifier.width(8.dp))
                IconButton(
                    onClick = {
                        val text = chatDraft.trim()
                        if (text.isBlank()) return@IconButton
                        chatDraft = ""
                        scope.launch { runCatching { onSendLiveComment(stream.id, text, "chat", 0.0) } }
                    },
                    modifier = Modifier
                        .size(46.dp)
                        .background(Emerald600, CircleShape)
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send live message", tint = Color.White, modifier = Modifier.size(18.dp))
                }
            }
        }
    }

    if (giftDrawerOpen) {
        LiveGiftDrawerSheet(
            hostName = stream.hostName,
            gifts = giftCatalog,
            wallet = coinWallet,
            coinValueNgn = coinValueNgn,
            creatorSharePercent = creatorSharePercent,
            summary = streamGiftSummary,
            sending = sendingGift,
            errorText = giftError,
            onDismiss = { giftDrawerOpen = false },
            onOpenRecharge = {
                giftDrawerOpen = false
                onOpenRecharge()
            },
            onSendGift = { gift, qty ->
                scope.launch {
                    sendingGift = true
                    giftError = null
                    runCatching {
                        repository.sendLiveGift(
                            streamId = stream.id,
                            hostUid = stream.hostUid,
                            hostName = stream.hostName,
                            giftId = gift.id,
                            quantity = qty,
                            sender = currentUser
                        )
                    }.onSuccess { res ->
                        if (res.ok && res.gift != null) {
                            res.wallet?.let(onWalletUpdated)
                            res.summary?.let { streamGiftSummary = it }
                            giftDrawerOpen = false
                            val g = res.gift
                            val qtyLabel = if (g.quantity > 1) "${g.quantity}× " else ""
                            giftNotice = "Sent $qtyLabel${g.giftEmoji} ${g.giftName} to ${stream.hostName}!"
                            runCatching {
                                onSendLiveComment(
                                    stream.id,
                                    "Sent $qtyLabel${g.giftEmoji} ${g.giftName} (${formatCount(g.coinsTotal)} coins)",
                                    "tip",
                                    g.grossNgn.coerceAtMost(1_000_000.0)
                                )
                            }
                        } else if (res.insufficientCoins) {
                            giftDrawerOpen = false
                            onOpenRecharge()
                        } else {
                            giftError = res.error ?: "Could not send gift right now."
                        }
                    }.onFailure { err ->
                        giftError = err.localizedMessage ?: "Network error while sending gift."
                    }
                    sendingGift = false
                }
            },
            onOpenDirectTip = { onOpenSendMoney(hostProfile) }
        )
    }
}

@Composable
private fun StageControlChip(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    active: Boolean,
    onClick: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (active) Emerald600 else Color.White.copy(alpha = 0.14f),
        modifier = Modifier.clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(icon, contentDescription = label, tint = Color.White, modifier = Modifier.size(14.dp))
            Spacer(modifier = Modifier.width(4.dp))
            Text(label, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun MultiWindowStage(
    layoutMode: String,
    isHost: Boolean,
    camGranted: Boolean,
    localVideoEnabled: Boolean,
    useFrontCamera: Boolean,
    guestCamActive: Boolean,
    isScreenCapturing: Boolean,
    localGameBitmap: Bitmap?,
    remoteCamBitmap: Bitmap?,
    remoteGameBitmap: Bitmap?,
    remoteGuestBitmap: Bitmap?,
    hostName: String,
    guestName: String,
    gameTitle: String,
    viewerCount: Long,
    onCameraFrame: (String) -> Unit
) {
    val camContent: @Composable BoxScope.() -> Unit = {
        if (isHost) {
            if (camGranted && localVideoEnabled) {
                CameraPreviewCaptureTile(
                    useFrontCamera = useFrontCamera,
                    onFrameEncoded = onCameraFrame
                )
            } else {
                StagePlaceholderTile(
                    title = hostName,
                    subtitle = if (camGranted) "Camera paused" else "Camera permission off"
                )
            }
        } else {
            if (remoteCamBitmap != null && !remoteCamBitmap.isRecycled) {
                Image(
                    bitmap = remoteCamBitmap.asImageBitmap(),
                    contentDescription = "Host camera",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                StagePlaceholderTile(title = hostName, subtitle = "Waiting for host video...")
            }
        }
    }

    val gameContent: @Composable BoxScope.() -> Unit = {
        val bmp = if (isHost) localGameBitmap else remoteGameBitmap
        if (bmp != null && !bmp.isRecycled) {
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = "Video game broadcast",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            StagePlaceholderTile(
                title = gameTitle.ifBlank { "Game / Screen Window" },
                subtitle = if (isHost) {
                    if (isScreenCapturing) "Capturing screen..." else "Tap Game Screen below"
                } else {
                    "No game screen shared yet"
                }
            )
        }
    }

    val guestContent: @Composable BoxScope.() -> Unit = {
        if (!isHost && guestCamActive && camGranted) {
            CameraPreviewCaptureTile(
                useFrontCamera = true,
                onFrameEncoded = onCameraFrame
            )
        } else if (remoteGuestBitmap != null && !remoteGuestBitmap.isRecycled) {
            Image(
                bitmap = remoteGuestBitmap.asImageBitmap(),
                contentDescription = "Guest camera",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            StagePlaceholderTile(
                title = guestName.ifBlank { "Co-Host Window" },
                subtitle = if (isHost) "$viewerCount viewers in room" else "Tap Join Multi-Window"
            )
        }
    }

    when (layoutMode) {
        "split" -> {
            Row(modifier = Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                Box(modifier = Modifier.weight(1f).fillMaxHeight()) { camContent() }
                Box(modifier = Modifier.weight(1f).fillMaxHeight()) { gameContent() }
            }
        }
        "game_pip" -> {
            Box(modifier = Modifier.fillMaxSize()) {
                gameContent()
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(8.dp)
                        .width(104.dp)
                        .aspectRatio(4f / 3f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.Black)
                ) {
                    camContent()
                }
            }
        }
        "multi_grid" -> {
            Column(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(modifier = Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    Box(modifier = Modifier.weight(1f).fillMaxHeight()) { camContent() }
                    Box(modifier = Modifier.weight(1f).fillMaxHeight()) { gameContent() }
                }
                Row(modifier = Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    Box(modifier = Modifier.weight(1f).fillMaxHeight()) { guestContent() }
                    Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                        StagePlaceholderTile(
                            title = gameTitle.ifBlank { "Live Stage" },
                            subtitle = "$viewerCount active viewer(s)"
                        )
                    }
                }
            }
        }
        else -> {
            Box(modifier = Modifier.fillMaxSize()) {
                if (isHost && isScreenCapturing && !localVideoEnabled) {
                    gameContent()
                } else if (!isHost && remoteCamBitmap == null && remoteGameBitmap != null) {
                    gameContent()
                } else {
                    camContent()
                }
            }
        }
    }
}

@Composable
private fun StagePlaceholderTile(title: String, subtitle: String) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.linearGradient(
                    colors = listOf(Color(0xFF1E293B), Color(0xFF0F172A))
                )
            )
            .padding(10.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = title,
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = subtitle,
                color = Color.White.copy(alpha = 0.68f),
                fontSize = 10.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun CameraPreviewCaptureTile(
    useFrontCamera: Boolean,
    enableStreamCapture: Boolean = true,
    onFrameEncoded: (String) -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentOnFrame by rememberUpdatedState(onFrameEncoded)
    val previewView = remember {
        PreviewView(context).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            scaleType = PreviewView.ScaleType.FILL_CENTER
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
    }
    val analysisExecutor = remember { Executors.newSingleThreadExecutor() }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var retryNonce by remember { mutableIntStateOf(0) }
    var activeFrontLens by remember(useFrontCamera) { mutableStateOf(useFrontCamera) }
    var cameraProviderRef by remember { mutableStateOf<ProcessCameraProvider?>(null) }
    var lastAnalyzerEmitMs by remember { mutableLongStateOf(0L) }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { cameraProviderRef?.unbindAll() }
            analysisExecutor.shutdown()
        }
    }

    LaunchedEffect(useFrontCamera, retryNonce, enableStreamCapture) {
        cameraError = null
        val future = ProcessCameraProvider.getInstance(context)
        future.addListener({
            val cameraProvider = runCatching { future.get() }.getOrElse {
                cameraError = "Unable to initialize camera."
                return@addListener
            }
            cameraProviderRef = cameraProvider
            val preferredSelector = if (useFrontCamera) {
                CameraSelector.DEFAULT_FRONT_CAMERA
            } else {
                CameraSelector.DEFAULT_BACK_CAMERA
            }
            val fallbackSelector = if (useFrontCamera) {
                CameraSelector.DEFAULT_BACK_CAMERA
            } else {
                CameraSelector.DEFAULT_FRONT_CAMERA
            }
            val selector = when {
                runCatching { cameraProvider.hasCamera(preferredSelector) }.getOrDefault(false) -> {
                    activeFrontLens = useFrontCamera
                    preferredSelector
                }
                runCatching { cameraProvider.hasCamera(fallbackSelector) }.getOrDefault(false) -> {
                    activeFrontLens = !useFrontCamera
                    fallbackSelector
                }
                else -> {
                    cameraError = "No camera hardware detected."
                    return@addListener
                }
            }

            val preview = Preview.Builder().build().also {
                it.surfaceProvider = previewView.surfaceProvider
            }

            if (!enableStreamCapture) {
                val bound = runCatching {
                    cameraProvider.unbindAll()
                    cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview)
                }
                if (bound.isFailure) {
                    cameraError = "Camera preview busy or unavailable."
                }
                return@addListener
            }

            val analysis = ImageAnalysis.Builder()
                .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
            analysis.setAnalyzer(analysisExecutor) { proxy ->
                try {
                    val now = System.currentTimeMillis()
                    if (now - lastAnalyzerEmitMs < 260L) return@setAnalyzer
                    val rawBmp = proxy.toBitmap()
                    val rot = proxy.imageInfo.rotationDegrees
                    val rotated = if (rot != 0) {
                        val m = Matrix().apply { postRotate(rot.toFloat()) }
                        Bitmap.createBitmap(rawBmp, 0, 0, rawBmp.width, rawBmp.height, m, true).also {
                            if (it !== rawBmp) rawBmp.recycle()
                        }
                    } else {
                        rawBmp
                    }
                    val dataUrl = encodeLiveBitmapToDataUrl(rotated, mirrorHorizontally = activeFrontLens)
                    if (!rotated.isRecycled) rotated.recycle()
                    if (dataUrl != null) {
                        lastAnalyzerEmitMs = now
                        currentOnFrame(dataUrl)
                    }
                } catch (_: Throwable) {
                    // Fallback loop samples previewView.bitmap if analyzer conversion fails on this device
                } finally {
                    proxy.close()
                }
            }

            val dualBind = runCatching {
                cameraProvider.unbindAll()
                cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview, analysis)
            }
            if (dualBind.isFailure) {
                val previewOnlyBind = runCatching {
                    cameraProvider.unbindAll()
                    cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview)
                }
                if (previewOnlyBind.isFailure) {
                    cameraError = "Camera is in use or unavailable."
                }
            }
        }, ContextCompat.getMainExecutor(context))
    }

    // Resilient TextureView bitmap fallback ensures live broadcast frames reach viewers even on Camera2 HALs
    // that reject concurrent ImageAnalysis binding or proxy.toBitmap().
    LaunchedEffect(enableStreamCapture, activeFrontLens, retryNonce) {
        if (!enableStreamCapture) return@LaunchedEffect
        while (isActive) {
            delay(280L)
            val now = System.currentTimeMillis()
            if (now - lastAnalyzerEmitMs < 550L) continue
            val snap = runCatching { previewView.bitmap }.getOrNull() ?: continue
            val encoded = withContext(Dispatchers.Default) {
                val dataUrl = encodeLiveBitmapToDataUrl(snap, mirrorHorizontally = false)
                if (!snap.isRecycled) snap.recycle()
                dataUrl
            }
            if (encoded != null) {
                currentOnFrame(encoded)
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AndroidView(
            factory = { previewView },
            update = { view ->
                if (view.implementationMode != PreviewView.ImplementationMode.COMPATIBLE) {
                    view.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                }
            },
            modifier = Modifier.fillMaxSize()
        )
        if (!cameraError.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFF0F172A).copy(alpha = 0.88f))
                    .padding(12.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = cameraError!!,
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    TextButton(onClick = { retryNonce += 1 }) {
                        Text("Retry Camera", color = Emerald50, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

private fun encodeLiveBitmapToDataUrl(source: Bitmap, mirrorHorizontally: Boolean): String? {
    if (source.isRecycled || source.width <= 0 || source.height <= 0) return null
    val oriented = if (mirrorHorizontally) {
        val m = Matrix().apply { postScale(-1f, 1f, source.width / 2f, source.height / 2f) }
        Bitmap.createBitmap(source, 0, 0, source.width, source.height, m, true)
    } else {
        source
    }
    val scale = (360f / max(oriented.width, oriented.height).toFloat()).coerceAtMost(1f)
    val scaled = if (scale < 1f) {
        Bitmap.createScaledBitmap(
            oriented,
            (oriented.width * scale).roundToInt().coerceAtLeast(1),
            (oriented.height * scale).roundToInt().coerceAtLeast(1),
            true
        ).also {
            if (oriented !== source && !oriented.isRecycled) oriented.recycle()
        }
    } else {
        oriented
    }
    val baos = ByteArrayOutputStream()
    scaled.compress(Bitmap.CompressFormat.JPEG, 58, baos)
    if (scaled !== source && !scaled.isRecycled) scaled.recycle()
    val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
    return if (b64.length <= 160_000) "data:image/jpeg;base64,$b64" else null
}

@Composable
private fun LiveChatBubble(comment: LiveComment) {
    val isGift = comment.kind == "tip"
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (isGift) Color(0xFFFFFBEB) else Color.White,
        border = BorderStroke(1.dp, if (isGift) Color(0xFFFCD34D) else Slate200),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(10.dp),
            verticalAlignment = Alignment.Top
        ) {
            UserAvatar(avatarUrl = comment.authorAvatar, name = comment.authorName, size = 28.dp)
            Spacer(modifier = Modifier.width(8.dp))
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (isGift) {
                        Icon(Icons.Default.CardGiftcard, contentDescription = null, tint = Color(0xFFD97706), modifier = Modifier.size(13.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                    }
                    Text(
                        text = "${comment.authorName} · @${comment.authorHandle}",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        color = if (isGift) Color(0xFF78350F) else Slate900
                    )
                }
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = comment.text,
                    fontSize = 13.sp,
                    fontWeight = if (isGift) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (isGift) Color(0xFF78350F) else Slate700
                )
            }
        }
    }
}
