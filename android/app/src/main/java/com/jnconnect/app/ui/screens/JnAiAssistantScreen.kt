package com.jnconnect.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.WorkOutline
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.JnAiMessage
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.rememberImageModel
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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject

private data class AiQuickTask(
    val id: String,
    val label: String,
    val icon: ImageVector,
    val prompt: String
)

private val AI_QUICK_TASKS = listOf(
    AiQuickTask("solve", "Solve a problem", Icons.Default.Lightbulb, "Help me solve this problem step by step: "),
    AiQuickTask("caption", "Write a post caption", Icons.Default.Edit, "Write 3 engaging social media captions with hashtags for: "),
    AiQuickTask("business", "Reply to a customer", Icons.Default.WorkOutline, "Write a polite, professional customer reply for my business page about: "),
    AiQuickTask("math", "Math & study help", Icons.Default.Calculate, "Explain and solve this clearly step by step: "),
    AiQuickTask("translate", "Translate or polish", Icons.Default.Translate, "Improve the grammar and clarity (or translate) this message: ")
)

private fun loadAiHistory(context: Context, uid: String): List<JnAiMessage> {
    return runCatching {
        val prefs = context.getSharedPreferences("jn_ai_history_v1", Context.MODE_PRIVATE)
        val raw = prefs.getString("history_$uid", "[]") ?: "[]"
        val arr = JSONArray(raw)
        val out = mutableListOf<JnAiMessage>()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val text = obj.optString("text", "")
            if (text.isBlank()) continue
            out.add(
                JnAiMessage(
                    id = obj.optString("id", "ai_$i"),
                    role = if (obj.optString("role") == "assistant") "assistant" else "user",
                    text = text,
                    hasImage = obj.optBoolean("hasImage", false),
                    createdAtMs = obj.optLong("createdAtMs", 0L)
                )
            )
        }
        out.takeLast(40)
    }.getOrElse { emptyList() }
}

private fun saveAiHistory(context: Context, uid: String, messages: List<JnAiMessage>) {
    runCatching {
        val arr = JSONArray()
        messages.takeLast(40).forEach { m ->
            arr.put(
                JSONObject().apply {
                    put("id", m.id)
                    put("role", m.role)
                    put("text", m.text)
                    put("hasImage", m.hasImage || !m.imageDataUrl.isNullOrBlank())
                    put("createdAtMs", m.createdAtMs)
                }
            )
        }
        context.getSharedPreferences("jn_ai_history_v1", Context.MODE_PRIVATE)
            .edit()
            .putString("history_$uid", arr.toString())
            .apply()
    }
}

@Composable
fun JnAiAssistantDialog(
    currentUser: PublicProfile,
    repository: JnRepository,
    onDismiss: () -> Unit
) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            color = Color.White,
            shape = RoundedCornerShape(22.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 20.dp)
                .height(620.dp)
        ) {
            JnAiAssistantContent(
                currentUser = currentUser,
                repository = repository,
                onClose = onDismiss
            )
        }
    }
}

@Composable
fun JnAiAssistantContent(
    currentUser: PublicProfile,
    repository: JnRepository,
    onClose: (() -> Unit)? = null,
    headerSlot: @Composable (() -> Unit)? = null
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    var messages by remember(currentUser.uid) {
        mutableStateOf(loadAiHistory(context, currentUser.uid))
    }
    var draft by remember { mutableStateOf("") }
    var attachedImage by remember { mutableStateOf<String?>(null) }
    var attaching by remember { mutableStateOf(false) }
    var thinking by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var copiedId by remember { mutableStateOf<String?>(null) }
    var lastRetry by remember { mutableStateOf<Pair<String, String?>?>(null) }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            attaching = true
            errorMsg = null
            scope.launch {
                runCatching {
                    repository.api.compressImageUriToDataUrl(context, uri, 1024, 320_000)
                }.onSuccess { dataUrl ->
                    attachedImage = dataUrl
                }.onFailure { err ->
                    errorMsg = err.message ?: "Unable to attach image."
                }
                attaching = false
            }
        }
    }

    LaunchedEffect(messages, currentUser.uid) {
        saveAiHistory(context, currentUser.uid, messages)
    }

    LaunchedEffect(messages.size, thinking) {
        if (messages.isNotEmpty()) {
            listState.scrollToItem(messages.size - 1)
        }
    }

    LaunchedEffect(copiedId) {
        if (copiedId != null) {
            delay(1800)
            copiedId = null
        }
    }

    fun sendPrompt(textRaw: String, imageRaw: String?, appendUserMsg: Boolean) {
        val text = textRaw.trim()
        if ((text.isEmpty() && imageRaw.isNullOrBlank()) || thinking) return

        errorMsg = null
        val historyBase = if (!appendUserMsg && messages.isNotEmpty() && messages.last().role == "user") {
            messages.dropLast(1)
        } else {
            messages
        }
        val historyForApi = historyBase.takeLast(8)

        if (appendUserMsg) {
            val userMsg = JnAiMessage(
                id = "ai_u_${System.currentTimeMillis()}",
                role = "user",
                text = text.ifBlank { "Attached image" },
                imageDataUrl = imageRaw,
                hasImage = !imageRaw.isNullOrBlank(),
                createdAtMs = System.currentTimeMillis()
            )
            messages = messages + userMsg
            draft = ""
            attachedImage = null
        }

        lastRetry = text to imageRaw
        thinking = true
        val streamId = "ai_a_${System.currentTimeMillis()}"
        var insertedBubble = false
        val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())

        scope.launch {
            try {
                val finalReply = withTimeout(45_000L) {
                    repository.streamJnAiAssistant(
                        message = text,
                        history = historyForApi,
                        imageDataUrl = imageRaw,
                        userName = currentUser.displayName,
                        onDelta = { partial ->
                            mainHandler.post {
                                if (!insertedBubble) {
                                    insertedBubble = true
                                    thinking = false
                                    messages = messages + JnAiMessage(
                                        id = streamId,
                                        role = "assistant",
                                        text = partial,
                                        createdAtMs = System.currentTimeMillis()
                                    )
                                } else {
                                    messages = messages.map { m ->
                                        if (m.id == streamId) m.copy(text = partial) else m
                                    }
                                }
                            }
                        }
                    )
                }
                withContext(Dispatchers.Main.immediate) {
                    if (!insertedBubble) {
                        insertedBubble = true
                        messages = messages + JnAiMessage(
                            id = streamId,
                            role = "assistant",
                            text = finalReply,
                            createdAtMs = System.currentTimeMillis()
                        )
                    } else {
                        messages = messages.map { m ->
                            if (m.id == streamId) m.copy(text = finalReply) else m
                        }
                    }
                    lastRetry = null
                }
            } catch (_: TimeoutCancellationException) {
                errorMsg = "JN AI Assistant timed out waiting for a reply. Please tap Retry."
            } catch (ce: CancellationException) {
                throw ce
            } catch (err: Exception) {
                if (insertedBubble) {
                    messages = messages.filterNot { it.id == streamId && it.text.isBlank() }
                }
                errorMsg = err.message ?: "Something went wrong talking to JN AI Assistant."
            } finally {
                thinking = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .imePadding()
    ) {
        if (headerSlot != null) {
            Box(modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 12.dp)) {
                headerSlot()
            }
        }

        // JN AI Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(
                    Brush.horizontalGradient(
                        listOf(Slate900, Color(0xFF064E3B), Slate900)
                    )
                )
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(
                            Brush.linearGradient(
                                listOf(Color(0xFF34D399), Color(0xFF0D9488))
                            )
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                }
                Spacer(modifier = Modifier.width(10.dp))
                Column {
                    Text(
                        text = "JN AI Assistant",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "Ask questions, solve problems & analyze photos",
                        color = Color(0xFFA7F3D0),
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (messages.isNotEmpty()) {
                    IconButton(onClick = {
                        messages = emptyList()
                        errorMsg = null
                        lastRetry = null
                        saveAiHistory(context, currentUser.uid, emptyList())
                    }) {
                        Icon(Icons.Default.DeleteOutline, contentDescription = "Clear chat", tint = Color.White)
                    }
                }
                if (onClose != null) {
                    IconButton(onClick = onClose) {
                        Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                    }
                }
            }
        }

        // Messages
        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (messages.isEmpty()) {
                item(key = "ai_welcome") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(Emerald50),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Default.SmartToy, contentDescription = null, tint = Emerald700, modifier = Modifier.size(26.dp))
                        }
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            val firstName = currentUser.displayName.substringBefore(" ").ifBlank { "there" }
                            Text(
                                text = "Hi $firstName, how can I help?",
                                fontWeight = FontWeight.Bold,
                                fontSize = 16.sp,
                                color = Slate900
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Chat naturally, attach a photo, or pick a quick task below.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                        }
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            AI_QUICK_TASKS.forEach { task ->
                                Surface(
                                    color = Color.White,
                                    shape = RoundedCornerShape(14.dp),
                                    border = BorderStroke(1.dp, Slate200),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { draft = task.prompt }
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(32.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(Emerald50),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(task.icon, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                                        }
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Text(
                                            text = task.label,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = Slate900
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                items(messages, key = { it.id }) { m ->
                    val isUser = m.role == "user"
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
                        verticalAlignment = Alignment.Bottom
                    ) {
                        if (!isUser) {
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(Emerald600),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                            }
                            Spacer(modifier = Modifier.width(6.dp))
                        }
                        Surface(
                            color = if (isUser) Emerald600 else Color.White,
                            shape = RoundedCornerShape(16.dp),
                            border = if (isUser) null else BorderStroke(1.dp, Slate200),
                            modifier = Modifier.widthIn(max = 285.dp)
                        ) {
                            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp)) {
                                val imgModel = rememberImageModel(m.imageDataUrl.orEmpty())
                                if (!m.imageDataUrl.isNullOrBlank() && imgModel != null) {
                                    AsyncImage(
                                        model = imgModel,
                                        contentDescription = "Attached photo",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(150.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                    )
                                    Spacer(modifier = Modifier.height(6.dp))
                                } else if (m.hasImage) {
                                    Text(
                                        text = "[Image attached]",
                                        fontSize = 11.sp,
                                        color = if (isUser) Color.White.copy(alpha = 0.8f) else Slate500
                                    )
                                }
                                Text(
                                    text = m.text,
                                    fontSize = 13.sp,
                                    lineHeight = 19.sp,
                                    color = if (isUser) Color.White else Slate900
                                )
                                if (!isUser) {
                                    Spacer(modifier = Modifier.height(6.dp))
                                    HorizontalDivider(color = Slate100)
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.End
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .clickable {
                                                    val cb = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                    cb.setPrimaryClip(ClipData.newPlainText("JN AI Reply", m.text))
                                                    copiedId = m.id
                                                }
                                                .padding(top = 5.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(
                                                imageVector = if (copiedId == m.id) Icons.Default.Check else Icons.Default.ContentCopy,
                                                contentDescription = "Copy",
                                                tint = if (copiedId == m.id) Emerald600 else Slate500,
                                                modifier = Modifier.size(13.dp)
                                            )
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Text(
                                                text = if (copiedId == m.id) "Copied" else "Copy",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = if (copiedId == m.id) Emerald600 else Slate500
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (thinking) {
                item(key = "ai_thinking") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(28.dp)
                                .clip(RoundedCornerShape(9.dp))
                                .background(Emerald600),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                        }
                        Spacer(modifier = Modifier.width(6.dp))
                        Surface(
                            color = Color.White,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, Slate200)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                CircularProgressIndicator(
                                    color = Emerald600,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(14.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("JN AI is thinking...", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                            }
                        }
                    }
                }
            }

            if (!errorMsg.isNullOrBlank()) {
                item(key = "ai_error") {
                    Surface(
                        color = Rose50,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, Rose600.copy(alpha = 0.25f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = errorMsg.orEmpty(),
                                color = Rose600,
                                fontSize = 12.sp,
                                modifier = Modifier.weight(1f)
                            )
                            val retryData = lastRetry
                            if (retryData != null) {
                                TextButton(onClick = { sendPrompt(retryData.first, retryData.second, false) }) {
                                    Icon(Icons.Default.Refresh, contentDescription = null, tint = Rose600, modifier = Modifier.size(14.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Retry", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Rose600)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Composer
        Surface(color = Color.White, shadowElevation = 2.dp) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (!attachedImage.isNullOrBlank()) {
                    val thumbModel = rememberImageModel(attachedImage.orEmpty())
                    Box(modifier = Modifier.size(60.dp)) {
                        if (thumbModel != null) {
                            AsyncImage(
                                model = thumbModel,
                                contentDescription = "Selected photo",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(10.dp))
                            )
                        }
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .size(20.dp)
                                .clip(CircleShape)
                                .background(Slate900)
                                .clickable { attachedImage = null },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Default.Close, contentDescription = "Remove", tint = Color.White, modifier = Modifier.size(12.dp))
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Surface(
                        color = Slate100,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .size(44.dp)
                            .clickable(enabled = !attaching) {
                                photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (attaching) {
                                CircularProgressIndicator(color = Emerald600, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                            } else {
                                Icon(Icons.Default.Image, contentDescription = "Attach photo", tint = Slate700, modifier = Modifier.size(20.dp))
                            }
                        }
                    }
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it.take(4000) },
                        placeholder = { Text("Ask JN AI anything...", fontSize = 13.sp) },
                        maxLines = 3,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp)
                    )
                    val canSend = !thinking && (draft.isNotBlank() || !attachedImage.isNullOrBlank())
                    Surface(
                        color = if (canSend) Emerald600 else Slate200,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .size(44.dp)
                            .clickable(enabled = canSend) { sendPrompt(draft, attachedImage, true) }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (thinking) {
                                CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                            } else {
                                Icon(
                                    Icons.AutoMirrored.Filled.Send,
                                    contentDescription = "Send",
                                    tint = if (canSend) Color.White else Slate500,
                                    modifier = Modifier.size(19.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
