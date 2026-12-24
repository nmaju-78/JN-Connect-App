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
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Poll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.GroupChat
import com.jnconnect.app.model.GroupMessage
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
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.launch

@Composable
fun GroupChatPanel(
    currentUser: PublicProfile,
    profiles: List<PublicProfile>,
    repository: JnRepository,
    headerContent: @Composable (() -> Unit)? = null
) {
    val scope = rememberCoroutineScope()
    var listError by remember { mutableStateOf<String?>(null) }
    val groupsFlow = remember(currentUser.uid) {
        repository.observeGroupChats(currentUser.uid) { err ->
            listError = err.ifBlank { null }
        }
    }
    val groups by groupsFlow.collectAsState(initial = emptyList())

    var activeGroupId by remember { mutableStateOf<String?>(null) }
    var showCreate by remember { mutableStateOf(false) }
    var groupName by remember { mutableStateOf("") }
    var groupDesc by remember { mutableStateOf("") }
    val selectedMembers = remember { mutableStateListOf<String>() }
    var creating by remember { mutableStateOf(false) }
    var createErr by remember { mutableStateOf<String?>(null) }

    val otherProfiles = remember(profiles, currentUser.uid) {
        profiles.filter { it.uid != currentUser.uid }
    }
    val activeGroup = remember(groups, activeGroupId) {
        activeGroupId?.let { id -> groups.firstOrNull { it.id == id } }
    }

    if (activeGroup != null) {
        ActiveGroupChatThread(
            currentUser = currentUser,
            group = activeGroup,
            otherProfiles = otherProfiles,
            repository = repository,
            onBack = { activeGroupId = null }
        )
        return
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        if (headerContent != null) {
            item(key = "group_header_slot") {
                headerContent()
            }
        }

        item(key = "groups_toolbar") {
            JnCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Group Chats", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                        Text(
                            text = "1 to unlimited members · Create as many groups as you need",
                            fontSize = 11.sp,
                            color = Slate500
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Button(
                        onClick = {
                            createErr = null
                            showCreate = !showCreate
                        },
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Emerald600, contentColor = Color.White),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)
                    ) {
                        Icon(
                            imageVector = if (showCreate) Icons.Default.Close else Icons.Default.Add,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(if (showCreate) "Close" else "New Group", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }

                if (showCreate) {
                    Spacer(modifier = Modifier.height(12.dp))
                    Surface(
                        color = Slate100,
                        shape = RoundedCornerShape(16.dp),
                        border = BorderStroke(1.dp, Slate200),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Create Group Chat", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Slate900)
                            OutlinedTextField(
                                value = groupName,
                                onValueChange = { groupName = it.take(60) },
                                placeholder = { Text("Group name (e.g. Lagos Founders)", fontSize = 13.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp)
                            )
                            OutlinedTextField(
                                value = groupDesc,
                                onValueChange = { groupDesc = it.take(200) },
                                placeholder = { Text("Short description (optional)", fontSize = 13.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp)
                            )

                            Text(
                                text = "Add friends (optional — ${selectedMembers.size + 1} member${if (selectedMembers.isEmpty()) "" else "s"} including you)",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Slate700
                            )

                            if (otherProfiles.isEmpty()) {
                                Text(
                                    text = "You can create the group now and invite friends anytime.",
                                    fontSize = 11.sp,
                                    color = Slate500
                                )
                            } else {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    otherProfiles.take(40).forEach { person ->
                                        val picked = person.uid in selectedMembers
                                        Surface(
                                            color = if (picked) Emerald600 else Color.White,
                                            shape = RoundedCornerShape(999.dp),
                                            border = BorderStroke(1.dp, if (picked) Emerald600 else Slate200),
                                            modifier = Modifier.clickable {
                                                if (picked) selectedMembers.remove(person.uid)
                                                else selectedMembers.add(person.uid)
                                            }
                                        ) {
                                            Text(
                                                text = person.displayName,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = if (picked) Color.White else Slate700,
                                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                                            )
                                        }
                                    }
                                }
                            }

                            if (!createErr.isNullOrBlank()) {
                                Surface(
                                    color = Rose50,
                                    shape = RoundedCornerShape(10.dp),
                                    border = BorderStroke(1.dp, Rose600.copy(alpha = 0.25f)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        text = createErr.orEmpty(),
                                        color = Rose600,
                                        fontSize = 12.sp,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)
                                    )
                                }
                            }

                            Button(
                                onClick = {
                                    if (creating) return@Button
                                    if (groupName.trim().length < 2) {
                                        createErr = "Enter a group name (at least 2 characters)."
                                        return@Button
                                    }
                                    creating = true
                                    createErr = null
                                    scope.launch {
                                        runCatching {
                                            repository.createGroupChat(
                                                me = currentUser,
                                                nameRaw = groupName,
                                                descriptionRaw = groupDesc,
                                                memberUids = selectedMembers.toList()
                                            )
                                        }.onSuccess { newId ->
                                            groupName = ""
                                            groupDesc = ""
                                            selectedMembers.clear()
                                            showCreate = false
                                            activeGroupId = newId
                                        }.onFailure { err ->
                                            createErr = err.message ?: "Could not create group."
                                        }
                                        creating = false
                                    }
                                },
                                enabled = !creating,
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Emerald600, contentColor = Color.White),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                if (creating) {
                                    CircularProgressIndicator(
                                        color = Color.White,
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                }
                                Text(
                                    text = if (creating) "Creating Group..." else "Create Group",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }
        }

        if (!listError.isNullOrBlank()) {
            item(key = "group_list_err") {
                Surface(
                    color = Rose50,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, Rose600.copy(alpha = 0.25f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = listError.orEmpty(),
                        color = Rose600,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
        }

        if (groups.isEmpty()) {
            item(key = "groups_empty") {
                JnCard {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(
                            Icons.Default.Groups,
                            contentDescription = null,
                            tint = Slate500.copy(alpha = 0.6f),
                            modifier = Modifier.size(36.dp)
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text("No group chats yet", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate700)
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            "Create a group with 1 or more members to chat and run polls.",
                            fontSize = 12.sp,
                            color = Slate500
                        )
                    }
                }
            }
        } else {
            items(groups, key = { it.id }) { grp ->
                JnCard(modifier = Modifier.clickable { activeGroupId = grp.id }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Emerald100),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = grp.name.take(2).uppercase(),
                                color = Emerald700,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 14.sp
                            )
                        }
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = grp.name,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = Slate900,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = Validation.formatRelativeTime(grp.updatedAt),
                                    fontSize = 11.sp,
                                    color = Slate500
                                )
                            }
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = "${grp.lastSenderName}: ${grp.lastMessage}",
                                fontSize = 12.sp,
                                color = Slate500,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ActiveGroupChatThread(
    currentUser: PublicProfile,
    group: GroupChat,
    otherProfiles: List<PublicProfile>,
    repository: JnRepository,
    onBack: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var loadErr by remember(group.id) { mutableStateOf<String?>(null) }
    val msgsFlow = remember(group.id, currentUser.uid) {
        repository.observeGroupMessages(group.id, currentUser.uid) { err ->
            loadErr = err.ifBlank { null }
        }
    }
    val messages by msgsFlow.collectAsState(initial = emptyList())
    val listState = rememberLazyListState()

    var draft by remember(group.id) { mutableStateOf("") }
    var sending by remember(group.id) { mutableStateOf(false) }
    var chatErr by remember(group.id) { mutableStateOf<String?>(null) }
    var showAddMember by remember(group.id) { mutableStateOf(false) }
    var addingUid by remember(group.id) { mutableStateOf<String?>(null) }
    var showPollComposer by remember(group.id) { mutableStateOf(false) }
    var pollQuestion by remember(group.id) { mutableStateOf("") }
    var pollOption1 by remember(group.id) { mutableStateOf("") }
    var pollOption2 by remember(group.id) { mutableStateOf("") }
    var pollOption3 by remember(group.id) { mutableStateOf("") }

    val nonMembers = remember(otherProfiles, group.memberUids) {
        otherProfiles.filter { it.uid !in group.memberUids }
    }

    LaunchedEffect(messages.size, group.id) {
        if (messages.isNotEmpty()) {
            listState.scrollToItem(messages.size - 1)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .imePadding()
    ) {
        Surface(color = Color.White, shadowElevation = 1.dp) {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 6.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Slate700)
                        }
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(11.dp))
                                .background(Emerald100),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = group.name.take(2).uppercase(),
                                color = Emerald700,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 13.sp
                            )
                        }
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = group.name,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                color = Slate900,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "${group.memberUids.size} member${if (group.memberUids.size == 1) "" else "s"}",
                                fontSize = 11.sp,
                                color = Slate500
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { showPollComposer = !showPollComposer }) {
                            Icon(
                                Icons.Default.Poll,
                                contentDescription = "Create poll",
                                tint = if (showPollComposer) Color(0xFF4F46E5) else Slate700
                            )
                        }
                        if (nonMembers.isNotEmpty()) {
                            IconButton(onClick = { showAddMember = !showAddMember }) {
                                Icon(
                                    Icons.Default.PersonAdd,
                                    contentDescription = "Add member",
                                    tint = if (showAddMember) Emerald600 else Slate700
                                )
                            }
                        }
                    }
                }

                if (showAddMember && nonMembers.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Slate100)
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        nonMembers.take(30).forEach { person ->
                            val isAdding = addingUid == person.uid
                            Surface(
                                color = Color.White,
                                shape = RoundedCornerShape(999.dp),
                                border = BorderStroke(1.dp, Slate200),
                                modifier = Modifier.clickable(enabled = !isAdding) {
                                    addingUid = person.uid
                                    chatErr = null
                                    scope.launch {
                                        runCatching {
                                            repository.addGroupMember(currentUser, group, person.uid)
                                        }.onFailure { err ->
                                            chatErr = err.message ?: "Could not add member."
                                        }
                                        addingUid = null
                                    }
                                }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    if (isAdding) {
                                        CircularProgressIndicator(
                                            color = Emerald600,
                                            strokeWidth = 2.dp,
                                            modifier = Modifier.size(12.dp)
                                        )
                                    } else {
                                        Icon(Icons.Default.Add, contentDescription = null, tint = Emerald600, modifier = Modifier.size(14.dp))
                                    }
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(person.displayName, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                                }
                            }
                        }
                    }
                }

                if (showPollComposer) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Color(0xFFEEF2FF))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("New Group Poll", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Color(0xFF312E81))
                            IconButton(onClick = { showPollComposer = false }, modifier = Modifier.size(24.dp)) {
                                Icon(Icons.Default.Close, contentDescription = "Close poll", tint = Color(0xFF4F46E5), modifier = Modifier.size(16.dp))
                            }
                        }
                        OutlinedTextField(
                            value = pollQuestion,
                            onValueChange = { pollQuestion = it.take(180) },
                            placeholder = { Text("Ask the group a question...", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp)
                        )
                        OutlinedTextField(
                            value = pollOption1,
                            onValueChange = { pollOption1 = it.take(80) },
                            placeholder = { Text("Option 1", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp)
                        )
                        OutlinedTextField(
                            value = pollOption2,
                            onValueChange = { pollOption2 = it.take(80) },
                            placeholder = { Text("Option 2", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp)
                        )
                        OutlinedTextField(
                            value = pollOption3,
                            onValueChange = { pollOption3 = it.take(80) },
                            placeholder = { Text("Option 3 (optional)", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp)
                        )
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            Button(
                                onClick = {
                                    chatErr = null
                                    val opts = listOf(pollOption1, pollOption2, pollOption3).filter { it.isNotBlank() }
                                    scope.launch {
                                        runCatching {
                                            repository.createGroupPoll(currentUser, group, pollQuestion, opts)
                                        }.onSuccess {
                                            pollQuestion = ""
                                            pollOption1 = ""
                                            pollOption2 = ""
                                            pollOption3 = ""
                                            showPollComposer = false
                                        }.onFailure { err ->
                                            chatErr = err.message ?: "Could not create poll."
                                        }
                                    }
                                },
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5), contentColor = Color.White)
                            ) {
                                Text("Post Poll", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }

        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (!loadErr.isNullOrBlank()) {
                item(key = "grp_load_err") {
                    Text(
                        text = loadErr.orEmpty(),
                        color = Rose600,
                        fontSize = 12.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Rose50, RoundedCornerShape(10.dp))
                            .padding(10.dp)
                    )
                }
            }
            if (messages.isEmpty()) {
                item(key = "grp_msgs_empty") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 40.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text("Start chatting or post a poll!", fontSize = 12.sp, color = Slate500)
                    }
                }
            } else {
                items(messages, key = { it.id }) { msg ->
                    if (msg.messageType == "poll" && msg.pollOptions.isNotEmpty()) {
                        GroupPollBubble(
                            msg = msg,
                            currentUid = currentUser.uid,
                            onVote = { idx ->
                                scope.launch {
                                    repository.voteOnGroupPoll(currentUser.uid, group.id, msg, idx)
                                }
                            }
                        )
                    } else {
                        val mine = msg.senderUid == currentUser.uid
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
                            verticalAlignment = Alignment.Bottom
                        ) {
                            if (!mine) {
                                UserAvatar(msg.senderAvatar, msg.senderName, 28.dp)
                                Spacer(modifier = Modifier.width(6.dp))
                            }
                            Surface(
                                color = if (mine) Emerald600 else Color.White,
                                shape = RoundedCornerShape(16.dp),
                                border = if (mine) null else BorderStroke(1.dp, Slate200),
                                modifier = Modifier.widthIn(max = 275.dp)
                            ) {
                                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                                    if (!mine) {
                                        Text(
                                            text = msg.senderName,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 11.sp,
                                            color = Emerald700
                                        )
                                        Spacer(modifier = Modifier.height(2.dp))
                                    }
                                    Text(
                                        text = msg.text,
                                        fontSize = 13.sp,
                                        color = if (mine) Color.White else Slate900,
                                        lineHeight = 18.sp
                                    )
                                    Spacer(modifier = Modifier.height(3.dp))
                                    Text(
                                        text = Validation.formatRelativeTime(msg.createdAt),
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

        if (!chatErr.isNullOrBlank()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Rose50)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(chatErr.orEmpty(), color = Rose600, fontSize = 12.sp, modifier = Modifier.weight(1f))
                TextButton(onClick = { chatErr = null }) {
                    Text("Dismiss", fontSize = 11.sp, color = Rose600)
                }
            }
        }

        Surface(color = Color.White, shadowElevation = 2.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it.take(1000) },
                    placeholder = { Text("Message ${group.name}...", fontSize = 13.sp) },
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
                            chatErr = null
                            sending = true
                            scope.launch {
                                runCatching {
                                    repository.sendGroupMessage(currentUser, group, textToSend)
                                }.onFailure { err ->
                                    draft = textToSend
                                    chatErr = err.message ?: "Could not send group message."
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

@Composable
private fun GroupPollBubble(
    msg: GroupMessage,
    currentUid: String,
    onVote: (Int) -> Unit
) {
    val totalVotes = msg.pollVotes.size
    val myChoice = msg.pollVotes[currentUid]

    Surface(
        color = Color.White,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, Color(0xFFC7D2FE)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Poll, contentDescription = null, tint = Color(0xFF4F46E5), modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "${msg.senderName} · Poll · $totalVotes vote${if (totalVotes == 1) "" else "s"}",
                    fontSize = 11.sp,
                    color = Slate500
                )
            }
            Text(
                text = msg.pollQuestion.ifBlank { msg.text },
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                color = Slate900
            )
            msg.pollOptions.forEachIndexed { idx, opt ->
                val count = msg.pollVotes.values.count { it == idx }
                val pct = if (totalVotes > 0) (count * 100) / totalVotes else 0
                val picked = myChoice == idx
                Surface(
                    color = if (picked) Color(0xFFE0E7FF) else Emerald50.copy(alpha = 0.5f),
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, if (picked) Color(0xFF6366F1) else Slate200),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 38.dp)
                        .clickable { onVote(idx) }
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = opt,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (picked) Color(0xFF312E81) else Slate900,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "$pct%",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (picked) Color(0xFF4F46E5) else Slate500
                        )
                    }
                }
            }
        }
    }
}
