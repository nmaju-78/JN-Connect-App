package com.jnconnect.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Videocam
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.LiveComment
import com.jnconnect.app.model.LiveStream
import com.jnconnect.app.model.PublicProfile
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
    onStartLive: suspend (title: String, topic: String) -> String,
    onEndLive: suspend (streamId: String) -> Unit,
    onJoinViewer: suspend (streamId: String) -> Unit,
    onLeaveViewer: suspend (streamId: String) -> Unit,
    onLikeLive: suspend (streamId: String) -> Unit,
    onSendLiveComment: suspend (streamId: String, text: String) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit,
    onViewProfile: (PublicProfile) -> Unit,
    onOpenComposeVideo: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var activeStreamId by remember { mutableStateOf<String?>(null) }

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
            onBack = { activeStreamId = null },
            onEndLive = onEndLive,
            onJoinViewer = onJoinViewer,
            onLeaveViewer = onLeaveViewer,
            onLikeLive = onLikeLive,
            onSendLiveComment = onSendLiveComment,
            onToggleFollow = onToggleFollow,
            onOpenSendMoney = onOpenSendMoney,
            onViewProfile = onViewProfile
        )
        return
    }

    val eligibility = remember(currentUser.followersCount, currentUser.createdAt, userEmail, userEmailVerified) {
        Validation.getLiveEligibility(currentUser.followersCount, currentUser.createdAt, userEmail, userEmailVerified)
    }
    val isEligible = eligibility.isEligible

    var titleDraft by remember { mutableStateOf("") }
    var selectedTopic by remember { mutableStateOf("General") }
    var starting by remember { mutableStateOf(false) }
    var studioError by remember { mutableStateOf<String?>(null) }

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
                            Text("JN Live", fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = Slate900)
                            Text(
                                "Requires 2,000+ followers or 7+ month account",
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
                        placeholder = { Text("What are you sharing live today?") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(modifier = Modifier.height(10.dp))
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
                    if (!studioError.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(studioError!!, color = Rose600, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    JnPrimaryButton(
                        text = if (starting) "Starting Live..." else "Go Live Now",
                        containerColor = Rose600,
                        enabled = !starting,
                        onClick = {
                            if (titleDraft.trim().length < Validation.LIVE_TITLE_MIN) {
                                studioError = "Enter a live title (at least ${Validation.LIVE_TITLE_MIN} characters)."
                                return@JnPrimaryButton
                            }
                            starting = true
                            studioError = null
                            scope.launch {
                                runCatching { onStartLive(titleDraft, selectedTopic) }
                                    .onSuccess { createdId ->
                                        titleDraft = ""
                                        activeStreamId = createdId
                                    }
                                    .onFailure { err ->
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
                            text = "When creators with 2,000+ followers or 7+ month accounts go live, you can join and chat here.",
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

                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = stream.title,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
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
}

@Composable
private fun LiveRoomView(
    stream: LiveStream,
    currentUser: PublicProfile,
    profiles: List<PublicProfile>,
    followingIds: Set<String>,
    repository: JnRepository,
    onBack: () -> Unit,
    onEndLive: suspend (streamId: String) -> Unit,
    onJoinViewer: suspend (streamId: String) -> Unit,
    onLeaveViewer: suspend (streamId: String) -> Unit,
    onLikeLive: suspend (streamId: String) -> Unit,
    onSendLiveComment: suspend (streamId: String, text: String) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit,
    onViewProfile: (PublicProfile) -> Unit
) {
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

    DisposableEffect(stream.id, isHost, isLive) {
        if (!isHost && isLive) {
            scope.launch { onJoinViewer(stream.id) }
        }
        onDispose {
            if (!isHost) {
                scope.launch { onLeaveViewer(stream.id) }
            }
        }
    }

    LaunchedEffect(comments.size) {
        if (comments.isNotEmpty()) {
            chatListState.animateScrollToItem(comments.size - 1)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .imePadding()
    ) {
        // Live Broadcast Stage Header
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(Slate900)
                .padding(horizontal = 14.dp, vertical = 12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Color.White)
                    }
                    Spacer(modifier = Modifier.width(6.dp))
                    UserAvatar(
                        avatarUrl = stream.hostAvatar,
                        name = stream.hostName,
                        size = 36.dp,
                        modifier = Modifier.clickable { onViewProfile(hostProfile) }
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Column {
                        Text(
                            text = stream.hostName,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "@${stream.hostHandle} · ${stream.topic}",
                            color = Color.White.copy(alpha = 0.72f),
                            fontSize = 11.sp
                        )
                    }
                }

                if (isHost && isLive) {
                    Button(
                        enabled = !ending,
                        onClick = {
                            ending = true
                            scope.launch {
                                runCatching { onEndLive(stream.id) }
                                ending = false
                                onBack()
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Rose600, contentColor = Color.White)
                    ) {
                        Text(if (ending) "Ending..." else "End Live", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                } else if (!isHost) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        TextButton(onClick = { onToggleFollow(hostProfile) }) {
                            Text(
                                text = if (isFollowing) "Following" else "Follow",
                                color = if (isFollowing) Color.White.copy(alpha = 0.7f) else Emerald50,
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp
                            )
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = Emerald600,
                            modifier = Modifier.clickable { onOpenSendMoney(hostProfile) }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Gift", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            Text(stream.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = if (isLive) Rose600 else Color.White.copy(alpha = 0.2f)
                    ) {
                        Text(
                            text = if (isLive) "LIVE" else "ENDED",
                            color = Color.White,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 11.sp,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Visibility, contentDescription = null, tint = Color.White.copy(alpha = 0.8f), modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("${stream.viewerCount}", color = Color.White, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Favorite, contentDescription = null, tint = Rose600, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("${stream.likesCount}", color = Color.White, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                    }
                }

                if (isLive) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White.copy(alpha = 0.14f),
                        modifier = Modifier.clickable {
                            scope.launch { onLikeLive(stream.id) }
                        }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.Favorite, contentDescription = "Send heart", tint = Rose600, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("React", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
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
                        scope.launch { runCatching { onSendLiveComment(stream.id, text) } }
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
}

@Composable
private fun LiveChatBubble(comment: LiveComment) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (comment.kind == "tip") Emerald50 else Color.White,
        border = BorderStroke(1.dp, if (comment.kind == "tip") Emerald600.copy(alpha = 0.35f) else Slate200),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(10.dp),
            verticalAlignment = Alignment.Top
        ) {
            UserAvatar(avatarUrl = comment.authorAvatar, name = comment.authorName, size = 28.dp)
            Spacer(modifier = Modifier.width(8.dp))
            Column {
                Text(
                    text = "${comment.authorName} · @${comment.authorHandle}",
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    color = Slate900
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = comment.text,
                    fontSize = 13.sp,
                    color = Slate700
                )
            }
        }
    }
}
