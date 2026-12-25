package com.jnconnect.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.PlayArrow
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.data.ServerConfig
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
import com.jnconnect.app.ui.video.VisibilityVideoPlayer
import com.jnconnect.app.util.Validation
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

private data class AttachedAiObject(
    val kind: String,
    val fileName: String,
    val mimeType: String,
    val imageDataUrl: String? = null,
    val mediaUrl: String? = null,
    val documentText: String? = null,
    val documentDataUrl: String? = null
)

private val AI_QUICK_TASKS = listOf(
    AiQuickTask("solve", "Solve a problem", Icons.Default.Lightbulb, "Help me solve this problem step by step: "),
    AiQuickTask("caption", "Write a post caption", Icons.Default.Edit, "Write 3 engaging social media captions with hashtags for: "),
    AiQuickTask("business", "Reply to a customer", Icons.Default.WorkOutline, "Write a polite, professional customer reply for my business page about: "),
    AiQuickTask("math", "Math & study help", Icons.Default.Calculate, "Explain and solve this clearly step by step: "),
    AiQuickTask("translate", "Translate or polish", Icons.Default.Translate, "Improve the grammar and clarity (or translate) this message: "),
    AiQuickTask("draw", "Draw logo or picture", Icons.Default.AutoAwesome, "Draw a clean, detailed picture or logo of: "),
    AiQuickTask("edit_media", "Edit photo, video or file", Icons.Default.Edit, "Crop, blur, draw stickers/arrows, recolor, speed up, trim, animate photo, or edit an attached file.")
)

private fun editPresetsForKind(kind: String): List<Pair<String, String>> = when (kind) {
    "image" -> listOf(
        "Draw arrow/circle" to "Draw a bold red circle and arrow pointing to the main subject in this photo.",
        "Add sunglasses" to "Draw cool dark sunglasses on the face in this photo.",
        "Crop 1:1" to "Crop this photo to a clean 1:1 square.",
        "Blur face/object" to "Blur any visible face or sensitive text in this photo.",
        "Animate to Video" to "Animate this photo into a 5-second smooth zoom-in video.",
        "B&W Noir" to "Convert this photo to high-contrast black and white.",
        "Warm Cinematic" to "Apply a warm cinematic color grade with subtle vignette."
    )
    "video" -> listOf(
        "Draw frame/badge" to "Draw a clean gold border frame and badge label onto this video.",
        "9:16 Reel" to "Crop this video to vertical 9:16 Reel format.",
        "Trim first 5s" to "Trim this video to the first 5 seconds (0s to 5s).",
        "Speed 2x" to "Speed up this video to 2x playback speed.",
        "Slow-mo 0.5x" to "Make this video 0.5x slow motion.",
        "Mute audio" to "Remove audio and mute this video.",
        "Extract MP3" to "Extract the audio from this video as an MP3 file."
    )
    "audio" -> listOf(
        "Trim 0-10s" to "Trim this audio clip to the first 10 seconds.",
        "Speed 1.5x" to "Speed up this audio to 1.5x.",
        "Boost volume" to "Boost audio volume cleanly.",
        "Convert WAV" to "Convert this audio to WAV format."
    )
    else -> listOf(
        "Fix & polish" to "Fix any typos, formatting, or syntax errors and return the updated file.",
        "Make clean notes" to "Rewrite this file cleanly into concise bulleted notes.",
        "Translate Yoruba" to "Translate this file content into clear Yoruba."
    )
}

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
    if (clean.isEmpty()) return "Media question"
    return if (clean.length > 46) "${clean.take(45).trim()}…" else clean
}

private fun queryDisplayName(context: Context, uri: Uri, fallback: String): String {
    return runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0)?.takeIf { it.isNotBlank() } else null
        }
    }.getOrNull() ?: fallback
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
                mediaUrl = obj.optString("mediaUrl", "").ifBlank { null },
                mediaType = obj.optString("mediaType", "").ifBlank { null },
                fileName = obj.optString("fileName", "").ifBlank { null },
                editedMediaUrl = obj.optString("editedMediaUrl", "").ifBlank { null },
                editedMediaType = obj.optString("editedMediaType", "").ifBlank { null },
                editedFileName = obj.optString("editedFileName", "").ifBlank { null },
                editedTextPreview = obj.optString("editedTextPreview", "").ifBlank { null },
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
                        if (!m.mediaUrl.isNullOrBlank()) put("mediaUrl", m.mediaUrl)
                        if (!m.mediaType.isNullOrBlank()) put("mediaType", m.mediaType)
                        if (!m.fileName.isNullOrBlank()) put("fileName", m.fileName)
                        if (!m.editedMediaUrl.isNullOrBlank()) put("editedMediaUrl", m.editedMediaUrl)
                        if (!m.editedMediaType.isNullOrBlank()) put("editedMediaType", m.editedMediaType)
                        if (!m.editedFileName.isNullOrBlank()) put("editedFileName", m.editedFileName)
                        if (!m.editedTextPreview.isNullOrBlank()) put("editedTextPreview", m.editedTextPreview)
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
    var attachedObject by remember { mutableStateOf<AttachedAiObject?>(null) }
    var secondaryImage by remember { mutableStateOf<String?>(null) }
    var editMode by remember { mutableStateOf(false) }
    var attaching by remember { mutableStateOf(false) }
    var thinking by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var copiedId by remember { mutableStateOf<String?>(null) }
    var playingAiVideoId by remember { mutableStateOf<String?>(null) }
    var videoSoundOn by remember { mutableStateOf(true) }
    var lastRetry by remember { mutableStateOf<Triple<String, AttachedAiObject?, Boolean>?>(null) }
    var activeJob by remember { mutableStateOf<Job?>(null) }

    val mediaPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            attaching = true
            errorMsg = null
            scope.launch {
                runCatching {
                    val mime = context.contentResolver.getType(uri).orEmpty().lowercase(Locale.US)
                    val name = queryDisplayName(context, uri, if (mime.startsWith("video/")) "video.mp4" else "photo.jpg")
                    if (mime.startsWith("video/")) {
                        val uploaded = repository.uploadChatMedia(context, uri, "video") { }
                        editMode = true
                        AttachedAiObject(
                            kind = "video",
                            fileName = name,
                            mimeType = mime.ifBlank { "video/mp4" },
                            mediaUrl = uploaded
                        )
                    } else {
                        val dataUrl = repository.api.compressImageUriToDataUrl(context, uri, 1280, 420_000)
                        AttachedAiObject(
                            kind = "image",
                            fileName = name,
                            mimeType = mime.ifBlank { "image/jpeg" },
                            imageDataUrl = dataUrl
                        )
                    }
                }.onSuccess { obj ->
                    attachedObject = obj
                }.onFailure { err ->
                    errorMsg = err.message ?: "Unable to attach media."
                }
                attaching = false
            }
        }
    }

    val overlayPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            attaching = true
            errorMsg = null
            scope.launch {
                runCatching {
                    repository.api.compressImageUriToDataUrl(context, uri, 960, 280_000)
                }.onSuccess { dataUrl ->
                    secondaryImage = dataUrl
                    editMode = true
                }.onFailure { err ->
                    errorMsg = err.message ?: "Unable to attach overlay photo."
                }
                attaching = false
            }
        }
    }

    val filePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            attaching = true
            errorMsg = null
            scope.launch {
                runCatching {
                    val mime = context.contentResolver.getType(uri).orEmpty().lowercase(Locale.US)
                    val name = queryDisplayName(context, uri, "file")
                    val lowerName = name.lowercase(Locale.US)
                    when {
                        mime.startsWith("image/") -> {
                            val dataUrl = repository.api.compressImageUriToDataUrl(context, uri, 1280, 420_000)
                            AttachedAiObject(kind = "image", fileName = name, mimeType = mime, imageDataUrl = dataUrl)
                        }
                        mime.startsWith("video/") -> {
                            val uploaded = repository.uploadChatMedia(context, uri, "video") { }
                            editMode = true
                            AttachedAiObject(kind = "video", fileName = name, mimeType = mime, mediaUrl = uploaded)
                        }
                        mime.startsWith("audio/") || lowerName.endsWith(".mp3") || lowerName.endsWith(".wav") || lowerName.endsWith(".m4a") -> {
                            val uploaded = repository.uploadChatMedia(context, uri, "audio") { }
                            editMode = true
                            AttachedAiObject(kind = "audio", fileName = name, mimeType = mime.ifBlank { "audio/mpeg" }, mediaUrl = uploaded)
                        }
                        mime == "application/pdf" || lowerName.endsWith(".pdf") -> {
                            val bytes = withContext(Dispatchers.IO) {
                                context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                            } ?: throw IllegalStateException("Could not read PDF.")
                            if (bytes.size > 3_800_000) throw IllegalStateException("PDF must be under 3.8 MB.")
                            val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                            AttachedAiObject(
                                kind = "file",
                                fileName = name,
                                mimeType = "application/pdf",
                                documentDataUrl = "data:application/pdf;base64,$b64"
                            )
                        }
                        else -> {
                            val bytes = withContext(Dispatchers.IO) {
                                context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                            } ?: throw IllegalStateException("Could not read selected file.")
                            if (bytes.size > 150_000) throw IllegalStateException("Text/document file must be under 150 KB.")
                            editMode = true
                            AttachedAiObject(
                                kind = "file",
                                fileName = name,
                                mimeType = mime.ifBlank { "text/plain" },
                                documentText = bytes.toString(Charsets.UTF_8).take(100_000)
                            )
                        }
                    }
                }.onSuccess { obj ->
                    attachedObject = obj
                }.onFailure { err ->
                    errorMsg = err.message ?: "Unable to attach file."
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
        attachedObject = null
        secondaryImage = null
        editMode = false
        errorMsg = null
        lastRetry = null
        menuOpen = false
    }

    fun openTopic(topic: JnAiTopic) {
        activeJob?.cancel()
        activeTopicId = topic.id
        messages = topic.messages
        draft = ""
        attachedObject = null
        secondaryImage = null
        editMode = false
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

    fun sendPrompt(
        textRaw: String,
        attachedRaw: AttachedAiObject?,
        secondaryRaw: String?,
        forceEdit: Boolean,
        appendUserMsg: Boolean
    ) {
        val text = textRaw.trim()
        if ((text.isEmpty() && attachedRaw == null) || thinking) return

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
                text = text.ifBlank { "Attached ${attachedRaw?.fileName ?: attachedRaw?.kind ?: "object"}" },
                imageDataUrl = attachedRaw?.imageDataUrl,
                hasImage = attachedRaw?.kind == "image",
                mediaUrl = attachedRaw?.mediaUrl,
                mediaType = attachedRaw?.kind,
                fileName = attachedRaw?.fileName,
                createdAtMs = System.currentTimeMillis()
            )
            messages = messages + userMsg
            draft = ""
            attachedObject = null
            secondaryImage = null
        }

        lastRetry = Triple(text, attachedRaw, forceEdit)
        thinking = true
        val streamId = "ai_a_${System.currentTimeMillis()}"
        var insertedBubble = false
        val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
        val isMediaOp = attachedRaw != null ||
            forceEdit ||
            Regex("\\b(draw|sketch|paint|illustrate|design|create|generate|make|edit|animate)\\b", RegexOption.IGNORE_CASE)
                .containsMatchIn(text)

        val job = scope.launch {
            try {
                val result = withTimeout(if (isMediaOp) 185_000L else 36_000L) {
                    repository.streamJnAiAssistant(
                        message = text,
                        history = historyForApi,
                        imageDataUrl = attachedRaw?.imageDataUrl,
                        mediaUrl = attachedRaw?.mediaUrl,
                        mediaType = attachedRaw?.kind,
                        secondaryImageDataUrl = secondaryRaw,
                        documentText = attachedRaw?.documentText,
                        documentDataUrl = attachedRaw?.documentDataUrl,
                        fileName = attachedRaw?.fileName,
                        mimeType = attachedRaw?.mimeType,
                        editMode = forceEdit,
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
                            text = result.reply,
                            editedMediaUrl = result.editedMediaUrl,
                            editedMediaType = result.editedMediaType,
                            editedFileName = result.editedFileName,
                            editedTextPreview = result.editedTextPreview,
                            createdAtMs = System.currentTimeMillis()
                        )
                    } else {
                        messages = messages.map { m ->
                            if (m.id == streamId) {
                                m.copy(
                                    text = result.reply,
                                    editedMediaUrl = result.editedMediaUrl,
                                    editedMediaType = result.editedMediaType,
                                    editedFileName = result.editedFileName,
                                    editedTextPreview = result.editedTextPreview
                                )
                            } else m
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
                                    val userImgSrc = m.imageDataUrl ?: m.mediaUrl?.takeIf { m.mediaType == "image" }
                                    val imgModel = rememberImageModel(userImgSrc.orEmpty())
                                    if (!userImgSrc.isNullOrBlank() && imgModel != null) {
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
                                    } else if (!m.mediaUrl.isNullOrBlank() && m.mediaType == "video") {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(175.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(Color.Black)
                                                .clickable {
                                                    playingAiVideoId = if (playingAiVideoId == m.id) null else m.id
                                                }
                                        ) {
                                            VisibilityVideoPlayer(
                                                mediaUrl = m.mediaUrl,
                                                isActive = playingAiVideoId == m.id,
                                                soundOn = videoSoundOn,
                                                onToggleSound = { videoSoundOn = !videoSoundOn },
                                                modifier = Modifier.fillMaxSize(),
                                                cropFill = false,
                                                showBottomTimeline = true
                                            )
                                        }
                                        Spacer(modifier = Modifier.height(6.dp))
                                    } else if (!m.mediaUrl.isNullOrBlank() || !m.fileName.isNullOrBlank()) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(if (isUser) Color.White.copy(alpha = 0.16f) else Slate100)
                                                .padding(horizontal = 8.dp, vertical = 6.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (m.mediaType == "audio") Icons.Default.MusicNote else Icons.Default.Description,
                                                contentDescription = null,
                                                tint = if (isUser) Color.White else Emerald700,
                                                modifier = Modifier.size(16.dp)
                                            )
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text(
                                                text = m.fileName ?: "Attached ${m.mediaType ?: "object"}",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = if (isUser) Color.White else Slate900,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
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

                                    if (!isUser && !m.editedMediaUrl.isNullOrBlank()) {
                                        Spacer(modifier = Modifier.height(8.dp))
                                        when (m.editedMediaType) {
                                            "image" -> {
                                                val editedModel = rememberImageModel(m.editedMediaUrl)
                                                if (editedModel != null) {
                                                    AsyncImage(
                                                        model = editedModel,
                                                        contentDescription = "Edited photo",
                                                        contentScale = ContentScale.Fit,
                                                        modifier = Modifier
                                                            .fillMaxWidth()
                                                            .height(185.dp)
                                                            .clip(RoundedCornerShape(10.dp))
                                                            .background(Slate100)
                                                    )
                                                }
                                            }
                                            "video" -> {
                                                Box(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .height(200.dp)
                                                        .clip(RoundedCornerShape(10.dp))
                                                        .background(Color.Black)
                                                        .clickable {
                                                            playingAiVideoId = if (playingAiVideoId == m.id) null else m.id
                                                        }
                                                ) {
                                                    VisibilityVideoPlayer(
                                                        mediaUrl = m.editedMediaUrl,
                                                        isActive = playingAiVideoId == m.id,
                                                        soundOn = videoSoundOn,
                                                        onToggleSound = { videoSoundOn = !videoSoundOn },
                                                        modifier = Modifier.fillMaxSize(),
                                                        cropFill = false,
                                                        showBottomTimeline = true
                                                    )
                                                }
                                            }
                                            else -> {
                                                Surface(
                                                    color = SurfaceBg,
                                                    shape = RoundedCornerShape(10.dp),
                                                    border = BorderStroke(1.dp, Slate200)
                                                ) {
                                                    Column(modifier = Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                                            Icon(
                                                                imageVector = if (m.editedMediaType == "audio") Icons.Default.MusicNote else Icons.Default.Description,
                                                                contentDescription = null,
                                                                tint = Emerald700,
                                                                modifier = Modifier.size(16.dp)
                                                            )
                                                            Spacer(modifier = Modifier.width(6.dp))
                                                            Text(
                                                                text = m.editedFileName ?: "Edited output",
                                                                fontSize = 11.sp,
                                                                fontWeight = FontWeight.Bold,
                                                                color = Slate900,
                                                                maxLines = 1,
                                                                overflow = TextOverflow.Ellipsis
                                                            )
                                                        }
                                                        if (!m.editedTextPreview.isNullOrBlank()) {
                                                            Text(
                                                                text = m.editedTextPreview.take(400),
                                                                fontSize = 11.sp,
                                                                fontFamily = FontFamily.Monospace,
                                                                color = Slate700,
                                                                maxLines = 6,
                                                                overflow = TextOverflow.Ellipsis
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                        Spacer(modifier = Modifier.height(6.dp))
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Surface(
                                                color = Emerald600,
                                                shape = RoundedCornerShape(8.dp),
                                                modifier = Modifier.clickable {
                                                    val targetUrl = m.editedMediaUrl
                                                    val kind = m.editedMediaType ?: "file"
                                                    if (kind == "image" || kind == "video") {
                                                        notice = "Saving to gallery..."
                                                        scope.launch {
                                                            val (_, msg) = repository.downloadMediaToGallery(
                                                                context = context,
                                                                mediaUrl = targetUrl,
                                                                filenameBase = "jn-ai-${System.currentTimeMillis()}",
                                                                isVideo = kind == "video"
                                                            )
                                                            notice = msg
                                                        }
                                                    } else {
                                                        val full = Validation.resolveMediaUrl(targetUrl, ServerConfig.getApiBaseUrl())
                                                        val dl = "$full${if (full.contains("?")) "&" else "?"}download=1"
                                                        runCatching {
                                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(dl)))
                                                        }.onFailure {
                                                            notice = "Unable to open download link"
                                                        }
                                                    }
                                                }
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Icon(Icons.Default.Download, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
                                                    Spacer(modifier = Modifier.width(4.dp))
                                                    Text(
                                                        text = if (m.editedMediaType == "image" || m.editedMediaType == "video") "Save" else "Download",
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = Color.White
                                                    )
                                                }
                                            }
                                            Surface(
                                                color = Slate100,
                                                shape = RoundedCornerShape(8.dp),
                                                modifier = Modifier.clickable {
                                                    val type = m.editedMediaType ?: "file"
                                                    attachedObject = AttachedAiObject(
                                                        kind = type,
                                                        fileName = m.editedFileName ?: "edited_$type",
                                                        mimeType = when (type) {
                                                            "video" -> "video/mp4"
                                                            "audio" -> "audio/mpeg"
                                                            "image" -> "image/jpeg"
                                                            else -> "text/plain"
                                                        },
                                                        mediaUrl = if (type == "file") null else m.editedMediaUrl,
                                                        documentText = if (type == "file") m.editedTextPreview else null
                                                    )
                                                    editMode = true
                                                    notice = "Loaded for next edit"
                                                }
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = Emerald700, modifier = Modifier.size(13.dp))
                                                    Spacer(modifier = Modifier.width(4.dp))
                                                    Text("Edit again", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate900)
                                                }
                                            }
                                            if (m.editedMediaType == "video" || m.editedMediaType == "audio") {
                                                Surface(
                                                    color = Slate100,
                                                    shape = RoundedCornerShape(8.dp),
                                                    modifier = Modifier.clickable {
                                                        if (m.editedMediaType == "video") {
                                                            playingAiVideoId = if (playingAiVideoId == m.id) null else m.id
                                                        } else {
                                                            val full = Validation.resolveMediaUrl(m.editedMediaUrl, ServerConfig.getApiBaseUrl())
                                                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(full))) }
                                                        }
                                                    }
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                                        verticalAlignment = Alignment.CenterVertically
                                                    ) {
                                                        Icon(Icons.Default.PlayArrow, contentDescription = null, tint = Slate700, modifier = Modifier.size(13.dp))
                                                        Spacer(modifier = Modifier.width(2.dp))
                                                        Text("Play", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                                                    }
                                                }
                                            }
                                        }
                                    }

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
                                    val isCreatingOrEditing = editMode ||
                                        lastRetry?.second != null ||
                                        Regex("\\b(draw|sketch|paint|illustrate|design|create|generate|animate)\\b", RegexOption.IGNORE_CASE)
                                            .containsMatchIn(lastRetry?.first.orEmpty())
                                    Text(
                                        text = if (isCreatingOrEditing) "JN AI is creating or editing..." else "JN AI is replying...",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Slate700
                                    )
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
                                    TextButton(onClick = {
                                        sendPrompt(retryData.first, retryData.second, secondaryImage, retryData.third, false)
                                    }) {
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
                val activeObj = attachedObject
                if (activeObj != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Surface(
                            color = Slate100,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, Slate200)
                        ) {
                            Row(
                                modifier = Modifier.padding(start = 6.dp, top = 5.dp, bottom = 5.dp, end = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                if (activeObj.kind == "image" && (!activeObj.imageDataUrl.isNullOrBlank() || !activeObj.mediaUrl.isNullOrBlank())) {
                                    val thumbModel = rememberImageModel((activeObj.imageDataUrl ?: activeObj.mediaUrl).orEmpty())
                                    if (thumbModel != null) {
                                        AsyncImage(
                                            model = thumbModel,
                                            contentDescription = "Selected photo",
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier
                                                .size(38.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                        )
                                    }
                                } else {
                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(Emerald50),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            imageVector = when (activeObj.kind) {
                                                "video" -> Icons.Default.Movie
                                                "audio" -> Icons.Default.MusicNote
                                                else -> Icons.Default.Description
                                            },
                                            contentDescription = null,
                                            tint = Emerald700,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.width(6.dp))
                                Column(modifier = Modifier.widthIn(max = 110.dp)) {
                                    Text(
                                        text = activeObj.fileName,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Slate900,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = activeObj.kind.uppercase(Locale.US),
                                        fontSize = 9.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Slate500
                                    )
                                }
                                Spacer(modifier = Modifier.width(4.dp))
                                Icon(
                                    Icons.Default.Close,
                                    contentDescription = "Remove",
                                    tint = Slate700,
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clickable {
                                            attachedObject = null
                                            secondaryImage = null
                                            editMode = false
                                        }
                                )
                            }
                        }

                        if (activeObj.kind == "image" || activeObj.kind == "video") {
                            Surface(
                                color = if (!secondaryImage.isNullOrBlank()) Emerald50 else Slate100,
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, if (!secondaryImage.isNullOrBlank()) Emerald600 else Slate200),
                                modifier = Modifier.clickable(enabled = !attaching) {
                                    if (!secondaryImage.isNullOrBlank()) {
                                        secondaryImage = null
                                    } else {
                                        overlayPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                    }
                                }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(Icons.Default.Layers, contentDescription = null, tint = Emerald700, modifier = Modifier.size(14.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(
                                        text = if (!secondaryImage.isNullOrBlank()) "Overlay x" else "+Overlay",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Slate900
                                    )
                                }
                            }
                        }

                        Surface(
                            color = if (editMode) Emerald600 else Color.White,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, if (editMode) Emerald600 else Slate200),
                            modifier = Modifier.clickable { editMode = !editMode }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    Icons.Default.AutoAwesome,
                                    contentDescription = null,
                                    tint = if (editMode) Color.White else Emerald700,
                                    modifier = Modifier.size(14.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = if (editMode) "Edit ON" else "Edit",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (editMode) Color.White else Slate900
                                )
                            }
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        editPresetsForKind(activeObj.kind).forEach { (label, prompt) ->
                            Surface(
                                color = Emerald50,
                                shape = RoundedCornerShape(8.dp),
                                border = BorderStroke(1.dp, Emerald600.copy(alpha = 0.25f)),
                                modifier = Modifier.clickable {
                                    editMode = true
                                    draft = prompt
                                }
                            ) {
                                Text(
                                    text = label,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Emerald700,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                                )
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Surface(
                        color = Slate100,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .size(42.dp)
                            .clickable(enabled = !attaching) {
                                mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                            }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (attaching) {
                                CircularProgressIndicator(color = Emerald600, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                            } else {
                                Icon(Icons.Default.Image, contentDescription = "Attach photo or video", tint = Slate700, modifier = Modifier.size(19.dp))
                            }
                        }
                    }
                    Surface(
                        color = Slate100,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .size(42.dp)
                            .clickable(enabled = !attaching) {
                                filePicker.launch(arrayOf("audio/*", "application/pdf", "text/*", "application/json", "image/svg+xml"))
                            }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.Default.AttachFile, contentDescription = "Attach audio or document", tint = Slate700, modifier = Modifier.size(19.dp))
                        }
                    }
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it.take(4000) },
                        placeholder = {
                            Text(
                                text = if (attachedObject != null) "How should AI edit this ${attachedObject?.kind}?" else "Ask AI or attach photo/video/file...",
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        maxLines = 3,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp)
                    )
                    val canSend = !thinking && !attaching && (draft.isNotBlank() || attachedObject != null)
                    Surface(
                        color = if (canSend) Emerald600 else Slate200,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .size(42.dp)
                            .clickable(enabled = canSend) {
                                sendPrompt(draft, attachedObject, secondaryImage, editMode, true)
                            }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (thinking) {
                                CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                            } else {
                                Icon(
                                    Icons.AutoMirrored.Filled.Send,
                                    contentDescription = "Send",
                                    tint = if (canSend) Color.White else Slate500,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
