package com.jnconnect.app.ui.screens

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.AddReaction
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Done
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.EmojiEmotions
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import coil.compose.AsyncImage
import com.google.firebase.Timestamp
import com.jnconnect.app.data.ChatSocketManager
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.data.MediaCacheHydrator
import com.jnconnect.app.data.ServerConfig
import com.jnconnect.app.model.ChatMediaItem
import com.jnconnect.app.model.Conversation
import com.jnconnect.app.model.DirectMessage
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Emerald100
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
import com.jnconnect.app.ui.video.VisibilityVideoPlayer
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private val EmeraldDot = Color(0xFF10B981)

private fun timestampMillis(ts: Timestamp?): Long = ts?.toDate()?.time ?: 0L

private fun formatClockTime(ts: Timestamp?): String {
    val date = ts?.toDate() ?: return "Now"
    return SimpleDateFormat("h:mm a", Locale.getDefault()).format(date)
}

private fun formatDateDivider(ts: Timestamp?): String {
    val date = ts?.toDate() ?: return "Today"
    val calNow = Calendar.getInstance()
    val calMsg = Calendar.getInstance().apply { time = date }
    return when {
        calNow.get(Calendar.YEAR) == calMsg.get(Calendar.YEAR) &&
            calNow.get(Calendar.DAY_OF_YEAR) == calMsg.get(Calendar.DAY_OF_YEAR) -> "Today"
        calNow.get(Calendar.YEAR) == calMsg.get(Calendar.YEAR) &&
            calNow.get(Calendar.DAY_OF_YEAR) - calMsg.get(Calendar.DAY_OF_YEAR) == 1 -> "Yesterday"
        else -> SimpleDateFormat("MMM d, yyyy", Locale.getDefault()).format(date)
    }
}

private fun formatDurationSec(sec: Long): String {
    val safe = sec.coerceAtLeast(0L)
    val m = safe / 60L
    val s = safe % 60L
    return "$m:${s.toString().padStart(2, '0')}"
}

@Composable
private fun VoiceNoteAudioCard(
    mediaUrl: String,
    durationHintSec: Long,
    isMine: Boolean
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val resolvedUrl = remember(mediaUrl) {
        MediaCacheHydrator.getExistingCachedUri(context, mediaUrl)
            ?: Validation.resolveMediaUrl(mediaUrl, ServerConfig.getApiBaseUrl())
    }
    var playing by remember(mediaUrl) { mutableStateOf(false) }
    var loadingAudio by remember(mediaUrl) { mutableStateOf(false) }
    var currentSec by remember(mediaUrl) { mutableLongStateOf(0L) }
    var totalSec by remember(mediaUrl) { mutableLongStateOf(durationHintSec.coerceAtLeast(1L)) }
    val playerHolder = remember(mediaUrl) { mutableStateOf<MediaPlayer?>(null) }

    DisposableEffect(mediaUrl) {
        onDispose {
            runCatching {
                playerHolder.value?.stop()
                playerHolder.value?.release()
            }
            playerHolder.value = null
        }
    }

    LaunchedEffect(playing) {
        while (playing) {
            val mp = playerHolder.value
            if (mp != null && runCatching { mp.isPlaying }.getOrDefault(false)) {
                currentSec = (mp.currentPosition / 1000L).coerceAtLeast(0L)
                val dur = (mp.duration / 1000L)
                if (dur > 0L) totalSec = dur
            }
            delay(350)
        }
    }

    fun startPlayback(sourceUrl: String) {
        loadingAudio = true
        runCatching {
            playerHolder.value?.release()
            val mp = MediaPlayer().apply {
                setDataSource(context, Uri.parse(sourceUrl))
                setOnPreparedListener { ready ->
                    loadingAudio = false
                    val dur = (ready.duration / 1000L)
                    if (dur > 0L) totalSec = dur
                    ready.start()
                    playing = true
                }
                setOnCompletionListener {
                    playing = false
                    currentSec = 0L
                }
                setOnErrorListener { _, _, _ ->
                    loadingAudio = false
                    playing = false
                    if (MediaCacheHydrator.isMediaApiUrl(mediaUrl) && !sourceUrl.startsWith("file://")) {
                        scope.launch {
                            val cached = MediaCacheHydrator.hydrateToLocalCache(context, mediaUrl)
                            if (!cached.isNullOrBlank()) {
                                startPlayback(cached)
                            }
                        }
                    }
                    true
                }
                prepareAsync()
            }
            playerHolder.value = mp
        }.onFailure {
            loadingAudio = false
            playing = false
        }
    }

    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .widthIn(min = 195.dp, max = 250.dp)
            .padding(vertical = 2.dp)
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(if (isMine) Color.White.copy(alpha = 0.22f) else Emerald600)
                .clickable {
                    val mp = playerHolder.value
                    if (playing && mp != null) {
                        runCatching { mp.pause() }
                        playing = false
                    } else if (mp != null && !loadingAudio) {
                        runCatching { mp.start() }
                        playing = true
                    } else if (!loadingAudio) {
                        startPlayback(resolvedUrl)
                    }
                },
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = if (playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                contentDescription = if (playing) "Pause" else "Play",
                tint = Color.White,
                modifier = Modifier.size(20.dp)
            )
        }
        Spacer(modifier = Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            val pct = if (totalSec > 0L) (currentSec.toFloat() / totalSec.toFloat()).coerceIn(0f, 1f) else 0f
            LinearProgressIndicator(
                progress = { pct },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(2.dp)),
                color = if (isMine) Emerald100 else Emerald600,
                trackColor = if (isMine) Color.White.copy(alpha = 0.25f) else Slate200
            )
            Spacer(modifier = Modifier.height(4.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        Icons.Default.GraphicEq,
                        contentDescription = null,
                        tint = if (isMine) Color.White.copy(alpha = 0.8f) else Slate500,
                        modifier = Modifier.size(12.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = if (loadingAudio) "Loading..." else "Voice note",
                        fontSize = 10.sp,
                        color = if (isMine) Color.White.copy(alpha = 0.85f) else Slate500
                    )
                }
                Text(
                    text = formatDurationSec(if (playing) currentSec else totalSec),
                    fontSize = 10.sp,
                    color = if (isMine) Color.White.copy(alpha = 0.85f) else Slate500
                )
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun MessagesScreen(
    currentUser: PublicProfile,
    profiles: List<PublicProfile>,
    conversations: List<Conversation>,
    blockedUids: Set<String>,
    selectedTarget: PublicProfile?,
    repository: JnRepository,
    chatSocket: ChatSocketManager,
    chatStickers: List<ChatMediaItem> = emptyList(),
    chatGifs: List<ChatMediaItem> = emptyList(),
    onRefreshChatAssets: () -> Unit = {},
    onSelectTarget: (PublicProfile?) -> Unit,
    onSendPaymentInChat: (PublicProfile) -> Unit,
    onStartCall: (PublicProfile, String) -> Unit = { _, _ -> }
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val onlineUids by chatSocket.onlineUids.collectAsState()
    val typingByConv by chatSocket.typingByConv.collectAsState()
    val liveReadByConv by chatSocket.liveReadByConv.collectAsState()

    val profileMap = remember(profiles) { profiles.associateBy { it.uid } }

    fun getUnreadForMe(conv: Conversation): Long {
        val isA = conv.participantA == currentUser.uid
        val explicit = if (isA) conv.unreadCountA else conv.unreadCountB
        if (explicit > 0L) return explicit
        if (conv.lastSenderUid != currentUser.uid) {
            val readMs = timestampMillis(if (isA) conv.lastReadAtA else conv.lastReadAtB)
            val updMs = timestampMillis(conv.updatedAt)
            if (updMs > 0L && readMs == 0L) return 1L
        }
        return 0L
    }

    // Inbox List View
    if (selectedTarget == null) {
        var messengerSection by remember { mutableStateOf("chats") }
        var search by remember { mutableStateOf("") }
        var inboxTab by remember { mutableStateOf("all") }

        val sectionSwitcher: @Composable () -> Unit = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Slate100, RoundedCornerShape(14.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf(
                    "chats" to "Chats",
                    "groups" to "Groups",
                    "ai" to "JN AI"
                ).forEach { (id, label) ->
                    val selected = messengerSection == id
                    Surface(
                        color = when {
                            selected && id == "ai" -> Slate900
                            selected -> Color.White
                            else -> Color.Transparent
                        },
                        shape = RoundedCornerShape(10.dp),
                        shadowElevation = if (selected) 1.dp else 0.dp,
                        modifier = Modifier
                            .weight(1f)
                            .clickable { messengerSection = id }
                    ) {
                        Box(
                            modifier = Modifier.padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = label,
                                fontSize = 12.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                color = when {
                                    selected && id == "ai" -> Color.White
                                    selected -> Slate900
                                    else -> Slate500
                                }
                            )
                        }
                    }
                }
            }
        }

        if (messengerSection == "groups") {
            GroupChatPanel(
                currentUser = currentUser,
                profiles = profiles,
                repository = repository,
                headerContent = sectionSwitcher
            )
            return
        }

        if (messengerSection == "ai") {
            JnAiAssistantContent(
                currentUser = currentUser,
                repository = repository,
                headerSlot = sectionSwitcher
            )
            return
        }

        val visibleConvs = remember(conversations, blockedUids, search, inboxTab, currentUser.uid) {
            val q = search.trim().lowercase(Locale.getDefault())
            conversations.filter { conv ->
                val isA = conv.participantA == currentUser.uid
                val otherUid = if (isA) conv.participantB else conv.participantA
                if (otherUid in blockedUids) return@filter false
                if (inboxTab == "unread" && getUnreadForMe(conv) == 0L) return@filter false
                if (q.isNotBlank()) {
                    val otherName = (if (isA) conv.participantBName else conv.participantAName).lowercase(Locale.getDefault())
                    val otherHandle = (if (isA) conv.participantBHandle else conv.participantAHandle).lowercase(Locale.getDefault())
                    if (!otherName.contains(q) && !otherHandle.contains(q) && !conv.lastMessage.lowercase(Locale.getDefault()).contains(q)) {
                        return@filter false
                    }
                }
                true
            }
        }
        val people = remember(profiles, blockedUids, search, currentUser.uid) {
            val q = search.trim().lowercase(Locale.getDefault())
            profiles.filter { p ->
                p.uid != currentUser.uid && p.uid !in blockedUids && (
                    q.isBlank() ||
                        p.displayName.lowercase(Locale.getDefault()).contains(q) ||
                        p.handle.lowercase(Locale.getDefault()).contains(q)
                    )
            }
        }
        val unreadConvCount = remember(conversations, blockedUids, currentUser.uid) {
            conversations.count { conv ->
                val otherUid = if (conv.participantA == currentUser.uid) conv.participantB else conv.participantA
                otherUid !in blockedUids && getUnreadForMe(conv) > 0L
            }
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(SurfaceBg),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                JnCard {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        sectionSwitcher()

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text("Messenger", fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Slate900)
                                val activeFriends = (onlineUids - currentUser.uid).size
                                Text(
                                    text = if (activeFriends > 0) "$activeFriends active now" else "Chats, groups, JN AI & Naira transfers",
                                    fontSize = 12.sp,
                                    color = if (activeFriends > 0) Emerald700 else Slate500
                                )
                            }
                            if (unreadConvCount > 0) {
                                Surface(color = Emerald600, shape = RoundedCornerShape(10.dp)) {
                                    Text(
                                        text = "$unreadConvCount unread",
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }

                        OutlinedTextField(
                            value = search,
                            onValueChange = { search = it },
                            placeholder = { Text("Search chats or @handle...", fontSize = 13.sp) },
                            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = Slate500) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Slate100, RoundedCornerShape(12.dp))
                                .padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            listOf(
                                "all" to "All Chats",
                                "unread" to if (unreadConvCount > 0) "Unread ($unreadConvCount)" else "Unread",
                                "people" to "People"
                            ).forEach { (id, label) ->
                                val selected = inboxTab == id
                                Surface(
                                    color = if (selected) Color.White else Color.Transparent,
                                    shape = RoundedCornerShape(9.dp),
                                    shadowElevation = if (selected) 1.dp else 0.dp,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clickable { inboxTab = id }
                                ) {
                                    Box(
                                        modifier = Modifier.padding(vertical = 8.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = label,
                                            fontSize = 12.sp,
                                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                            color = if (selected) Slate900 else Slate500
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (inboxTab != "people") {
                if (visibleConvs.isNotEmpty()) {
                    itemsIndexed(visibleConvs, key = { _, c -> c.id }) { _, conv ->
                        val isA = conv.participantA == currentUser.uid
                        val targetUid = if (isA) conv.participantB else conv.participantA
                        val target = profileMap[targetUid] ?: PublicProfile(
                            uid = targetUid,
                            displayName = if (isA) conv.participantBName else conv.participantAName,
                            handle = if (isA) conv.participantBHandle else conv.participantAHandle,
                            avatarUrl = if (isA) conv.participantBAvatar else conv.participantAAvatar
                        )
                        val unread = getUnreadForMe(conv)
                        val isOnline = target.uid in onlineUids
                        val isTyping = typingByConv[conv.id] == true
                        val peerReadMs = maxOf(
                            timestampMillis(if (isA) conv.lastReadAtB else conv.lastReadAtA),
                            liveReadByConv[conv.id] ?: 0L
                        )
                        val updatedMs = timestampMillis(conv.updatedAt)
                        val myMsgSeen = conv.lastSenderUid == currentUser.uid && peerReadMs >= updatedMs && updatedMs > 0L

                        JnCard(modifier = Modifier.clickable { onSelectTarget(target) }) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box {
                                    UserAvatar(target.avatarUrl, target.displayName, 46.dp)
                                    if (isOnline) {
                                        Box(
                                            modifier = Modifier
                                                .size(12.dp)
                                                .align(Alignment.BottomEnd)
                                                .background(Color.White, CircleShape)
                                                .padding(2.dp)
                                                .background(EmeraldDot, CircleShape)
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = target.displayName,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp,
                                            color = Slate900,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(
                                            text = Validation.formatRelativeTime(conv.updatedAt),
                                            fontSize = 11.sp,
                                            fontWeight = if (unread > 0L) FontWeight.Bold else FontWeight.Normal,
                                            color = if (unread > 0L) Emerald600 else Slate500
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            if (isTyping) {
                                                Text(
                                                    text = "Typing...",
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = Emerald600
                                                )
                                            } else {
                                                if (conv.lastSenderUid == currentUser.uid) {
                                                    Icon(
                                                        imageVector = if (myMsgSeen) Icons.Default.DoneAll else Icons.Default.Done,
                                                        contentDescription = null,
                                                        tint = if (myMsgSeen) Emerald600 else Slate500,
                                                        modifier = Modifier.size(14.dp)
                                                    )
                                                    Spacer(modifier = Modifier.width(4.dp))
                                                }
                                                Text(
                                                    text = conv.lastMessage,
                                                    fontSize = 12.sp,
                                                    fontWeight = if (unread > 0L) FontWeight.SemiBold else FontWeight.Normal,
                                                    color = if (unread > 0L) Slate900 else Slate500,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }
                                        if (unread > 0L) {
                                            Spacer(modifier = Modifier.width(8.dp))
                                            Box(
                                                modifier = Modifier
                                                    .background(Emerald600, RoundedCornerShape(10.dp))
                                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Text(
                                                    text = if (unread > 99L) "99+" else unread.toString(),
                                                    color = Color.White,
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                } else {
                    item {
                        JnCard {
                            Text(
                                text = if (inboxTab == "unread") "All caught up!" else "Start a conversation",
                                fontWeight = FontWeight.SemiBold,
                                color = Slate900
                            )
                            Text(
                                text = if (inboxTab == "unread") "You have read every message." else "Pick someone below to message or send Naira.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                        }
                    }
                }
            }

            if (people.isNotEmpty()) {
                item {
                    Text(
                        text = "Start New Chat",
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp,
                        color = Slate500,
                        modifier = Modifier.padding(top = 6.dp)
                    )
                }
                itemsIndexed(people.take(25), key = { _, p -> p.uid }) { _, person ->
                    val isOnline = person.uid in onlineUids
                    JnCard(modifier = Modifier.clickable { onSelectTarget(person) }) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                                Box {
                                    UserAvatar(person.avatarUrl, person.displayName, 40.dp)
                                    if (isOnline) {
                                        Box(
                                            modifier = Modifier
                                                .size(11.dp)
                                                .align(Alignment.BottomEnd)
                                                .background(Color.White, CircleShape)
                                                .padding(2.dp)
                                                .background(EmeraldDot, CircleShape)
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.width(10.dp))
                                Column {
                                    Text(person.displayName, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                                    Text(
                                        text = if (isOnline) "Active now" else "@${person.handle}",
                                        fontSize = 11.sp,
                                        color = if (isOnline) Emerald600 else Slate500
                                    )
                                }
                            }
                            Text("Message", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                        }
                    }
                }
            }
        }
        return
    }

    // Active Chat Thread View
    val convId = remember(currentUser.uid, selectedTarget.uid) {
        listOf(currentUser.uid, selectedTarget.uid).sorted().joinToString("_")
    }
    val activeConv = remember(conversations, convId) {
        conversations.firstOrNull { it.id == convId }
    }

    var loadError by remember(convId) { mutableStateOf<String?>(null) }
    var sendError by remember(convId) { mutableStateOf<String?>(null) }
    var sending by remember(convId) { mutableStateOf(false) }
    var uploadProgress by remember(convId) { mutableFloatStateOf(-1f) }
    var uploadLabel by remember(convId) { mutableStateOf("") }

    var draft by remember(convId) { mutableStateOf("") }
    var replyTarget by remember(convId) { mutableStateOf<DirectMessage?>(null) }
    var editingMsg by remember(convId) { mutableStateOf<DirectMessage?>(null) }
    var sheetMsg by remember(convId) { mutableStateOf<DirectMessage?>(null) }
    var lightboxUrl by remember(convId) { mutableStateOf<String?>(null) }
    var threadSearchOpen by remember(convId) { mutableStateOf(false) }
    var threadSearch by remember(convId) { mutableStateOf("") }
    var threadSoundOn by remember { mutableStateOf(true) }
    var mediaDrawerOpen by remember(convId) { mutableStateOf(false) }
    var mediaDrawerTab by remember(convId) { mutableStateOf("stickers") }

    LaunchedEffect(mediaDrawerOpen) {
        if (mediaDrawerOpen && (chatStickers.isEmpty() || chatGifs.isEmpty())) {
            onRefreshChatAssets()
        }
    }

    // Voice Recording state
    var recordingVoice by remember(convId) { mutableStateOf(false) }
    var voiceSeconds by remember(convId) { mutableIntStateOf(0) }
    var mediaRecorder by remember(convId) { mutableStateOf<MediaRecorder?>(null) }
    var voiceTempFile by remember(convId) { mutableStateOf<File?>(null) }

    val messagesFlow = remember(convId, currentUser.uid) {
        repository.observeMessages(convId, currentUser.uid) { errMsg ->
            loadError = errMsg.ifBlank { null }
        }
    }
    val messages by messagesFlow.collectAsState(initial = emptyList())
    val listState = rememberLazyListState()

    val isPeerOnline = selectedTarget.uid in onlineUids
    val isPeerTyping = typingByConv[convId] == true
    val isA = activeConv?.participantA == currentUser.uid
    val firestorePeerReadMs = activeConv?.let {
        timestampMillis(if (isA) it.lastReadAtB else it.lastReadAtA)
    } ?: 0L
    val peerLastReadMs = maxOf(firestorePeerReadMs, liveReadByConv[convId] ?: 0L)

    // Auto mark read when active chat is open or new messages land
    LaunchedEffect(activeConv?.id, activeConv?.updatedAt, messages.size) {
        val conv = activeConv ?: return@LaunchedEffect
        val unread = getUnreadForMe(conv)
        val myReadMs = timestampMillis(if (conv.participantA == currentUser.uid) conv.lastReadAtA else conv.lastReadAtB)
        val updMs = timestampMillis(conv.updatedAt)
        if (unread > 0L || (conv.lastSenderUid != currentUser.uid && myReadMs < updMs)) {
            repository.markConversationRead(conv, currentUser.uid)
            chatSocket.sendReadPing(selectedTarget.uid, conv.id)
        }
    }

    val visibleMessages = remember(messages, threadSearch) {
        val q = threadSearch.trim().lowercase(Locale.getDefault())
        if (q.isBlank()) messages
        else messages.filter { it.text.lowercase(Locale.getDefault()).contains(q) }
    }

    val showScrollDown by remember {
        derivedStateOf {
            val total = listState.layoutInfo.totalItemsCount
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            total > 4 && lastVisible < total - 2
        }
    }

    LaunchedEffect(visibleMessages.size, convId) {
        if (visibleMessages.isNotEmpty() && !showScrollDown) {
            listState.scrollToItem(visibleMessages.size - 1)
        }
    }

    // Voice timer & cleanup
    LaunchedEffect(recordingVoice) {
        if (!recordingVoice) {
            voiceSeconds = 0
            return@LaunchedEffect
        }
        while (recordingVoice) {
            delay(1000)
            voiceSeconds += 1
            if (voiceSeconds >= 120) {
                break
            }
        }
    }

    DisposableEffect(convId) {
        onDispose {
            chatSocket.sendTyping(selectedTarget.uid, convId, false)
            runCatching {
                mediaRecorder?.stop()
                mediaRecorder?.release()
            }
            mediaRecorder = null
            runCatching { voiceTempFile?.delete() }
            voiceTempFile = null
        }
    }

    // Throttled typing indicator
    var lastTypingPingMs by remember(convId) { mutableLongStateOf(0L) }
    LaunchedEffect(draft) {
        if (editingMsg != null) return@LaunchedEffect
        if (draft.isNotBlank()) {
            val now = System.currentTimeMillis()
            if (now - lastTypingPingMs > 2000L) {
                lastTypingPingMs = now
                chatSocket.sendTyping(selectedTarget.uid, convId, true)
            }
            delay(2800)
            chatSocket.sendTyping(selectedTarget.uid, convId, false)
        } else {
            chatSocket.sendTyping(selectedTarget.uid, convId, false)
        }
    }

    fun sendMediaUri(uri: Uri, mediaKind: String, durationSec: Long = 0L) {
        scope.launch {
            sending = true
            sendError = null
            uploadProgress = 0.05f
            uploadLabel = when (mediaKind) {
                "image" -> "Uploading photo..."
                "video" -> "Uploading video..."
                else -> "Sending voice note..."
            }
            runCatching {
                val mediaUrl = repository.uploadChatMedia(context, uri, mediaKind) { pct ->
                    uploadProgress = pct
                }
                val r = replyTarget
                repository.sendDirectMessage(
                    me = currentUser,
                    target = selectedTarget,
                    textRaw = draft,
                    messageType = mediaKind,
                    mediaUrlRaw = mediaUrl,
                    mediaDurationSec = durationSec,
                    replyToId = r?.id ?: "",
                    replyToSenderUid = r?.senderUid ?: "",
                    replyToText = r?.text?.ifBlank { r.messageType } ?: ""
                )
            }.onSuccess {
                draft = ""
                replyTarget = null
            }.onFailure { err ->
                sendError = err.message ?: "Unable to upload chat media."
            }
            sending = false
            uploadProgress = -1f
            uploadLabel = ""
        }
    }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) sendMediaUri(uri, "image")
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) sendMediaUri(uri, "video")
    }

    fun beginVoiceRecording() {
        runCatching {
            val outFile = File(context.cacheDir, "jn_voice_${System.currentTimeMillis()}.m4a")
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setAudioEncodingBitRate(64000)
            rec.setAudioSamplingRate(32000)
            rec.setOutputFile(outFile.absolutePath)
            rec.prepare()
            rec.start()
            voiceTempFile = outFile
            mediaRecorder = rec
            voiceSeconds = 0
            recordingVoice = true
            sendError = null
        }.onFailure {
            sendError = "Could not start microphone recording."
            recordingVoice = false
        }
    }

    fun finishVoiceRecording(sendFile: Boolean) {
        val duration = voiceSeconds.coerceAtLeast(1).toLong()
        val file = voiceTempFile
        runCatching {
            mediaRecorder?.stop()
            mediaRecorder?.release()
        }
        mediaRecorder = null
        recordingVoice = false
        voiceTempFile = null
        if (sendFile && file != null && file.exists() && file.length() > 0L) {
            val fileUri = Uri.fromFile(file)
            sendMediaUri(fileUri, "audio", durationSec = duration)
        } else {
            runCatching { file?.delete() }
        }
    }

    val micPermLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            beginVoiceRecording()
        } else {
            sendError = "Microphone permission is needed to record voice notes."
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .imePadding()
    ) {
        // Header
        Surface(color = Color.White, shadowElevation = 1.dp) {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        IconButton(onClick = { onSelectTarget(null) }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                        }
                        Box {
                            UserAvatar(selectedTarget.avatarUrl, selectedTarget.displayName, 36.dp)
                            if (isPeerOnline) {
                                Box(
                                    modifier = Modifier
                                        .size(10.dp)
                                        .align(Alignment.BottomEnd)
                                        .background(Color.White, CircleShape)
                                        .padding(1.5.dp)
                                        .background(EmeraldDot, CircleShape)
                                )
                            }
                        }
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = selectedTarget.displayName,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                color = Slate900,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = when {
                                    isPeerTyping -> "Typing..."
                                    isPeerOnline -> "Active now"
                                    else -> "@${selectedTarget.handle}"
                                },
                                fontSize = 11.sp,
                                fontWeight = if (isPeerTyping || isPeerOnline) FontWeight.SemiBold else FontWeight.Normal,
                                color = if (isPeerTyping || isPeerOnline) Emerald600 else Slate500
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { onStartCall(selectedTarget, "audio") }) {
                            Icon(Icons.Default.Call, contentDescription = "Audio Call", tint = Emerald700)
                        }
                        IconButton(onClick = { onStartCall(selectedTarget, "video") }) {
                            Icon(Icons.Default.Videocam, contentDescription = "Video Call", tint = Emerald700)
                        }
                        IconButton(onClick = {
                            threadSearchOpen = !threadSearchOpen
                            threadSearch = ""
                        }) {
                            Icon(
                                Icons.Default.Search,
                                contentDescription = "Search messages",
                                tint = if (threadSearchOpen) Emerald700 else Slate500
                            )
                        }
                        IconButton(onClick = { onSendPaymentInChat(selectedTarget) }) {
                            Icon(Icons.Default.AccountBalanceWallet, contentDescription = "Send Money", tint = Emerald700)
                        }
                    }
                }

                if (threadSearchOpen) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Slate100)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedTextField(
                            value = threadSearch,
                            onValueChange = { threadSearch = it },
                            placeholder = { Text("Search messages in chat...", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp)
                        )
                        IconButton(onClick = {
                            threadSearch = ""
                            threadSearchOpen = false
                        }) {
                            Icon(Icons.Default.Close, contentDescription = "Close search", tint = Slate500)
                        }
                    }
                }
            }
        }

        // Message List
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                itemsIndexed(visibleMessages, key = { _, m -> m.id }) { idx, msg ->
                    val isMine = msg.senderUid == currentUser.uid
                    val isPayment = msg.messageType == "payment"
                    val prevMsg = if (idx > 0) visibleMessages[idx - 1] else null
                    val currentDay = formatDateDivider(msg.createdAt)
                    val showDayDivider = prevMsg == null || formatDateDivider(prevMsg.createdAt) != currentDay
                    val msgMs = timestampMillis(msg.createdAt)
                    val isReadByPeer = isMine && (peerLastReadMs >= msgMs || (msgMs == 0L && isPeerOnline))

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = if (isMine) Alignment.End else Alignment.Start
                    ) {
                        if (showDayDivider) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Surface(color = Color.White, shape = RoundedCornerShape(12.dp), shadowElevation = 1.dp) {
                                    Text(
                                        text = currentDay,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Slate500,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }

                        if (msg.deleted) {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = Color.White.copy(alpha = 0.75f),
                                border = androidx.compose.foundation.BorderStroke(1.dp, Slate200)
                            ) {
                                Text(
                                    text = "This message was unsent",
                                    fontSize = 12.sp,
                                    fontStyle = FontStyle.Italic,
                                    color = Slate500,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                                )
                            }
                        } else {
                            val isCall = msg.messageType == "call"
                            val isSticker = msg.messageType == "sticker"
                            val isGif = msg.messageType == "gif"
                            Surface(
                                shape = RoundedCornerShape(
                                    topStart = 16.dp,
                                    topEnd = 16.dp,
                                    bottomStart = if (isMine) 16.dp else 4.dp,
                                    bottomEnd = if (isMine) 4.dp else 16.dp
                                ),
                                color = when {
                                    isSticker -> Color.Transparent
                                    isCall -> Slate100
                                    isPayment && isMine -> Emerald700
                                    isPayment -> Emerald50
                                    isMine -> Slate900
                                    else -> Color.White
                                },
                                shadowElevation = if (isSticker) 0.dp else 1.dp,
                                modifier = Modifier
                                    .widthIn(max = 290.dp)
                                    .combinedClickable(
                                        onClick = { sheetMsg = msg },
                                        onLongClick = { sheetMsg = msg }
                                    )
                            ) {
                                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp)) {
                                    // Quoted reply snippet
                                    if (msg.replyToId.isNotBlank()) {
                                        Surface(
                                            color = if (isMine) Color.White.copy(alpha = 0.12f) else Slate100,
                                            shape = RoundedCornerShape(10.dp),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(bottom = 6.dp)
                                                .clickable {
                                                    val targetIndex = visibleMessages.indexOfFirst { it.id == msg.replyToId }
                                                    if (targetIndex >= 0) {
                                                        scope.launch { listState.animateScrollToItem(targetIndex) }
                                                    }
                                                }
                                        ) {
                                            Column(modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)) {
                                                Text(
                                                    text = if (msg.replyToSenderUid == currentUser.uid) "You" else selectedTarget.displayName,
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = if (isMine) Emerald100 else Emerald700
                                                )
                                                Text(
                                                    text = msg.replyToText.ifBlank { "Message" },
                                                    fontSize = 11.sp,
                                                    color = if (isMine) Color.White.copy(alpha = 0.85f) else Slate700,
                                                    maxLines = 2,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }
                                    }

                                    // Payment header
                                    if (isPayment) {
                                        Text(
                                            text = "JN Wallet Transfer",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = if (isMine) Emerald100 else Emerald700
                                        )
                                        Text(
                                            text = Validation.formatCurrency(msg.paymentAmount),
                                            fontSize = 18.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (isMine) Color.White else Slate900
                                        )
                                    }

                                    // Photo, GIF, or Sticker attachment
                                    if ((msg.messageType == "image" || msg.messageType == "gif" || msg.messageType == "sticker") && msg.mediaUrl.isNotBlank()) {
                                        val imgModel = remember(msg.mediaUrl) {
                                            Validation.resolveMediaUrl(msg.mediaUrl, ServerConfig.getApiBaseUrl())
                                        }
                                        AsyncImage(
                                            model = imgModel,
                                            contentDescription = msg.messageType,
                                            contentScale = if (msg.messageType == "image") ContentScale.Crop else ContentScale.Fit,
                                            modifier = Modifier
                                                .then(
                                                    if (isSticker) Modifier.size(132.dp)
                                                    else Modifier.fillMaxWidth().height(if (isGif) 170.dp else 190.dp)
                                                )
                                                .clip(RoundedCornerShape(12.dp))
                                                .clickable { lightboxUrl = imgModel }
                                        )
                                        if (msg.text.isNotBlank()) Spacer(modifier = Modifier.height(6.dp))
                                    }

                                    // Video attachment
                                    if (msg.messageType == "video" && msg.mediaUrl.isNotBlank()) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(200.dp)
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(Color.Black)
                                        ) {
                                            VisibilityVideoPlayer(
                                                mediaUrl = msg.mediaUrl,
                                                isActive = false,
                                                soundOn = threadSoundOn,
                                                onToggleSound = { threadSoundOn = !threadSoundOn },
                                                modifier = Modifier.fillMaxSize()
                                            )
                                        }
                                        if (msg.text.isNotBlank()) Spacer(modifier = Modifier.height(6.dp))
                                    }

                                    // Voice note / Audio attachment
                                    if (msg.messageType == "audio" && msg.mediaUrl.isNotBlank()) {
                                        VoiceNoteAudioCard(
                                            mediaUrl = msg.mediaUrl,
                                            durationHintSec = msg.mediaDurationSec,
                                            isMine = isMine
                                        )
                                    }

                                    // Call summary card
                                    if (isCall) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (msg.text.contains("video", ignoreCase = true)) Icons.Default.Videocam else Icons.Default.Call,
                                                contentDescription = null,
                                                tint = Emerald700,
                                                modifier = Modifier.size(16.dp)
                                            )
                                            Text(
                                                text = msg.text.ifBlank { "Call" },
                                                color = Slate900,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                        }
                                    }

                                    // Message body
                                    if (!isCall && msg.text.isNotBlank()) {
                                        Text(
                                            text = msg.text,
                                            color = when {
                                                isSticker -> Slate900
                                                isPayment && isMine -> Emerald100
                                                isPayment -> Emerald700
                                                isMine -> Color.White
                                                else -> Slate900
                                            },
                                            fontSize = if (isPayment) 12.sp else 14.sp,
                                            fontWeight = if (isPayment) FontWeight.Medium else FontWeight.Normal
                                        )
                                    }

                                    // Time + Edited + Checkmarks
                                    Spacer(modifier = Modifier.height(3.dp))
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.End,
                                        modifier = Modifier.align(Alignment.End)
                                    ) {
                                         if (msg.edited) {
                                            Text(
                                                text = "Edited · ",
                                                fontSize = 10.sp,
                                                color = if (isMine && !isSticker && !isCall) Color.White.copy(alpha = 0.65f) else Slate500
                                            )
                                        }
                                        Text(
                                            text = formatClockTime(msg.createdAt),
                                            fontSize = 10.sp,
                                            color = if (isMine && !isSticker && !isCall) Color.White.copy(alpha = 0.65f) else Slate500
                                        )
                                        if (isMine) {
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Icon(
                                                imageVector = if (isReadByPeer || isPeerOnline) Icons.Default.DoneAll else Icons.Default.Done,
                                                contentDescription = if (isReadByPeer) "Seen" else "Sent",
                                                tint = if (isReadByPeer) EmeraldDot else Color.White.copy(alpha = 0.65f),
                                                modifier = Modifier.size(13.dp)
                                            )
                                        }
                                    }
                                }
                            }

                            // Reaction pills
                            val grouped = msg.reactions.values.filter { it.isNotBlank() }.groupingBy { it }.eachCount()
                            val myReaction = msg.reactions[currentUser.uid]
                            if (grouped.isNotEmpty()) {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    modifier = Modifier.padding(top = 3.dp, start = 4.dp, end = 4.dp)
                                ) {
                                    grouped.forEach { (emoji, count) ->
                                        val mine = myReaction == emoji
                                        Surface(
                                            shape = RoundedCornerShape(12.dp),
                                            color = if (mine) Emerald50 else Color.White,
                                            border = androidx.compose.foundation.BorderStroke(1.dp, if (mine) Emerald600 else Slate200),
                                            modifier = Modifier.clickable {
                                                scope.launch {
                                                    runCatching {
                                                        repository.toggleMessageReaction(convId, msg.id, currentUser.uid, emoji, msg.reactions)
                                                    }
                                                }
                                            }
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                            ) {
                                                Text(emoji, fontSize = 12.sp)
                                                if (count > 1) {
                                                    Spacer(modifier = Modifier.width(3.dp))
                                                    Text(count.toString(), fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Slate700)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (isPeerTyping) {
                    item(key = "peer_typing") {
                        Surface(
                            color = Color.White,
                            shape = RoundedCornerShape(14.dp),
                            shadowElevation = 1.dp
                        ) {
                            Text(
                                text = "${selectedTarget.displayName} is typing...",
                                fontSize = 12.sp,
                                color = Emerald600,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                            )
                        }
                    }
                }
            }

            if (showScrollDown) {
                Surface(
                    shape = CircleShape,
                    color = Color.White,
                    shadowElevation = 4.dp,
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(14.dp)
                        .size(40.dp)
                        .clickable {
                            if (visibleMessages.isNotEmpty()) {
                                scope.launch { listState.animateScrollToItem(visibleMessages.size - 1) }
                            }
                        }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Default.KeyboardArrowDown, contentDescription = "Latest", tint = Slate900)
                    }
                }
            }
        }

        // Error & Upload Progress
        val displayError = sendError ?: loadError
        if (!displayError.isNullOrBlank()) {
            Surface(color = Rose50, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(displayError, color = Rose600, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "Dismiss",
                        tint = Rose600,
                        modifier = Modifier
                            .size(16.dp)
                            .clickable { sendError = null }
                    )
                }
            }
        }

        if (uploadProgress >= 0f) {
            Surface(color = Emerald50, modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(uploadLabel.ifBlank { "Uploading..." }, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                        Text("${(uploadProgress * 100).toInt()}%", fontSize = 11.sp, color = Emerald700)
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    LinearProgressIndicator(
                        progress = { uploadProgress.coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth(),
                        color = Emerald600
                    )
                }
            }
        }

        // Active Reply or Edit Bar
        if (replyTarget != null || editingMsg != null) {
            Surface(color = Slate100, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (editingMsg != null) "Editing message"
                            else "Replying to ${if (replyTarget?.senderUid == currentUser.uid) "yourself" else selectedTarget.displayName}",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = Emerald700
                        )
                        Text(
                            text = editingMsg?.text ?: replyTarget?.text?.ifBlank {
                                when (replyTarget?.messageType) {
                                    "gif" -> "GIF"
                                    "sticker" -> "Sticker"
                                    "call" -> "Call"
                                    "image" -> "Photo"
                                    "video" -> "Video"
                                    "audio" -> "Voice message"
                                    "payment" -> "Wallet transfer"
                                    else -> "Message"
                                }
                            } ?: "",
                            fontSize = 12.sp,
                            color = Slate700,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    IconButton(onClick = {
                        if (editingMsg != null) draft = ""
                        editingMsg = null
                        replyTarget = null
                    }) {
                        Icon(Icons.Default.Close, contentDescription = "Cancel", tint = Slate500)
                    }
                }
            }
        }

        // GIF, Sticker & Emoji Picker Drawer
        if (mediaDrawerOpen && editingMsg == null) {
            Surface(color = Color.White, shadowElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Slate100, RoundedCornerShape(12.dp))
                            .padding(3.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        listOf(
                            "stickers" to "Stickers",
                            "gifs" to "GIFs",
                            "emoji" to "Emoji"
                        ).forEach { (tabId, label) ->
                            val selected = mediaDrawerTab == tabId
                            Surface(
                                color = if (selected) Color.White else Color.Transparent,
                                shape = RoundedCornerShape(9.dp),
                                shadowElevation = if (selected) 1.dp else 0.dp,
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { mediaDrawerTab = tabId }
                            ) {
                                Box(modifier = Modifier.padding(vertical = 6.dp), contentAlignment = Alignment.Center) {
                                    Text(
                                        text = label,
                                        fontSize = 12.sp,
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        color = if (selected) Emerald700 else Slate500
                                    )
                                }
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    when (mediaDrawerTab) {
                        "stickers", "gifs" -> {
                            val activeItems = if (mediaDrawerTab == "gifs") chatGifs else chatStickers
                            if (activeItems.isEmpty()) {
                                Text(
                                    text = "Loading ${mediaDrawerTab}...",
                                    fontSize = 12.sp,
                                    color = Slate500,
                                    modifier = Modifier.padding(vertical = 24.dp)
                                )
                            } else {
                                LazyVerticalGrid(
                                    columns = GridCells.Fixed(3),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(max = 210.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    items(activeItems, key = { it.id }) { item ->
                                        Surface(
                                            shape = RoundedCornerShape(12.dp),
                                            color = Slate100,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(92.dp)
                                                .clickable(enabled = !sending) {
                                                    val r = replyTarget
                                                    mediaDrawerOpen = false
                                                    scope.launch {
                                                        sending = true
                                                        sendError = null
                                                        runCatching {
                                                            repository.sendDirectMessage(
                                                                me = currentUser,
                                                                target = selectedTarget,
                                                                textRaw = "",
                                                                messageType = item.kind,
                                                                mediaUrlRaw = item.url,
                                                                replyToId = r?.id ?: "",
                                                                replyToSenderUid = r?.senderUid ?: "",
                                                                replyToText = r?.text?.ifBlank { r.messageType } ?: ""
                                                            )
                                                        }.onSuccess {
                                                            replyTarget = null
                                                        }.onFailure { err ->
                                                            sendError = err.message ?: "Unable to send ${item.kind}."
                                                        }
                                                        sending = false
                                                    }
                                                }
                                        ) {
                                            Box(modifier = Modifier.fillMaxSize().padding(6.dp), contentAlignment = Alignment.Center) {
                                                AsyncImage(
                                                    model = item.url,
                                                    contentDescription = item.label,
                                                    contentScale = ContentScale.Fit,
                                                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(8.dp))
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        else -> {
                            LazyVerticalGrid(
                                columns = GridCells.Fixed(6),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 160.dp),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                items(Validation.CHAT_QUICK_EMOJIS) { emoji ->
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = Slate100,
                                        modifier = Modifier
                                            .height(42.dp)
                                            .clickable {
                                                draft = (draft + emoji).take(Validation.MESSAGE_MAX)
                                            }
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Text(emoji, fontSize = 20.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Composer
        Surface(color = Color.White, shadowElevation = 2.dp) {
            if (recordingVoice) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    IconButton(onClick = { finishVoiceRecording(false) }) {
                        Icon(Icons.Default.Delete, contentDescription = "Cancel voice note", tint = Rose600)
                    }
                    Surface(
                        color = Rose50,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                        ) {
                            Text("Recording voice note...", color = Rose600, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(formatDurationSec(voiceSeconds.toLong()), color = Rose600, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Box(
                        modifier = Modifier
                            .size(46.dp)
                            .background(Emerald600, RoundedCornerShape(14.dp))
                            .clickable { finishVoiceRecording(true) },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send voice note", tint = Color.White, modifier = Modifier.size(20.dp))
                    }
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 6.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (editingMsg == null) {
                        IconButton(
                            enabled = !sending,
                            onClick = { mediaDrawerOpen = !mediaDrawerOpen }
                        ) {
                            Icon(
                                Icons.Default.EmojiEmotions,
                                contentDescription = "Stickers, GIFs & Emoji",
                                tint = if (mediaDrawerOpen) Emerald700 else Slate700
                            )
                        }
                        IconButton(
                            enabled = !sending,
                            onClick = {
                                mediaDrawerOpen = false
                                photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            }
                        ) {
                            Icon(Icons.Default.Image, contentDescription = "Send Photo", tint = Slate700)
                        }
                        IconButton(
                            enabled = !sending,
                            onClick = {
                                mediaDrawerOpen = false
                                videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                            }
                        ) {
                            Icon(Icons.Default.Videocam, contentDescription = "Send Video", tint = Slate700)
                        }
                    }
                    OutlinedTextField(
                        value = draft,
                        onValueChange = {
                            draft = it.take(Validation.MESSAGE_MAX)
                            sendError = null
                        },
                        placeholder = {
                            Text(
                                text = if (editingMsg != null) "Update message..." else "Message @${selectedTarget.handle}...",
                                fontSize = 13.sp
                            )
                        },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    if (draft.isNotBlank() || editingMsg != null) {
                        Box(
                            modifier = Modifier
                                .size(46.dp)
                                .background(Emerald600, RoundedCornerShape(14.dp))
                                .clickable(enabled = !sending && draft.isNotBlank()) {
                                    val text = draft.trim()
                                    if (text.isNotBlank()) {
                                        scope.launch {
                                            sending = true
                                            sendError = null
                                            chatSocket.sendTyping(selectedTarget.uid, convId, false)
                                            val editing = editingMsg
                                            if (editing != null) {
                                                val isLast = messages.lastOrNull()?.id == editing.id
                                                runCatching {
                                                    repository.editDirectMessage(convId, editing.id, currentUser.uid, text, isLast)
                                                }.onSuccess {
                                                    draft = ""
                                                    editingMsg = null
                                                }.onFailure { err ->
                                                    sendError = err.message ?: "Unable to edit message."
                                                }
                                            } else {
                                                val r = replyTarget
                                                runCatching {
                                                    repository.sendDirectMessage(
                                                        me = currentUser,
                                                        target = selectedTarget,
                                                        textRaw = text,
                                                        replyToId = r?.id ?: "",
                                                        replyToSenderUid = r?.senderUid ?: "",
                                                        replyToText = r?.text?.ifBlank { r.messageType } ?: ""
                                                    )
                                                }.onSuccess {
                                                    draft = ""
                                                    replyTarget = null
                                                }.onFailure { err ->
                                                    sendError = err.message ?: "Unable to send message."
                                                }
                                            }
                                            sending = false
                                        }
                                    }
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send", tint = Color.White, modifier = Modifier.size(20.dp))
                        }
                    } else {
                        Box(
                            modifier = Modifier
                                .size(46.dp)
                                .background(Emerald600, RoundedCornerShape(14.dp))
                                .clickable(enabled = !sending) {
                                    val granted = ContextCompat.checkSelfPermission(
                                        context,
                                        Manifest.permission.RECORD_AUDIO
                                    ) == PackageManager.PERMISSION_GRANTED
                                    if (granted) {
                                        beginVoiceRecording()
                                    } else {
                                        micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Default.Mic, contentDescription = "Voice Note", tint = Color.White, modifier = Modifier.size(20.dp))
                        }
                    }
                }
            }
        }
    }

    // Message Action & Reactions Bottom Sheet
    val targetSheetMsg = sheetMsg
    if (targetSheetMsg != null && !targetSheetMsg.deleted) {
        ModalBottomSheet(onDismissRequest = { sheetMsg = null }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    Validation.CHAT_REACTIONS.forEach { emoji ->
                        val active = targetSheetMsg.reactions[currentUser.uid] == emoji
                        Surface(
                            shape = CircleShape,
                            color = if (active) Emerald50 else Slate100,
                            border = if (active) androidx.compose.foundation.BorderStroke(1.5.dp, Emerald600) else null,
                            modifier = Modifier
                                .size(44.dp)
                                .clickable {
                                    sheetMsg = null
                                    scope.launch {
                                        runCatching {
                                            repository.toggleMessageReaction(
                                                convId,
                                                targetSheetMsg.id,
                                                currentUser.uid,
                                                emoji,
                                                targetSheetMsg.reactions
                                            )
                                        }.onFailure { err ->
                                            sendError = err.message ?: "Unable to react."
                                        }
                                    }
                                }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(emoji, fontSize = 20.sp)
                            }
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            editingMsg = null
                            replyTarget = targetSheetMsg
                            sheetMsg = null
                        }
                        .padding(vertical = 10.dp)
                ) {
                    Icon(Icons.AutoMirrored.Filled.Reply, contentDescription = null, tint = Slate700)
                    Spacer(modifier = Modifier.width(12.dp))
                    Text("Reply", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Slate900)
                }

                if (targetSheetMsg.text.isNotBlank()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("Message", targetSheetMsg.text))
                                sheetMsg = null
                            }
                            .padding(vertical = 10.dp)
                    ) {
                        Icon(Icons.Default.ContentCopy, contentDescription = null, tint = Slate700)
                        Spacer(modifier = Modifier.width(12.dp))
                        Text("Copy Text", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Slate900)
                    }
                }

                if (targetSheetMsg.senderUid == currentUser.uid && targetSheetMsg.messageType == "text") {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                replyTarget = null
                                editingMsg = targetSheetMsg
                                draft = targetSheetMsg.text
                                sheetMsg = null
                            }
                            .padding(vertical = 10.dp)
                    ) {
                        Icon(Icons.Default.Edit, contentDescription = null, tint = Slate700)
                        Spacer(modifier = Modifier.width(12.dp))
                        Text("Edit Message", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Slate900)
                    }
                }

                if (targetSheetMsg.senderUid == currentUser.uid && targetSheetMsg.messageType != "payment") {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                val msgToUnsend = targetSheetMsg
                                val isLast = messages.lastOrNull()?.id == msgToUnsend.id
                                sheetMsg = null
                                scope.launch {
                                    runCatching {
                                        repository.unsendDirectMessage(convId, msgToUnsend, currentUser.uid, isLast)
                                    }.onFailure { err ->
                                        sendError = err.message ?: "Unable to unsend message."
                                    }
                                }
                            }
                            .padding(vertical = 10.dp)
                    ) {
                        Icon(Icons.Default.Delete, contentDescription = null, tint = Rose600)
                        Spacer(modifier = Modifier.width(12.dp))
                        Text("Unsend for Everyone", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Rose600)
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }

    // Image Lightbox
    val openImage = lightboxUrl
    if (openImage != null) {
        Dialog(
            onDismissRequest = { lightboxUrl = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.94f))
                    .clickable { lightboxUrl = null }
            ) {
                AsyncImage(
                    model = openImage,
                    contentDescription = "Full photo",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(16.dp)
                )
                IconButton(
                    onClick = { lightboxUrl = null },
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(16.dp)
                ) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                }
            }
        }
    }
}
