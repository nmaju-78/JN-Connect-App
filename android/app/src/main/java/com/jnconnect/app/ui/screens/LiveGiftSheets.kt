package com.jnconnect.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.CardGiftcard
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.jnconnect.app.model.BankOption
import com.jnconnect.app.model.CoinRechargePack
import com.jnconnect.app.model.LiveCoinRechargeRecord
import com.jnconnect.app.model.LiveCoinWallet
import com.jnconnect.app.model.LiveGiftItem
import com.jnconnect.app.model.LiveGiftLeaderboard
import com.jnconnect.app.model.LiveGiftPayoutRecord
import com.jnconnect.app.model.LiveStreamGiftSummary
import com.jnconnect.app.model.SentLiveGiftEvent
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Amber500
import kotlinx.coroutines.launch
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
import java.text.NumberFormat
import java.util.Locale

private val AmberBg = Color(0xFFFFFBEB)
private val AmberBorder = Color(0xFFFDE68A)
private val AmberDark = Color(0xFF92400E)
private val AmberLight = Color(0xFFFCD34D)
private val SkyAccent = Color(0xFF0284C7)
private val IndigoAccent = Color(0xFF4F46E5)

internal fun formatNgnInt(amount: Double): String {
    val nf = NumberFormat.getNumberInstance(Locale.US)
    nf.maximumFractionDigits = 0
    return "₦${nf.format(amount)}"
}

internal fun formatCount(n: Int): String = NumberFormat.getNumberInstance(Locale.US).format(n)

@Composable
fun LiveGiftBannerOverlay(
    event: SentLiveGiftEvent?,
    modifier: Modifier = Modifier
) {
    AnimatedVisibility(
        visible = event != null,
        enter = fadeIn() + slideInHorizontally(initialOffsetX = { -it / 2 }),
        exit = fadeOut() + slideOutHorizontally(targetOffsetX = { -it / 3 }),
        modifier = modifier
    ) {
        if (event != null) {
            val bgBrush = when (event.giftTier) {
                "luxury" -> Brush.horizontalGradient(listOf(Amber500, Rose600, Color(0xFFC026D3)))
                "premium" -> Brush.horizontalGradient(listOf(SkyAccent, IndigoAccent, Emerald600))
                else -> Brush.horizontalGradient(listOf(Color(0xE60F172A), Color(0xCC1E293B)))
            }
            val borderCol = when (event.giftTier) {
                "luxury" -> AmberLight.copy(alpha = 0.85f)
                "premium" -> Color(0xFFBAE6FD).copy(alpha = 0.7f)
                else -> Color.White.copy(alpha = 0.25f)
            }
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = Color.Transparent,
                border = BorderStroke(1.dp, borderCol),
                modifier = Modifier.clip(RoundedCornerShape(16.dp))
            ) {
                Row(
                    modifier = Modifier
                        .background(bgBrush)
                        .padding(start = 6.dp, end = 12.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    UserAvatar(avatarUrl = event.senderAvatar, name = event.senderName, size = 28.dp)
                    Spacer(modifier = Modifier.width(8.dp))
                    Column(modifier = Modifier.padding(end = 8.dp)) {
                        Text(
                            text = event.senderName,
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "sent ${event.giftName} · ${formatCount(event.coinsTotal)} coins",
                            color = Color.White.copy(alpha = 0.92f),
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            maxLines = 1
                        )
                    }
                    Text(event.giftEmoji, fontSize = 24.sp)
                    if (event.quantity > 1) {
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "×${event.quantity}",
                            color = AmberLight,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 14.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveGiftDrawerSheet(
    hostName: String,
    gifts: List<LiveGiftItem>,
    wallet: LiveCoinWallet,
    coinValueNgn: Int,
    creatorSharePercent: Int,
    summary: LiveStreamGiftSummary?,
    sending: Boolean,
    errorText: String?,
    onDismiss: () -> Unit,
    onOpenRecharge: () -> Unit,
    onSendGift: (LiveGiftItem, Int) -> Unit,
    onOpenDirectTip: (() -> Unit)? = null
) {
    var activeTab by remember { mutableStateOf("gifts") }
    var selectedGiftId by remember(gifts) { mutableStateOf(gifts.firstOrNull()?.id ?: "rose") }
    var quantity by remember { mutableIntStateOf(1) }
    val quantities = remember { listOf(1, 3, 5, 10) }

    val selectedGift = gifts.firstOrNull { it.id == selectedGiftId } ?: gifts.firstOrNull()
    val totalCoins = (selectedGift?.coins ?: 0) * quantity
    val totalNgn = totalCoins * coinValueNgn.toDouble()
    val hasEnough = wallet.coins >= totalCoins

    ModalBottomSheet(
        onDismissRequest = { if (!sending) onDismiss() },
        containerColor = Color(0xFF0B1120)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 580.dp)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    Box(
                        modifier = Modifier
                            .size(38.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(Amber500.copy(alpha = 0.2f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Default.CardGiftcard, contentDescription = null, tint = AmberLight, modifier = Modifier.size(20.dp))
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Column {
                        Text(
                            text = "Send Gift to $hostName",
                            color = Color.White,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 15.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "Creators receive $creatorSharePercent% of every gift",
                            color = Color(0xFF94A3B8),
                            fontSize = 11.sp
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Color(0xFFCBD5E1))
                }
            }

            // Coin balance + Recharge button
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White.copy(alpha = 0.06f),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.1f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.MonetizationOn, contentDescription = null, tint = AmberLight, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "${formatCount(wallet.coins)} coins",
                            color = AmberLight,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 14.sp,
                            fontFamily = FontFamily.Monospace
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "(${formatNgnInt((wallet.coins * coinValueNgn).toDouble())})",
                            color = Color(0xFF94A3B8),
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Button(
                        onClick = onOpenRecharge,
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AmberLight, contentColor = Slate900)
                    ) {
                        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(3.dp))
                        Text("Recharge", fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
                    }
                }
            }

            // Tabs
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (activeTab == "gifts") Emerald600 else Color.White.copy(alpha = 0.1f),
                    modifier = Modifier.clickable { activeTab = "gifts" }
                ) {
                    Text(
                        text = "Gifts (${gifts.size})",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)
                    )
                }
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (activeTab == "top") Emerald600 else Color.White.copy(alpha = 0.1f),
                    modifier = Modifier.clickable { activeTab = "top" }
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.EmojiEvents, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(5.dp))
                        Text("Top Supporters", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                }
            }

            if (activeTab == "gifts") {
                val rows = remember(gifts) { gifts.chunked(4) }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    rows.forEach { rowItems ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            rowItems.forEach { gift ->
                                val active = selectedGift?.id == gift.id
                                val borderCol = when {
                                    active && gift.tier == "luxury" -> AmberLight
                                    active && gift.tier == "premium" -> Color(0xFF38BDF8)
                                    active -> Color(0xFF34D399)
                                    else -> Color.White.copy(alpha = 0.12f)
                                }
                                val bgCol = when {
                                    active && gift.tier == "luxury" -> Amber500.copy(alpha = 0.22f)
                                    active && gift.tier == "premium" -> SkyAccent.copy(alpha = 0.22f)
                                    active -> Emerald600.copy(alpha = 0.24f)
                                    else -> Color.White.copy(alpha = 0.05f)
                                }
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = bgCol,
                                    border = BorderStroke(if (active) 1.5.dp else 1.dp, borderCol),
                                    modifier = Modifier
                                        .weight(1f)
                                        .clickable { selectedGiftId = gift.id }
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 10.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(3.dp)
                                    ) {
                                        Text(gift.emoji, fontSize = 26.sp)
                                        Text(
                                            text = gift.name,
                                            color = Color.White,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 10.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            textAlign = TextAlign.Center
                                        )
                                        Text(
                                            text = "${formatCount(gift.coins)}c",
                                            color = AmberLight,
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 10.sp,
                                            fontFamily = FontFamily.Monospace
                                        )
                                    }
                                }
                            }
                            repeat(4 - rowItems.size) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }

                // Quantity row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Quantity", color = Color(0xFF94A3B8), fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        quantities.forEach { q ->
                            val picked = quantity == q
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (picked) Color.White else Color.White.copy(alpha = 0.1f),
                                modifier = Modifier.clickable { quantity = q }
                            ) {
                                Text(
                                    text = "×$q",
                                    color = if (picked) Slate900 else Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                                )
                            }
                        }
                    }
                }

                if (!errorText.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Rose600.copy(alpha = 0.2f),
                        border = BorderStroke(1.dp, Rose600.copy(alpha = 0.5f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = errorText,
                            color = Color(0xFFFECDD3),
                            fontSize = 12.sp,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                }

                if (selectedGift != null) {
                    Button(
                        enabled = !sending,
                        onClick = {
                            if (hasEnough) {
                                onSendGift(selectedGift, quantity)
                            } else {
                                onOpenRecharge()
                            }
                        },
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (hasEnough) Color(0xFF10B981) else AmberLight,
                            contentColor = Slate900
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        if (sending) {
                            CircularProgressIndicator(strokeWidth = 2.dp, color = Slate900, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Sending gift...", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp)
                        } else if (hasEnough) {
                            Icon(Icons.Default.CardGiftcard, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Send ${if (quantity > 1) "${quantity}× " else ""}${selectedGift.emoji} ${selectedGift.name} (${formatCount(totalCoins)}c · ${formatNgnInt(totalNgn)})",
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        } else {
                            Icon(Icons.Default.MonetizationOn, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Recharge to Send (${formatCount(totalCoins - wallet.coins)} more coins)",
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 12.sp
                            )
                        }
                    }
                }

                if (onOpenDirectTip != null) {
                    OutlinedButton(
                        onClick = {
                            onDismiss()
                            onOpenDirectTip()
                        },
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.16f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Color(0xFF34D399), modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Or send cash from JN Wallet", color = Color(0xFFE2E8F0), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            } else {
                // Top Supporters tab
                if (summary != null && summary.totalCoins > 0) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White.copy(alpha = 0.06f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.12f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("Room total gifts", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                            Text(
                                text = "${formatCount(summary.totalCoins)} coins (${formatNgnInt(summary.totalNgn)})",
                                color = AmberLight,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
                val top = summary?.topGifters.orEmpty()
                if (top.isEmpty()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(Icons.Default.EmojiEvents, contentDescription = null, tint = AmberLight.copy(alpha = 0.7f), modifier = Modifier.size(30.dp))
                        Spacer(modifier = Modifier.height(6.dp))
                        Text("No gifts in this room yet. Be the first supporter!", color = Color(0xFF94A3B8), fontSize = 12.sp)
                    }
                } else {
                    top.forEachIndexed { idx, g ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White.copy(alpha = 0.06f),
                            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.1f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "#${idx + 1}",
                                        color = when (idx) {
                                            0 -> AmberLight
                                            1 -> Color(0xFFE2E8F0)
                                            2 -> Color(0xFFFDBA74)
                                            else -> Color(0xFF64748B)
                                        },
                                        fontWeight = FontWeight.ExtraBold,
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 12.sp,
                                        modifier = Modifier.width(28.dp)
                                    )
                                    UserAvatar(avatarUrl = g.avatar, name = g.name, size = 30.dp)
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Column {
                                        Text(g.name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(
                                            text = "@${g.handle} · ${g.giftsCount} gift${if (g.giftsCount == 1) "" else "s"}",
                                            color = Color(0xFF94A3B8),
                                            fontSize = 10.sp
                                        )
                                    }
                                }
                                Text(
                                    text = "${formatCount(g.coins)}c",
                                    color = AmberLight,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CoinRechargeSheet(
    packs: List<CoinRechargePack>,
    wallet: LiveCoinWallet,
    recharges: List<LiveCoinRechargeRecord>,
    payouts: List<LiveGiftPayoutRecord> = emptyList(),
    minBankPayoutNgn: Int = 500,
    initialTab: String = "recharge",
    coinValueNgn: Int,
    creatorSharePercent: Int,
    paymentMode: String,
    busy: Boolean,
    errorText: String?,
    infoText: String?,
    onDismiss: () -> Unit,
    onSelectPack: (String) -> Unit,
    onVerifyRef: (String) -> Unit,
    onRefresh: () -> Unit,
    onConvertEarnings: ((Int) -> Unit)? = null,
    onWithdrawEarnings: ((amountNgn: Int, bankCode: String, bankName: String, accountNumber: String, accountName: String) -> Unit)? = null,
    onLoadBanks: (suspend () -> List<BankOption>)? = null,
    onResolveBank: (suspend (accountNumber: String, bankCode: String, bankName: String) -> Result<String>)? = null,
    onLoadLeaderboard: (suspend (String) -> LiveGiftLeaderboard)? = null,
    onOpenWallet: (() -> Unit)? = null
) {
    val scope = rememberCoroutineScope()
    var activeTab by remember(initialTab) { mutableStateOf(initialTab) }
    var manualRef by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }

    // Cash Out state
    var convertDraft by remember { mutableStateOf("") }
    var banks by remember { mutableStateOf<List<BankOption>>(emptyList()) }
    var bankMenuOpen by remember { mutableStateOf(false) }
    var selectedBank by remember { mutableStateOf<BankOption?>(null) }
    var accountDraft by remember { mutableStateOf("") }
    var resolvedName by remember { mutableStateOf("") }
    var resolvingBank by remember { mutableStateOf(false) }
    var withdrawDraft by remember { mutableStateOf("") }

    // Leaderboard state
    var lbRange by remember { mutableStateOf("week") }
    var lbTab by remember { mutableStateOf("creators") }
    var leaderboard by remember { mutableStateOf<LiveGiftLeaderboard?>(null) }
    var lbLoading by remember { mutableStateOf(false) }

    val maxEarnableInt = wallet.earnedNgn.toInt().coerceAtLeast(0)

    LaunchedEffect(activeTab) {
        if (activeTab == "cashout" && banks.isEmpty() && onLoadBanks != null) {
            runCatching { onLoadBanks() }.onSuccess { loaded ->
                banks = loaded
                if (selectedBank == null) selectedBank = loaded.firstOrNull()
            }
        }
    }

    LaunchedEffect(activeTab, lbRange) {
        if (activeTab == "leaderboard" && onLoadLeaderboard != null) {
            lbLoading = true
            runCatching { onLoadLeaderboard(lbRange) }.onSuccess { leaderboard = it }
            lbLoading = false
        }
    }

    val shownError = localError ?: errorText

    ModalBottomSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = Color.White
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 650.dp)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 26.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(AmberBg),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = when (activeTab) {
                                "leaderboard" -> Icons.Default.EmojiEvents
                                "cashout" -> Icons.Default.AccountBalance
                                else -> Icons.Default.MonetizationOn
                            },
                            contentDescription = null,
                            tint = AmberDark,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Column {
                        Text(
                            text = when (activeTab) {
                                "leaderboard" -> "Live Gift Leaderboard"
                                "cashout" -> "Cash Out Gift Earnings"
                                else -> "Recharge Live Coins"
                            },
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 16.sp,
                            color = Slate900
                        )
                        Text(
                            text = "1 coin = ₦$coinValueNgn · Creators earn $creatorSharePercent%",
                            fontSize = 11.sp,
                            color = Slate500,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
                IconButton(onClick = { if (!busy) onDismiss() }) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Slate700)
                }
            }

            // Segmented Tabs
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(
                    Triple("recharge", "Recharge", Icons.Default.MonetizationOn),
                    Triple("cashout", "Cash Out", Icons.Default.SwapHoriz),
                    Triple("leaderboard", "Leaders", Icons.Default.EmojiEvents)
                ).forEach { (id, label, icon) ->
                    val selected = activeTab == id
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (selected) Slate900 else Slate100,
                        modifier = Modifier
                            .weight(1f)
                            .clickable {
                                activeTab = id
                                localError = null
                            }
                    ) {
                        Row(
                            modifier = Modifier.padding(vertical = 9.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = icon,
                                contentDescription = null,
                                tint = if (selected) Color.White else Slate700,
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = label,
                                color = if (selected) Color.White else Slate700,
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }

            if (activeTab != "leaderboard") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = Slate900,
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text("Available Coins", color = Color(0xFF94A3B8), fontSize = 11.sp)
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = formatCount(wallet.coins),
                                color = AmberLight,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 20.sp
                            )
                            Text(
                                text = "Value: ${formatNgnInt((wallet.coins * coinValueNgn).toDouble())}",
                                color = Color(0xFF94A3B8),
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = Emerald50,
                        border = BorderStroke(1.dp, Emerald600.copy(alpha = 0.25f)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text("Gift Earnings", color = Emerald700, fontSize = 11.sp)
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = formatNgnInt(wallet.earnedNgn),
                                color = Emerald700,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 20.sp
                            )
                            Text(
                                text = "${formatCount(wallet.earnedCoins)}c ($creatorSharePercent% share)",
                                color = Emerald700.copy(alpha = 0.85f),
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                }
            }

            if (!shownError.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Rose50,
                    border = BorderStroke(1.dp, Rose600.copy(alpha = 0.35f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(shownError, color = Rose600, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                }
            }
            if (!infoText.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Emerald50,
                    border = BorderStroke(1.dp, Emerald600.copy(alpha = 0.35f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(infoText, color = Emerald700, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(10.dp))
                }
            }

            when (activeTab) {
                "recharge" -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("CHOOSE A COIN PACK", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Slate700)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.VerifiedUser, contentDescription = null, tint = Emerald600, modifier = Modifier.size(14.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = when (paymentMode) {
                                    "live" -> "Paystack Live"
                                    "test" -> "Paystack Test"
                                    else -> "Paystack"
                                },
                                fontSize = 11.sp,
                                color = Slate500,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }

                    val packRows = remember(packs) { packs.chunked(2) }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        packRows.forEach { row ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                row.forEach { pack ->
                                    Surface(
                                        shape = RoundedCornerShape(16.dp),
                                        color = Color.White,
                                        border = BorderStroke(1.dp, Slate200),
                                        modifier = Modifier
                                            .weight(1f)
                                            .clickable(enabled = !busy) { onSelectPack(pack.id) }
                                    ) {
                                        Column(
                                            modifier = Modifier.padding(12.dp),
                                            verticalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Text(
                                                    text = formatCount(pack.totalCoins),
                                                    fontWeight = FontWeight.ExtraBold,
                                                    fontFamily = FontFamily.Monospace,
                                                    fontSize = 16.sp,
                                                    color = Slate900
                                                )
                                                Icon(Icons.Default.MonetizationOn, contentDescription = null, tint = Amber500, modifier = Modifier.size(18.dp))
                                            }
                                            Text(
                                                text = pack.badge.ifBlank { "Live coins" },
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (pack.badge.isNotBlank()) Emerald700 else Slate500
                                            )
                                            HorizontalDivider(color = Slate100)
                                            Text(
                                                text = formatNgnInt(pack.priceNgn),
                                                fontWeight = FontWeight.Bold,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 13.sp,
                                                color = Slate900
                                            )
                                        }
                                    }
                                }
                                if (row.size == 1) {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Slate100,
                        border = BorderStroke(1.dp, Slate200),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Already paid? Verify Reference", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Slate900)
                                TextButton(
                                    onClick = onRefresh,
                                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                                ) {
                                    Icon(Icons.Default.Refresh, contentDescription = null, tint = Emerald700, modifier = Modifier.size(14.dp))
                                    Spacer(modifier = Modifier.width(3.dp))
                                    Text("Refresh", fontSize = 11.sp, color = Emerald700, fontWeight = FontWeight.SemiBold)
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedTextField(
                                    value = manualRef,
                                    onValueChange = { manualRef = it },
                                    placeholder = { Text("Paste JNC_... ref", fontSize = 12.sp) },
                                    singleLine = true,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f)
                                )
                                Button(
                                    enabled = !busy && manualRef.trim().isNotEmpty(),
                                    onClick = {
                                        val clean = manualRef.trim()
                                        onVerifyRef(clean)
                                        manualRef = ""
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = Slate900, contentColor = Color.White),
                                    modifier = Modifier.height(48.dp)
                                ) {
                                    if (busy) {
                                        CircularProgressIndicator(strokeWidth = 2.dp, color = Color.White, modifier = Modifier.size(16.dp))
                                    } else {
                                        Text("Verify", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }

                    if (recharges.isNotEmpty()) {
                        Text("Recent Recharges", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Slate700)
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White,
                            border = BorderStroke(1.dp, Slate200),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column {
                                recharges.take(4).forEachIndexed { idx, r ->
                                    if (idx > 0) HorizontalDivider(color = Slate100)
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = "+${formatCount(r.coins)} coins",
                                                fontWeight = FontWeight.Bold,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 12.sp,
                                                color = Slate900
                                            )
                                            Text(
                                                text = r.reference,
                                                fontSize = 10.sp,
                                                color = Slate500,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                        Text(
                                            text = formatNgnInt(r.amountNgn),
                                            fontWeight = FontWeight.Bold,
                                            fontFamily = FontFamily.Monospace,
                                            fontSize = 12.sp,
                                            color = Emerald700
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                "cashout" -> {
                    // Instant swap earnings -> coins
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = AmberBg,
                        border = BorderStroke(1.dp, AmberBorder),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.SwapHoriz, contentDescription = null, tint = AmberDark, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Convert Earnings to Coins", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = Slate900)
                                }
                                Text("Zero fee", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = AmberDark)
                            }
                            Text(
                                text = "Swap earned Naira into Live Coins (₦$coinValueNgn = 1 coin) instantly.",
                                fontSize = 11.sp,
                                color = Slate700
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedTextField(
                                    value = convertDraft,
                                    onValueChange = { v -> convertDraft = v.filter { it.isDigit() } },
                                    placeholder = { Text("₦ amount", fontSize = 12.sp) },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f)
                                )
                                TextButton(
                                    onClick = {
                                        val maxSwap = (maxEarnableInt / coinValueNgn) * coinValueNgn
                                        convertDraft = maxSwap.toString()
                                    }
                                ) {
                                    Text("Max", fontWeight = FontWeight.Bold, color = AmberDark, fontSize = 11.sp)
                                }
                                Button(
                                    enabled = !busy && maxEarnableInt >= coinValueNgn && onConvertEarnings != null,
                                    onClick = {
                                        val amt = convertDraft.toIntOrNull() ?: 0
                                        if (amt < coinValueNgn) {
                                            localError = "Enter at least ₦$coinValueNgn to convert."
                                        } else if (amt > maxEarnableInt) {
                                            localError = "Amount exceeds your ${formatNgnInt(wallet.earnedNgn)} gift earnings."
                                        } else {
                                            localError = null
                                            onConvertEarnings?.invoke(amt)
                                            convertDraft = ""
                                        }
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = AmberLight, contentColor = Slate900),
                                    modifier = Modifier.height(48.dp)
                                ) {
                                    Text("Swap", fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
                                }
                            }
                        }
                    }

                    // Withdraw to Nigerian bank
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = Slate100,
                        border = BorderStroke(1.dp, Slate200),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.AccountBalance, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Withdraw to Bank", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = Slate900)
                                }
                                Text(
                                    text = "Min ${formatNgnInt(minBankPayoutNgn.toDouble())}",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                    color = Emerald700
                                )
                            }

                            Box(modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(
                                    onClick = { bankMenuOpen = true },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = selectedBank?.name ?: if (banks.isEmpty()) "Loading banks..." else "Select bank",
                                            color = Slate900,
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = Slate700)
                                    }
                                }
                                DropdownMenu(
                                    expanded = bankMenuOpen,
                                    onDismissRequest = { bankMenuOpen = false }
                                ) {
                                    banks.take(40).forEach { b ->
                                        DropdownMenuItem(
                                            text = { Text(b.name, fontSize = 13.sp) },
                                            onClick = {
                                                selectedBank = b
                                                resolvedName = ""
                                                bankMenuOpen = false
                                            }
                                        )
                                    }
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedTextField(
                                    value = accountDraft,
                                    onValueChange = { v ->
                                        accountDraft = v.filter { it.isDigit() }.take(10)
                                        resolvedName = ""
                                    },
                                    placeholder = { Text("10-digit NUBAN", fontSize = 12.sp) },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f)
                                )
                                Button(
                                    enabled = !resolvingBank && accountDraft.length == 10 && selectedBank != null && onResolveBank != null,
                                    onClick = {
                                        val bank = selectedBank ?: return@Button
                                        localError = null
                                        resolvedName = ""
                                        resolvingBank = true
                                        scope.launch {
                                            val res = onResolveBank?.invoke(accountDraft, bank.code, bank.name)
                                            resolvingBank = false
                                            res?.onSuccess { resolvedName = it }
                                                ?.onFailure { localError = it.localizedMessage ?: "Could not verify account." }
                                        }
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = Slate900, contentColor = Color.White),
                                    modifier = Modifier.height(48.dp)
                                ) {
                                    if (resolvingBank) {
                                        CircularProgressIndicator(strokeWidth = 2.dp, color = Color.White, modifier = Modifier.size(16.dp))
                                    } else {
                                        Text("Check", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                    }
                                }
                            }

                            if (resolvedName.isNotBlank()) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = Emerald50,
                                    border = BorderStroke(1.dp, Emerald600.copy(alpha = 0.35f)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Default.VerifiedUser, contentDescription = null, tint = Emerald700, modifier = Modifier.size(15.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(resolvedName, color = Emerald700, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                    }
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedTextField(
                                    value = withdrawDraft,
                                    onValueChange = { v -> withdrawDraft = v.filter { it.isDigit() } },
                                    placeholder = { Text("Amount in ₦ (min $minBankPayoutNgn)", fontSize = 12.sp) },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f)
                                )
                                TextButton(onClick = { withdrawDraft = maxEarnableInt.toString() }) {
                                    Text("Max", fontWeight = FontWeight.Bold, color = Emerald700, fontSize = 11.sp)
                                }
                            }

                            Button(
                                enabled = !busy && resolvedName.isNotBlank() && maxEarnableInt >= minBankPayoutNgn && onWithdrawEarnings != null,
                                onClick = {
                                    val bank = selectedBank ?: return@Button
                                    val amt = withdrawDraft.toIntOrNull() ?: 0
                                    if (amt < minBankPayoutNgn) {
                                        localError = "Minimum bank withdrawal is ${formatNgnInt(minBankPayoutNgn.toDouble())}."
                                    } else if (amt > maxEarnableInt) {
                                        localError = "Amount exceeds your ${formatNgnInt(wallet.earnedNgn)} gift earnings."
                                    } else {
                                        localError = null
                                        onWithdrawEarnings?.invoke(amt, bank.code, bank.name, accountDraft, resolvedName)
                                        withdrawDraft = ""
                                    }
                                },
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Emerald600, contentColor = Color.White),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                            ) {
                                if (busy) {
                                    CircularProgressIndicator(strokeWidth = 2.dp, color = Color.White, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Sending payout...", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                } else {
                                    Text("Withdraw to Bank Account", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp)
                                }
                            }
                        }
                    }

                    if (payouts.isNotEmpty()) {
                        Text("Recent Cash-Outs", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Slate700)
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White,
                            border = BorderStroke(1.dp, Slate200),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column {
                                payouts.take(5).forEachIndexed { idx, p ->
                                    if (idx > 0) HorizontalDivider(color = Slate100)
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = if (p.kind == "coin_swap") {
                                                    "Swapped to +${formatCount(p.coinsCredited)} coins"
                                                } else {
                                                    "${p.bankName} · ${p.accountNumber.takeLast(4)}"
                                                },
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 12.sp,
                                                color = Slate900,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = "${p.reference} · ${p.status}",
                                                fontSize = 10.sp,
                                                color = when (p.status) {
                                                    "completed" -> Emerald700
                                                    "failed" -> Rose600
                                                    else -> AmberDark
                                                },
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                        Text(
                                            text = formatNgnInt(p.amountNgn),
                                            fontWeight = FontWeight.Bold,
                                            fontFamily = FontFamily.Monospace,
                                            fontSize = 12.sp,
                                            color = Slate900
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                "leaderboard" -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("creators" to "Top Creators", "gifters" to "Top Gifters").forEach { (id, lbl) ->
                                val active = lbTab == id
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (active) Emerald600 else Slate100,
                                    modifier = Modifier.clickable { lbTab = id }
                                ) {
                                    Text(
                                        text = lbl,
                                        color = if (active) Color.White else Slate700,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 11.sp,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp)
                                    )
                                }
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            listOf("week" to "Week", "all" to "All").forEach { (id, lbl) ->
                                val active = lbRange == id
                                Surface(
                                    shape = RoundedCornerShape(8.dp),
                                    color = if (active) Slate900 else Slate100,
                                    modifier = Modifier.clickable { lbRange = id }
                                ) {
                                    Text(
                                        text = lbl,
                                        color = if (active) Color.White else Slate700,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 10.sp,
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)
                                    )
                                }
                            }
                        }
                    }

                    val list = if (lbTab == "creators") {
                        leaderboard?.topCreators.orEmpty()
                    } else {
                        leaderboard?.topGifters.orEmpty()
                    }

                    if (lbLoading) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 28.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CircularProgressIndicator(strokeWidth = 2.dp, color = Emerald600, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Loading leaderboard...", fontSize = 12.sp, color = Slate500)
                        }
                    } else if (list.isEmpty()) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = Slate100,
                            border = BorderStroke(1.dp, Slate200),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 28.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Icon(Icons.Default.EmojiEvents, contentDescription = null, tint = Amber500, modifier = Modifier.size(30.dp))
                                Spacer(modifier = Modifier.height(6.dp))
                                Text("No gifts recorded for this period yet.", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Slate700)
                                Text("Go live or send a gift to take #1!", fontSize = 11.sp, color = Slate500)
                            }
                        }
                    } else {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White,
                            border = BorderStroke(1.dp, Slate200),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column {
                                list.forEachIndexed { idx, entry ->
                                    if (idx > 0) HorizontalDivider(color = Slate100)
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = "#${idx + 1}",
                                                color = when (idx) {
                                                    0 -> Amber500
                                                    1 -> Slate500
                                                    2 -> Color(0xFFEA580C)
                                                    else -> Slate500.copy(alpha = 0.7f)
                                                },
                                                fontWeight = FontWeight.ExtraBold,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 12.sp,
                                                modifier = Modifier.width(28.dp)
                                            )
                                            UserAvatar(avatarUrl = entry.avatar, name = entry.name, size = 30.dp)
                                            Spacer(modifier = Modifier.width(8.dp))
                                            Column {
                                                Text(entry.name, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Slate900, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text(
                                                    text = buildString {
                                                        if (entry.handle.isNotBlank()) append("@${entry.handle} · ")
                                                        append("${formatCount(entry.giftsCount)} gift${if (entry.giftsCount == 1) "" else "s"}")
                                                    },
                                                    fontSize = 10.sp,
                                                    color = Slate500
                                                )
                                            }
                                        }
                                        Column(horizontalAlignment = Alignment.End) {
                                            Text(
                                                text = "${formatCount(entry.coins)}c",
                                                color = AmberDark,
                                                fontWeight = FontWeight.ExtraBold,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 12.sp
                                            )
                                            Text(
                                                text = formatNgnInt(entry.amountNgn),
                                                color = Emerald700,
                                                fontWeight = FontWeight.SemiBold,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 10.sp
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (onOpenWallet != null) {
                OutlinedButton(
                    onClick = {
                        onDismiss()
                        onOpenWallet()
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Open Full JN Naira Wallet", color = Slate900, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
