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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MailOutline
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.Page
import com.jnconnect.app.model.PageMessageThread
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.UserAvatar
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private fun formatEpochTime(ms: Long): String {
    if (ms <= 0L) return "Now"
    return SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(ms))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PageMessagesBottomSheet(
    page: Page,
    currentUser: PublicProfile,
    repository: JnRepository,
    onDismiss: () -> Unit
) {
    val isOwner = page.ownerUid == currentUser.uid
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var threads by remember(page.id) { mutableStateOf<List<PageMessageThread>>(emptyList()) }
    var activeThreadId by remember(page.id) { mutableStateOf<String?>(null) }
    var loading by remember(page.id) { mutableStateOf(true) }
    var sending by remember(page.id) { mutableStateOf(false) }
    var draft by remember(page.id) { mutableStateOf("") }
    var errorMsg by remember(page.id) { mutableStateOf<String?>(null) }

    val listState = rememberLazyListState()

    suspend fun refreshThreads(silent: Boolean = false) {
        if (!silent) loading = true
        runCatching { repository.getPageThreads(page.id) }
            .onSuccess { list ->
                threads = list
                if (activeThreadId == null && list.isNotEmpty()) {
                    activeThreadId = list.first().id
                }
                errorMsg = null
            }
            .onFailure { err ->
                if (!silent) {
                    errorMsg = err.message ?: "Unable to load Page messages."
                }
            }
        if (!silent) loading = false
    }

    LaunchedEffect(page.id) {
        refreshThreads(silent = false)
        while (true) {
            delay(8_000L)
            refreshThreads(silent = true)
        }
    }

    val activeThread = remember(threads, activeThreadId, isOwner, currentUser.uid) {
        if (isOwner) {
            threads.firstOrNull { it.id == activeThreadId } ?: threads.firstOrNull()
        } else {
            threads.firstOrNull { it.visitorUid == currentUser.uid } ?: threads.firstOrNull()
        }
    }

    LaunchedEffect(activeThread?.id, activeThread?.messages?.size) {
        val thr = activeThread ?: return@LaunchedEffect
        val unread = if (isOwner) thr.ownerUnread else thr.visitorUnread
        if (unread > 0) {
            repository.markPageThreadRead(page.id, thr.id)
        }
        if (thr.messages.isNotEmpty()) {
            listState.scrollToItem(thr.messages.size - 1)
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color.White,
        dragHandle = null
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 420.dp, max = 640.dp)
                .imePadding()
        ) {
            // Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Slate900)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    UserAvatar(page.avatarUrl, page.name, 38.dp)
                    Spacer(modifier = Modifier.width(10.dp))
                    Column {
                        Text(
                            text = if (isOwner) "${page.name} Inbox" else page.name,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = if (isOwner) "Reply to visitors as @${page.handle}" else "Direct message @${page.handle}",
                            color = Color(0xFFA7F3D0),
                            fontSize = 11.sp
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                }
            }

            // Owner Thread Switcher
            if (isOwner && threads.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Slate100)
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    threads.forEach { thr ->
                        val selected = activeThread?.id == thr.id
                        Surface(
                            color = if (selected) Emerald600 else Color.White,
                            shape = RoundedCornerShape(999.dp),
                            border = BorderStroke(1.dp, if (selected) Emerald600 else Slate200),
                            modifier = Modifier.clickable { activeThreadId = thr.id }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = thr.visitorName,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (selected) Color.White else Slate900
                                )
                                if (thr.ownerUnread > 0) {
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Surface(
                                        color = if (selected) Color.White else Rose600,
                                        shape = RoundedCornerShape(999.dp)
                                    ) {
                                        Text(
                                            text = thr.ownerUnread.toString(),
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (selected) Emerald700 else Color.White,
                                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Messages area
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .background(SurfaceBg)
            ) {
                when {
                    loading -> {
                        CircularProgressIndicator(
                            color = Emerald600,
                            modifier = Modifier.align(Alignment.Center)
                        )
                    }
                    isOwner && threads.isEmpty() -> {
                        Column(
                            modifier = Modifier
                                .align(Alignment.Center)
                                .padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Icon(Icons.Default.MailOutline, contentDescription = null, tint = Slate500, modifier = Modifier.size(36.dp))
                            Spacer(modifier = Modifier.height(8.dp))
                            Text("No Page messages yet", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate700)
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                "When visitors message ${page.name}, their conversations will appear here.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                        }
                    }
                    else -> {
                        val msgs = activeThread?.messages.orEmpty()
                        if (msgs.isEmpty()) {
                            Column(
                                modifier = Modifier
                                    .align(Alignment.Center)
                                    .padding(24.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Text("Say hello to ${page.name}!", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate700)
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    "Send a question about products, services, or collaborations.",
                                    fontSize = 12.sp,
                                    color = Slate500
                                )
                            }
                        } else {
                            LazyColumn(
                                state = listState,
                                contentPadding = PaddingValues(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                items(msgs, key = { it.id }) { m ->
                                    val mine = if (isOwner) m.senderRole == "page" else m.senderUid == currentUser.uid
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
                                        verticalAlignment = Alignment.Bottom
                                    ) {
                                        if (!mine) {
                                            UserAvatar(m.senderAvatar, m.senderName, 26.dp)
                                            Spacer(modifier = Modifier.width(6.dp))
                                        }
                                        Surface(
                                            color = if (mine) Emerald600 else Color.White,
                                            shape = RoundedCornerShape(16.dp),
                                            border = if (mine) null else BorderStroke(1.dp, Slate200),
                                            modifier = Modifier.widthIn(max = 265.dp)
                                        ) {
                                            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                                                if (!mine) {
                                                    Text(
                                                        text = m.senderName,
                                                        fontWeight = FontWeight.Bold,
                                                        fontSize = 11.sp,
                                                        color = Emerald700
                                                    )
                                                    Spacer(modifier = Modifier.height(2.dp))
                                                }
                                                Text(
                                                    text = m.text,
                                                    fontSize = 13.sp,
                                                    color = if (mine) Color.White else Slate900,
                                                    lineHeight = 18.sp
                                                )
                                                Spacer(modifier = Modifier.height(2.dp))
                                                Text(
                                                    text = formatEpochTime(m.createdAtMs),
                                                    fontSize = 10.sp,
                                                    color = if (mine) Color.White.copy(alpha = 0.78f) else Slate500
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (!errorMsg.isNullOrBlank()) {
                Text(
                    text = errorMsg.orEmpty(),
                    color = Rose600,
                    fontSize = 12.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Rose50)
                        .padding(horizontal = 14.dp, vertical = 8.dp)
                )
            }

            // Composer
            val canCompose = !isOwner || activeThread != null
            if (canCompose) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color.White)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it.take(1000) },
                        placeholder = {
                            Text(
                                text = if (isOwner) "Reply as ${page.name}..." else "Message ${page.name}...",
                                fontSize = 13.sp
                            )
                        },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Surface(
                        color = if (draft.isNotBlank() && !sending) Emerald600 else Slate200,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .size(46.dp)
                            .clickable(enabled = draft.isNotBlank() && !sending) {
                                val textToSend = draft
                                draft = ""
                                errorMsg = null
                                sending = true
                                scope.launch {
                                    runCatching {
                                        repository.sendPageMessage(
                                            page = page,
                                            me = currentUser,
                                            text = textToSend,
                                            senderRole = if (isOwner) "page" else "user",
                                            threadId = if (isOwner) activeThread?.id else null
                                        )
                                    }.onSuccess { updated ->
                                        threads = (listOf(updated) + threads.filter { it.id != updated.id })
                                            .sortedByDescending { it.updatedAtMs }
                                        activeThreadId = updated.id
                                    }.onFailure { err ->
                                        draft = textToSend
                                        errorMsg = err.message ?: "Could not send message."
                                    }
                                    sending = false
                                }
                            }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (sending) {
                                CircularProgressIndicator(
                                    color = Color.White,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(18.dp)
                                )
                            } else {
                                Icon(
                                    Icons.AutoMirrored.Filled.Send,
                                    contentDescription = "Send",
                                    tint = if (draft.isNotBlank()) Color.White else Slate500,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
