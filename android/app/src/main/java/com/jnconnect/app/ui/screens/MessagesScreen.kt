package com.jnconnect.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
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
import com.jnconnect.app.model.Conversation
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose50
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.launch

@Composable
fun MessagesScreen(
    currentUser: PublicProfile,
    profiles: List<PublicProfile>,
    conversations: List<Conversation>,
    blockedUids: Set<String>,
    selectedTarget: PublicProfile?,
    repository: JnRepository,
    onSelectTarget: (PublicProfile?) -> Unit,
    onSendPaymentInChat: (PublicProfile) -> Unit
) {
    val scope = rememberCoroutineScope()

    if (selectedTarget == null) {
        val visibleConvs = remember(conversations, blockedUids) {
            conversations.filter { conv ->
                val otherUid = if (conv.participantA == currentUser.uid) conv.participantB else conv.participantA
                otherUid !in blockedUids
            }
        }
        val people = remember(profiles, blockedUids) {
            profiles.filter { it.uid != currentUser.uid && it.uid !in blockedUids }
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(SurfaceBg),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                Text("Messages", fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Slate900)
            }
            if (visibleConvs.isNotEmpty()) {
                items(visibleConvs, key = { it.id }) { conv ->
                    val isA = conv.participantA == currentUser.uid
                    val target = PublicProfile(
                        uid = if (isA) conv.participantB else conv.participantA,
                        displayName = if (isA) conv.participantBName else conv.participantAName,
                        handle = if (isA) conv.participantBHandle else conv.participantAHandle,
                        avatarUrl = if (isA) conv.participantBAvatar else conv.participantAAvatar
                    )
                    JnCard(modifier = Modifier.clickable { onSelectTarget(target) }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            UserAvatar(target.avatarUrl, target.displayName, 44.dp)
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(target.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate900)
                                    Text(Validation.formatRelativeTime(conv.updatedAt), fontSize = 11.sp, color = Slate500)
                                }
                                Text(
                                    text = conv.lastMessage,
                                    fontSize = 12.sp,
                                    color = Slate500,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            } else {
                item {
                    JnCard {
                        Text("Start a conversation", fontWeight = FontWeight.SemiBold, color = Slate900)
                        Text("Pick someone below to message or send Naira.", fontSize = 12.sp, color = Slate500)
                    }
                }
            }

            if (people.isNotEmpty()) {
                item {
                    Text("People on JN CONNECT", fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate500, modifier = Modifier.padding(top = 6.dp))
                }
                items(people.take(15), key = { it.uid }) { person ->
                    JnCard(modifier = Modifier.clickable { onSelectTarget(person) }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            UserAvatar(person.avatarUrl, person.displayName, 38.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Text(person.displayName, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                                Text("@${person.handle}", fontSize = 11.sp, color = Slate500)
                            }
                        }
                    }
                }
            }
        }
        return
    }

    val convId = remember(currentUser.uid, selectedTarget.uid) {
        listOf(currentUser.uid, selectedTarget.uid).sorted().joinToString("_")
    }
    var loadError by remember(convId) { mutableStateOf<String?>(null) }
    var sendError by remember(convId) { mutableStateOf<String?>(null) }
    var sending by remember(convId) { mutableStateOf(false) }
    val messagesFlow = remember(convId, currentUser.uid) {
        repository.observeMessages(convId, currentUser.uid) { errMsg ->
            loadError = errMsg.ifBlank { null }
        }
    }
    val messages by messagesFlow.collectAsState(initial = emptyList())
    var draft by remember { mutableStateOf("") }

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
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { onSelectTarget(null) }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                    UserAvatar(selectedTarget.avatarUrl, selectedTarget.displayName, 36.dp)
                    Spacer(modifier = Modifier.width(10.dp))
                    Column {
                        Text(selectedTarget.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate900)
                        Text("@${selectedTarget.handle}", fontSize = 11.sp, color = Slate500)
                    }
                }
                IconButton(onClick = { onSendPaymentInChat(selectedTarget) }) {
                    Icon(Icons.Default.AccountBalanceWallet, contentDescription = "Send Money", tint = Emerald700)
                }
            }
        }

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(messages, key = { it.id }) { msg ->
                val isMine = msg.senderUid == currentUser.uid
                val isPayment = msg.messageType == "payment"
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (isMine) Arrangement.End else Arrangement.Start
                ) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = when {
                            isPayment -> Emerald50
                            isMine -> Emerald600
                            else -> Color.White
                        }
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                            Text(
                                text = msg.text,
                                color = when {
                                    isPayment -> Emerald700
                                    isMine -> Color.White
                                    else -> Slate900
                                },
                                fontSize = 13.sp,
                                fontWeight = if (isPayment) FontWeight.SemiBold else FontWeight.Normal
                            )
                        }
                    }
                }
            }
        }

        val displayError = sendError ?: loadError
        if (!displayError.isNullOrBlank()) {
            Surface(
                color = Rose50,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = displayError,
                    color = Rose600,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)
                )
            }
        }

        Surface(color = Color.White) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = {
                        draft = it.take(Validation.MESSAGE_MAX)
                        sendError = null
                    },
                    placeholder = { Text("Message @${selectedTarget.handle}...") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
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
                                    runCatching {
                                        repository.sendDirectMessage(currentUser, selectedTarget, text)
                                    }.onSuccess {
                                        draft = ""
                                    }.onFailure { err ->
                                        sendError = err.message ?: "Unable to send message. Please try again."
                                    }
                                    sending = false
                                }
                            }
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send", tint = Color.White, modifier = Modifier.size(20.dp))
                }
            }
        }
    }
}
