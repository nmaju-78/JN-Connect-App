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
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.WorkOutline
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import com.jnconnect.app.model.JnAiSettings
import com.jnconnect.app.model.JnAiTopic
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
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private const val MAX_AI_TOPICS = 60
private const val MAX_AI_MSGS_PER_TOPIC = 50
private const val PREFS_AI_TOPICS = "jn_ai_topics_v1"
private const val PREFS_AI_SETTINGS = "jn_ai_settings_v1"
private const val PREFS_AI_LEGACY = "jn_ai_history_v1"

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

private val AI_STYLE_OPTIONS = listOf(
    Triple("concise", "Quick & Short", "Fastest replies, crisp bullets"),
    Triple("balanced", "Balanced", "Clear answers with examples"),
    Triple("detailed", "Detailed", "Step-by-step explanations")
)

private val AI_LANGUAGE_OPTIONS = listOf(
    "english" to "English",
    "pidgin" to "Pidgin",
    "yoruba" to "Yoruba",
    "igbo" to "Igbo",
    "hausa" to "Hausa",
    "french" to "French"
)

private fun makeAiTopicTitle(text: String): String {
    val clean = text.replace(Regex("\\s+"), " ").trim()
    if (clean.isEmpty()) return "Photo question"
    return if (clean.length > 46) "${clean.take(45).trim()}…" else clean
}

private fun formatAiShortTime(ts: Long): String {
    if (ts <= 0L) return ""
    val diff = System.currentTimeMillis() - ts
    return when {
        diff < 60_000L -> "Just now"
        diff < 3_600_000L -> "${diff / 60_000L}m ago"
        diff < 86_400_000L -> "${diff / 3_600_000L}h ago"
        else -> SimpleDateFormat("MMM d", Locale.getDefault()).format(Date(ts))
    }
}

private fun formatAiTopicText(topic: JnAiTopic): String {
    val sb = StringBuilder()
    sb.append("Topic: ").append(topic.title).append("\n")
    sb.append("----------------------------------------\n")
    topic.messages.forEach { m ->
        sb.append(if (m.role == "user") "You: " else "JN AI: ")
            .append(m.text)
            .append("\n\n")
    }
    return sb.toString()
}

private fun loadAiSettings(context: Context, uid: String): JnAiSettings {
    return runCatching {
        val prefs = context.getSharedPreferences(PREFS_AI_SETTINGS, Context.MODE_PRIVATE)
        val raw = prefs.getString("settings_$uid", null) ?: return JnAiSettings()
        val obj = JSONObject(raw)
        val style = obj.optString("responseStyle", "concise")
        val lang = obj.optString("language", "english")
        val validStyles = setOf("concise", "balanced", "detailed")
        val validLangs = setOf("english", "pidgin", "yoruba", "igbo", "hausa", "french")
        JnAiSettings(
            autoSaveTopics = obj.optBoolean("autoSaveTopics", true),
            rememberContext = obj.optBoolean("rememberContext", true),
            responseStyle = if (style in validStyles) style else "concise",
            language = if (lang in validLangs) lang else "english"
        )
    }.getOrElse { JnAiSettings() }
}

private fun saveAiSettings(context: Context, uid: String, settings: JnAiSettings) {
    runCatching {
        val obj = JSONObject().apply {
            put("autoSaveTopics", settings.autoSaveTopics)
            put("rememberContext", settings.rememberContext)
            put("responseStyle", settings.responseStyle)
            put("language", settings.language)
        }
        context.getSharedPreferences(PREFS_AI_SETTINGS, Context.MODE_PRIVATE)
            .edit()
            .putString("settings_$uid", obj.toString())
            .apply()
    }
}

private fun parseAiMessagesArray(arr: JSONArray): List<JnAiMessage> {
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
    return out.takeLast(MAX_AI_MSGS_PER_TOPIC)
}

private fun loadAiTopics(context: Context, uid: String): List<JnAiTopic> {
    return runCatching {
        val prefs = context.getSharedPreferences(PREFS_AI_TOPICS, Context.MODE_PRIVATE)
        val raw = prefs.getString("topics_$uid", null)
        if (raw != null) {
            val arr = JSONArray(raw)
            val list = mutableListOf<JnAiTopic>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "")
                if (id.isBlank()) continue
                val msgs = parseAiMessagesArray(obj.optJSONArray("messages") ?: JSONArray())
                list.add(
                    JnAiTopic(
                        id = id,
                        title = obj.optString("title", "Saved topic").ifBlank { "Saved topic" },
                        pinned = obj.optBoolean("pinned", false),
                        messages = msgs,
                        createdAtMs = obj.optLong("createdAtMs", 0L),
                        updatedAtMs = obj.optLong("updatedAtMs", 0L)
                    )
                )
            }
            return list.take(MAX_AI_TOPICS)
        }
        // Migrate existing single flat chat history into first saved topic
        val legacyRaw = context.getSharedPreferences(PREFS_AI_LEGACY, Context.MODE_PRIVATE)
            .getString("history_$uid", "[]") ?: "[]"
        val legacyMsgs = parseAiMessagesArray(JSONArray(legacyRaw))
        if (legacyMsgs.isNotEmpty()) {
            val firstUser = legacyMsgs.firstOrNull { it.role == "user" }
            val ts = legacyMsgs.last().createdAtMs.takeIf { it > 0L } ?: System.currentTimeMillis()
            listOf(
                JnAiTopic(
                    id = "topic_$ts",
                    title = makeAiTopicTitle(firstUser?.text ?: "Previous chat"),
                    pinned = false,
                    messages = legacyMsgs,
                    createdAtMs = legacyMsgs.first().createdAtMs.takeIf { it > 0L } ?: ts,
                    updatedAtMs = ts
                )
            )
        } else {
            emptyList()
        }
    }.getOrElse { emptyList() }
}

private fun saveAiTopics(context: Context, uid: String, topics: List<JnAiTopic>) {
    runCatching {
        val arr = JSONArray()
        topics.take(MAX_AI_TOPICS).forEach { t ->
            val msgsArr = JSONArray()
            t.messages.takeLast(MAX_AI_MSGS_PER_TOPIC).forEach { m ->
                msgsArr.put(
                    JSONObject().apply {
                        put("id", m.id)
                        put("role", m.role)
                        put("text", m.text)
                        put("hasImage", m.hasImage || !m.imageDataUrl.isNullOrBlank())
                        put("createdAtMs", m.createdAtMs)
                    }
                )
            }
            arr.put(
                JSONObject().apply {
                    put("id", t.id)
                    put("title", t.title)
                    put("pinned", t.pinned)
                    put("messages", msgsArr)
                    put("createdAtMs", t.createdAtMs)
                    put("updatedAtMs", t.updatedAtMs)
                }
            )
        }
        context.getSharedPreferences(PREFS_AI_TOPICS, Context.MODE_PRIVATE)
            .edit()
            .putString("topics_$uid", arr.toString())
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
                .height(640.dp)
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

    var settings by remember(currentUser.uid) {
        mutableStateOf(loadAiSettings(context, currentUser.uid))
    }
    var topics by remember(currentUser.uid) {
        mutableStateOf(loadAiTopics(context, currentUser.uid))
    }
    var activeTopicId by remember(currentUser.uid) {
        mutableStateOf(topics.firstOrNull()?.id)
    }
    var messages by remember(currentUser.uid) {
        mutableStateOf(topics.firstOrNull()?.messages ?: emptyList())
    }

    var menuOpen by remember { mutableStateOf(false) }
    var menuTab by remember { mutableStateOf("topics") }
    var topicSearch by remember { mutableStateOf("") }
    var renamingId by remember { mutableStateOf<String?>(null) }
    var renameDraft by remember { mutableStateOf("") }
    var confirmClearAll by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }

    var draft by remember { mutableStateOf("") }
    var attachedImage by remember { mutableStateOf<String?>(null) }
    var attaching by remember { mutableStateOf(false) }
    var thinking by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var copiedId by remember { mutableStateOf<String?>(null) }
    var lastRetry by remember { mutableStateOf<Pair<String, String?>?>(null) }
    var activeJob by remember { mutableStateOf<Job?>(null) }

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

    LaunchedEffect(settings, currentUser.uid) {
        saveAiSettings(context, currentUser.uid, settings)
    }

    LaunchedEffect(topics, currentUser.uid) {
        saveAiTopics(context, currentUser.uid, topics)
    }

    LaunchedEffect(messages, activeTopicId, settings.autoSaveTopics) {
        val id = activeTopicId
        if (settings.autoSaveTopics && !id.isNullOrBlank() && messages.isNotEmpty()) {
            val now = System.currentTimeMillis()
            val firstUser = messages.firstOrNull { it.role == "user" }
            val idx = topics.indexOfFirst { it.id == id }
            topics = if (idx >= 0) {
                val copy = topics.toMutableList()
                copy[idx] = copy[idx].copy(
                    messages = messages.takeLast(MAX_AI_MSGS_PER_TOPIC),
                    updatedAtMs = now
                )
                copy
            } else {
                (listOf(
                    JnAiTopic(
                        id = id,
                        title = makeAiTopicTitle(firstUser?.text ?: "New topic"),
                        pinned = false,
                        messages = messages.takeLast(MAX_AI_MSGS_PER_TOPIC),
                        createdAtMs = messages.first().createdAtMs.takeIf { it > 0L } ?: now,
                        updatedAtMs = now
                    )
                ) + topics).take(MAX_AI_TOPICS)
            }
        }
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

    LaunchedEffect(notice) {
        if (notice != null) {
            delay(2000)
            notice = null
        }
    }

    fun startNewTopic() {
        activeJob?.cancel()
        activeTopicId = null
        messages = emptyList()
        draft = ""
        attachedImage = null
        errorMsg = null
        lastRetry = null
        menuOpen = false
    }

    fun openTopic(topic: JnAiTopic) {
        activeJob?.cancel()
        activeTopicId = topic.id
        messages = topic.messages
        draft = ""
        attachedImage = null
        errorMsg = null
        lastRetry = null
        menuOpen = false
    }

    fun saveCurrentTopicNow() {
        if (messages.isEmpty()) return
        val id = activeTopicId ?: "topic_${System.currentTimeMillis()}"
        val now = System.currentTimeMillis()
        val firstUser = messages.firstOrNull { it.role == "user" }
        activeTopicId = id
        val idx = topics.indexOfFirst { it.id == id }
        topics = if (idx >= 0) {
            val copy = topics.toMutableList()
            copy[idx] = copy[idx].copy(
                messages = messages.takeLast(MAX_AI_MSGS_PER_TOPIC),
                updatedAtMs = now
            )
            copy
        } else {
            (listOf(
                JnAiTopic(
                    id = id,
                    title = makeAiTopicTitle(firstUser?.text ?: "Saved topic"),
                    pinned = false,
                    messages = messages.takeLast(MAX_AI_MSGS_PER_TOPIC),
                    createdAtMs = messages.first().createdAtMs.takeIf { it > 0L } ?: now,
                    updatedAtMs = now
                )
            ) + topics).take(MAX_AI_TOPICS)
        }
        notice = "Topic saved"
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
        val historyForApi = if (settings.rememberContext) historyBase.takeLast(6) else emptyList()

        if (activeTopicId.isNullOrBlank() && settings.autoSaveTopics) {
            activeTopicId = "topic_${System.currentTimeMillis()}"
        }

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

        val job = scope.launch {
            try {
                val finalReply = withTimeout(32_000L) {
                    repository.streamJnAiAssistant(
                        message = text,
                        history = historyForApi,
                        imageDataUrl = imageRaw,
                        userName = currentUser.displayName,
                        style = settings.responseStyle,
                        language = settings.language,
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
        activeJob = job
    }

    val activeTopic = topics.firstOrNull { it.id == activeTopicId }
    val filteredTopics = remember(topics, topicSearch) {
        val q = topicSearch.trim().lowercase(Locale.getDefault())
        topics.filter { t ->
            q.isEmpty() ||
                t.title.lowercase(Locale.getDefault()).contains(q) ||
                t.messages.any { it.text.lowercase(Locale.getDefault()).contains(q) }
        }.sortedWith(compareByDescending<JnAiTopic> { it.pinned }.thenByDescending { it.updatedAtMs })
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

        // JN AI Header with Menu, New Topic & Settings
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Brush.horizontalGradient(listOf(Slate900, Color(0xFF064E3B), Slate900)))
                .padding(horizontal = 8.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                Box {
                    IconButton(onClick = {
                        menuTab = "topics"
                        menuOpen = !menuOpen
                    }) {
                        Icon(Icons.Default.Menu, contentDescription = "Topics & settings menu", tint = Color.White)
                    }
                    if (topics.isNotEmpty()) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(top = 6.dp, end = 4.dp)
                                .size(16.dp)
                                .clip(CircleShape)
                                .background(Color(0xFF34D399)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = if (topics.size > 99) "99" else topics.size.toString(),
                                color = Slate900,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Brush.linearGradient(listOf(Color(0xFF34D399), Color(0xFF0D9488)))),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                }
                Spacer(modifier = Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "JN AI Assistant",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = activeTopic?.title ?: if (settings.autoSaveTopics) "Auto-saving topics" else "Unsaved chat mode",
                        color = Color(0xFFA7F3D0),
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (messages.isNotEmpty() && !settings.autoSaveTopics) {
                    IconButton(onClick = { saveCurrentTopicNow() }) {
                        Icon(Icons.Default.BookmarkBorder, contentDescription = "Save topic", tint = Color.White)
                    }
                }
                IconButton(onClick = { startNewTopic() }) {
                    Icon(Icons.Default.Add, contentDescription = "New topic", tint = Color.White)
                }
                IconButton(onClick = {
                    menuTab = "settings"
                    menuOpen = true
                }) {
                    Icon(Icons.Default.Settings, contentDescription = "AI settings", tint = Color.White)
                }
                if (onClose != null) {
                    IconButton(onClick = onClose) {
                        Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                    }
                }
            }
        }

        // Content area + optional Menu Overlay Drawer
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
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
                                    text = "Tap the menu icon for saved topics & AI settings.",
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
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    CircularProgressIndicator(
                                        color = Emerald600,
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("JN AI is replying...", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Surface(
                                        color = Slate100,
                                        shape = RoundedCornerShape(6.dp),
                                        modifier = Modifier.clickable {
                                            activeJob?.cancel()
                                            thinking = false
                                            errorMsg = "Stopped waiting for a reply."
                                        }
                                    ) {
                                        Text(
                                            text = "Stop",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = Slate700,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                        )
                                    }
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

            // Status toast
            if (!notice.isNullOrBlank()) {
                Surface(
                    color = Slate900,
                    shape = RoundedCornerShape(50),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = 8.dp)
                ) {
                    Text(
                        text = notice.orEmpty(),
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                    )
                }
            }

            // Slide-over Menu Drawer (Saved Topics & AI Settings)
            if (menuOpen) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color.Black.copy(alpha = 0.35f))
                        .clickable { menuOpen = false }
                ) {
                    Surface(
                        color = Color.White,
                        shadowElevation = 8.dp,
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(0.84f)
                            .widthIn(max = 310.dp)
                            .clickable(enabled = false) {}
                    ) {
                        Column(modifier = Modifier.fillMaxSize()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(Slate100)
                                        .padding(3.dp),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Surface(
                                        color = if (menuTab == "topics") Color.White else Color.Transparent,
                                        shape = RoundedCornerShape(8.dp),
                                        modifier = Modifier
                                            .weight(1f)
                                            .clickable { menuTab = "topics" }
                                    ) {
                                        Text(
                                            text = "Topics (${topics.size})",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (menuTab == "topics") Emerald700 else Slate700,
                                            maxLines = 1,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)
                                        )
                                    }
                                    Surface(
                                        color = if (menuTab == "settings") Color.White else Color.Transparent,
                                        shape = RoundedCornerShape(8.dp),
                                        modifier = Modifier
                                            .weight(1f)
                                            .clickable { menuTab = "settings" }
                                    ) {
                                        Text(
                                            text = "Settings",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (menuTab == "settings") Emerald700 else Slate700,
                                            maxLines = 1,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)
                                        )
                                    }
                                }
                                IconButton(onClick = { menuOpen = false }, modifier = Modifier.size(32.dp)) {
                                    Icon(Icons.Default.Close, contentDescription = "Close menu", tint = Slate700, modifier = Modifier.size(18.dp))
                                }
                            }
                            HorizontalDivider(color = Slate200)

                            if (menuTab == "topics") {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Surface(
                                        color = Emerald600,
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { startNewTopic() }
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(vertical = 10.dp),
                                            horizontalArrangement = Arrangement.Center,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(Icons.Default.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text("Start New Topic", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                    OutlinedTextField(
                                        value = topicSearch,
                                        onValueChange = { topicSearch = it },
                                        placeholder = { Text("Search saved topics...", fontSize = 12.sp) },
                                        leadingIcon = {
                                            Icon(Icons.Default.Search, contentDescription = null, tint = Slate500, modifier = Modifier.size(16.dp))
                                        },
                                        singleLine = true,
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                                LazyColumn(
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    if (filteredTopics.isEmpty()) {
                                        item(key = "empty_topics") {
                                            Column(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(vertical = 28.dp),
                                                horizontalAlignment = Alignment.CenterHorizontally
                                            ) {
                                                Text(
                                                    text = if (topics.isEmpty()) "No saved topics yet" else "No matching topics",
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = Slate700
                                                )
                                                Spacer(modifier = Modifier.height(4.dp))
                                                Text(
                                                    text = "Every topic you discuss is saved here.",
                                                    fontSize = 11.sp,
                                                    color = Slate500
                                                )
                                            }
                                        }
                                    } else {
                                        items(filteredTopics, key = { it.id }) { topic ->
                                            val isActive = topic.id == activeTopicId
                                            val lastMsg = topic.messages.lastOrNull()
                                            Surface(
                                                color = if (isActive) Emerald50 else Color.White,
                                                shape = RoundedCornerShape(12.dp),
                                                border = BorderStroke(1.dp, if (isActive) Emerald600 else Slate200),
                                                modifier = Modifier.fillMaxWidth()
                                            ) {
                                                Column(modifier = Modifier.padding(10.dp)) {
                                                    if (renamingId == topic.id) {
                                                        Row(
                                                            verticalAlignment = Alignment.CenterVertically,
                                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                                        ) {
                                                            OutlinedTextField(
                                                                value = renameDraft,
                                                                onValueChange = { renameDraft = it.take(60) },
                                                                singleLine = true,
                                                                modifier = Modifier.weight(1f),
                                                                shape = RoundedCornerShape(8.dp)
                                                            )
                                                            IconButton(onClick = {
                                                                val trimmed = renameDraft.trim()
                                                                if (trimmed.isNotEmpty()) {
                                                                    topics = topics.map { t ->
                                                                        if (t.id == topic.id) t.copy(title = trimmed) else t
                                                                    }
                                                                }
                                                                renamingId = null
                                                                renameDraft = ""
                                                            }) {
                                                                Icon(Icons.Default.Check, contentDescription = "Save", tint = Emerald600)
                                                            }
                                                        }
                                                    } else {
                                                        Column(
                                                            modifier = Modifier
                                                                .fillMaxWidth()
                                                                .clickable { openTopic(topic) }
                                                        ) {
                                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                                if (topic.pinned) {
                                                                    Icon(Icons.Default.PushPin, contentDescription = null, tint = Emerald600, modifier = Modifier.size(13.dp))
                                                                    Spacer(modifier = Modifier.width(4.dp))
                                                                }
                                                                Text(
                                                                    text = topic.title,
                                                                    fontSize = 12.sp,
                                                                    fontWeight = FontWeight.Bold,
                                                                    color = Slate900,
                                                                    maxLines = 1,
                                                                    overflow = TextOverflow.Ellipsis,
                                                                    modifier = Modifier.weight(1f)
                                                                )
                                                            }
                                                            if (lastMsg != null) {
                                                                Text(
                                                                    text = (if (lastMsg.role == "user") "You: " else "AI: ") + lastMsg.text,
                                                                    fontSize = 11.sp,
                                                                    color = Slate500,
                                                                    maxLines = 1,
                                                                    overflow = TextOverflow.Ellipsis
                                                                )
                                                            }
                                                            Text(
                                                                text = "${topic.messages.size} msg${if (topic.messages.size == 1) "" else "s"} · ${formatAiShortTime(topic.updatedAtMs)}",
                                                                fontSize = 10.sp,
                                                                color = Slate500
                                                            )
                                                        }
                                                        Spacer(modifier = Modifier.height(6.dp))
                                                        HorizontalDivider(color = Slate100)
                                                        Row(
                                                            modifier = Modifier.fillMaxWidth(),
                                                            horizontalArrangement = Arrangement.End
                                                        ) {
                                                            IconButton(
                                                                onClick = {
                                                                    topics = topics.map { t ->
                                                                        if (t.id == topic.id) t.copy(pinned = !t.pinned) else t
                                                                    }
                                                                },
                                                                modifier = Modifier.size(28.dp)
                                                            ) {
                                                                Icon(
                                                                    Icons.Default.PushPin,
                                                                    contentDescription = if (topic.pinned) "Unpin" else "Pin",
                                                                    tint = if (topic.pinned) Emerald600 else Slate500,
                                                                    modifier = Modifier.size(14.dp)
                                                                )
                                                            }
                                                            IconButton(
                                                                onClick = {
                                                                    renamingId = topic.id
                                                                    renameDraft = topic.title
                                                                },
                                                                modifier = Modifier.size(28.dp)
                                                            ) {
                                                                Icon(Icons.Default.Edit, contentDescription = "Rename", tint = Slate500, modifier = Modifier.size(14.dp))
                                                            }
                                                            IconButton(
                                                                onClick = {
                                                                    val cb = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                                    cb.setPrimaryClip(ClipData.newPlainText(topic.title, formatAiTopicText(topic)))
                                                                    notice = "Topic copied"
                                                                },
                                                                modifier = Modifier.size(28.dp)
                                                            ) {
                                                                Icon(Icons.Default.ContentCopy, contentDescription = "Copy topic", tint = Slate500, modifier = Modifier.size(14.dp))
                                                            }
                                                            IconButton(
                                                                onClick = {
                                                                    topics = topics.filterNot { it.id == topic.id }
                                                                    if (activeTopicId == topic.id) {
                                                                        activeTopicId = null
                                                                        messages = emptyList()
                                                                    }
                                                                    notice = "Topic deleted"
                                                                },
                                                                modifier = Modifier.size(28.dp)
                                                            ) {
                                                                Icon(Icons.Default.DeleteOutline, contentDescription = "Delete", tint = Rose600, modifier = Modifier.size(14.dp))
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            } else {
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .verticalScroll(rememberScrollState())
                                        .padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    Surface(
                                        color = SurfaceBg,
                                        shape = RoundedCornerShape(12.dp),
                                        border = BorderStroke(1.dp, Slate200)
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 12.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text("Auto-save topics", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Slate900)
                                                Text("Save discussions on this phone", fontSize = 11.sp, color = Slate500)
                                            }
                                            Switch(
                                                checked = settings.autoSaveTopics,
                                                onCheckedChange = { settings = settings.copy(autoSaveTopics = it) },
                                                colors = SwitchDefaults.colors(checkedTrackColor = Emerald600)
                                            )
                                        }
                                    }

                                    Surface(
                                        color = SurfaceBg,
                                        shape = RoundedCornerShape(12.dp),
                                        border = BorderStroke(1.dp, Slate200)
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 12.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text("Remember context", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Slate900)
                                                Text("Off = fastest single-turn replies", fontSize = 11.sp, color = Slate500)
                                            }
                                            Switch(
                                                checked = settings.rememberContext,
                                                onCheckedChange = { settings = settings.copy(rememberContext = it) },
                                                colors = SwitchDefaults.colors(checkedTrackColor = Emerald600)
                                            )
                                        }
                                    }

                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text("Reply style", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Slate900)
                                        AI_STYLE_OPTIONS.forEach { (id, label, hint) ->
                                            val selected = settings.responseStyle == id
                                            Surface(
                                                color = if (selected) Emerald50 else Color.White,
                                                shape = RoundedCornerShape(10.dp),
                                                border = BorderStroke(1.dp, if (selected) Emerald600 else Slate200),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable { settings = settings.copy(responseStyle = id) }
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.SpaceBetween
                                                ) {
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Text(label, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Slate900)
                                                        Text(hint, fontSize = 11.sp, color = Slate500)
                                                    }
                                                    if (selected) {
                                                        Icon(Icons.Default.Check, contentDescription = null, tint = Emerald600, modifier = Modifier.size(16.dp))
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text("Reply language", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Slate900)
                                        AI_LANGUAGE_OPTIONS.chunked(2).forEach { pair ->
                                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                pair.forEach { (id, label) ->
                                                    val selected = settings.language == id
                                                    Surface(
                                                        color = if (selected) Emerald600 else Color.White,
                                                        shape = RoundedCornerShape(10.dp),
                                                        border = BorderStroke(1.dp, if (selected) Emerald600 else Slate200),
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .clickable { settings = settings.copy(language = id) }
                                                    ) {
                                                        Box(
                                                            contentAlignment = Alignment.Center,
                                                            modifier = Modifier.padding(vertical = 8.dp)
                                                        ) {
                                                            Text(
                                                                text = label,
                                                                fontSize = 12.sp,
                                                                fontWeight = FontWeight.SemiBold,
                                                                color = if (selected) Color.White else Slate700
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    HorizontalDivider(color = Slate200)

                                    Surface(
                                        color = Slate100,
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable {
                                                if (topics.isEmpty()) {
                                                    notice = "No saved topics yet"
                                                } else {
                                                    val allText = topics.joinToString("\n========================================\n\n") { formatAiTopicText(it) }
                                                    val cb = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                    cb.setPrimaryClip(ClipData.newPlainText("JN AI Topics", allText))
                                                    notice = "All topics copied"
                                                }
                                            }
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(vertical = 10.dp),
                                            horizontalArrangement = Arrangement.Center,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(Icons.Default.ContentCopy, contentDescription = null, tint = Slate700, modifier = Modifier.size(15.dp))
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text("Copy All Saved Topics", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Slate900)
                                        }
                                    }

                                    if (!confirmClearAll) {
                                        Surface(
                                            color = Rose50,
                                            shape = RoundedCornerShape(10.dp),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable(enabled = topics.isNotEmpty() || messages.isNotEmpty()) {
                                                    confirmClearAll = true
                                                }
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(vertical = 10.dp),
                                                horizontalArrangement = Arrangement.Center,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = Rose600, modifier = Modifier.size(15.dp))
                                                Spacer(modifier = Modifier.width(6.dp))
                                                Text("Clear All Saved Topics", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Rose600)
                                            }
                                        }
                                    } else {
                                        Surface(
                                            color = Rose50,
                                            shape = RoundedCornerShape(10.dp),
                                            border = BorderStroke(1.dp, Rose600.copy(alpha = 0.35f))
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(10.dp),
                                                verticalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                Text(
                                                    text = "Delete all ${topics.size} saved topics?",
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = Rose600
                                                )
                                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    Surface(
                                                        color = Color.White,
                                                        shape = RoundedCornerShape(8.dp),
                                                        border = BorderStroke(1.dp, Slate200),
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .clickable { confirmClearAll = false }
                                                    ) {
                                                        Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 7.dp)) {
                                                            Text("Cancel", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                                                        }
                                                    }
                                                    Surface(
                                                        color = Rose600,
                                                        shape = RoundedCornerShape(8.dp),
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .clickable {
                                                                topics = emptyList()
                                                                activeTopicId = null
                                                                messages = emptyList()
                                                                confirmClearAll = false
                                                                saveAiTopics(context, currentUser.uid, emptyList())
                                                                context.getSharedPreferences(PREFS_AI_LEGACY, Context.MODE_PRIVATE)
                                                                    .edit()
                                                                    .remove("history_${currentUser.uid}")
                                                                    .apply()
                                                                notice = "All topics cleared"
                                                            }
                                                    ) {
                                                        Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 7.dp)) {
                                                            Text("Delete All", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color.White)
                                                        }
                                                    }
                                                }
                                            }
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
