package com.jnconnect.app.ui.screens

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.MailOutline
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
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
import androidx.compose.runtime.derivedStateOf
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.Page
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.MusicAudioPlayerBanner
import com.jnconnect.app.ui.components.AnimatedReactionEmoji
import com.jnconnect.app.ui.components.ReactionBadgesRow
import com.jnconnect.app.ui.components.ReactionPickerBar
import com.jnconnect.app.ui.components.UserAvatar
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PagesScreen(
    currentUser: PublicProfile,
    pages: List<Page>,
    posts: List<Post>,
    followingPageIds: Set<String>,
    likedPostIds: Set<String>,
    postReactions: Map<String, String> = emptyMap(),
    blockedUids: Set<String>,
    selectedPageId: String?,
    soundOn: Boolean,
    repository: JnRepository,
    onCreatePageInProfile: () -> Unit = {},
    onSelectPage: (String?) -> Unit,
    onToggleFollowPage: (Page) -> Unit,
    onCreatePostAsPage: (Page, String) -> Unit,
    onToggleLike: (Post) -> Unit,
    onToggleReaction: (Post, String) -> Unit = { _, _ -> },
    onOpenComments: (Post) -> Unit,
    onDeletePost: (Post) -> Unit,
    onToggleSound: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var filterTab by remember { mutableStateOf("discover") }
    var searchQuery by remember { mutableStateOf("") }
    var editorOpen by remember { mutableStateOf(false) }
    var editingPage by remember { mutableStateOf<Page?>(null) }
    var confirmDeleteId by remember { mutableStateOf<String?>(null) }
    var deletingPage by remember { mutableStateOf(false) }
    var messagingPage by remember { mutableStateOf<Page?>(null) }

    val visiblePages = remember(pages, blockedUids, followingPageIds, currentUser.uid, filterTab, searchQuery) {
        val q = searchQuery.trim().lowercase()
        pages.filter { page ->
            if (page.ownerUid in blockedUids && page.ownerUid != currentUser.uid) return@filter false
            val matchesFilter = when (filterTab) {
                "mine" -> page.ownerUid == currentUser.uid
                "following" -> page.id in followingPageIds
                else -> true
            }
            if (!matchesFilter) return@filter false
            if (q.isEmpty()) return@filter true
            page.name.lowercase().contains(q) ||
                page.handle.lowercase().contains(q) ||
                page.category.lowercase().contains(q) ||
                page.bio.lowercase().contains(q)
        }
    }

    val myPagesCount = remember(pages, currentUser.uid) {
        pages.count { it.ownerUid == currentUser.uid }
    }
    val followingCount = remember(pages, followingPageIds) {
        pages.count { it.id in followingPageIds }
    }

    val activePage = remember(pages, selectedPageId) {
        selectedPageId?.let { id -> pages.firstOrNull { it.id == id } }
    }

    if (activePage != null) {
        PageDetailContent(
            currentUser = currentUser,
            page = activePage,
            posts = posts,
            isFollowing = activePage.id in followingPageIds,
            likedPostIds = likedPostIds,
            postReactions = postReactions,
            soundOn = soundOn,
            confirmingDelete = confirmDeleteId == activePage.id,
            deleting = deletingPage,
            onBack = {
                confirmDeleteId = null
                onSelectPage(null)
            },
            onToggleFollow = { onToggleFollowPage(activePage) },
            onEdit = {
                editingPage = activePage
                editorOpen = true
            },
            onRequestDelete = { confirmDeleteId = activePage.id },
            onCancelDelete = { confirmDeleteId = null },
            onConfirmDelete = {
                scope.launch {
                    deletingPage = true
                    runCatching { repository.deletePage(currentUser.uid, activePage) }
                        .onSuccess {
                            confirmDeleteId = null
                            onSelectPage(null)
                        }
                    deletingPage = false
                }
            },
            onCreatePostAsPage = { type -> onCreatePostAsPage(activePage, type) },
            onOpenMessages = { messagingPage = activePage },
            onToggleLike = onToggleLike,
            onToggleReaction = onToggleReaction,
            onOpenComments = onOpenComments,
            onDeletePost = onDeletePost,
            onToggleSound = onToggleSound
        )
    } else {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(SurfaceBg),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "pages_header") {
                JnCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Pages", fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, color = Slate900)
                            Text(
                                "Explore public Pages for brands, shops, creator hubs, and communities.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                        }
                        Spacer(modifier = Modifier.width(10.dp))
                        Button(
                            onClick = onCreatePageInProfile,
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Emerald600, contentColor = Color.White),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Create in Profile", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = Slate500) },
                        placeholder = { Text("Search Pages by name, @handle, or category...") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = filterTab == "discover",
                            onClick = { filterTab = "discover" },
                            label = { Text("Discover (${pages.size})", fontSize = 12.sp) }
                        )
                        FilterChip(
                            selected = filterTab == "mine",
                            onClick = { filterTab = "mine" },
                            label = { Text("Your Pages ($myPagesCount)", fontSize = 12.sp) }
                        )
                        FilterChip(
                            selected = filterTab == "following",
                            onClick = { filterTab = "following" },
                            label = { Text("Following ($followingCount)", fontSize = 12.sp) }
                        )
                    }
                }
            }

            if (visiblePages.isEmpty()) {
                item(key = "pages_empty") {
                    JnCard {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 18.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(52.dp)
                                    .background(Emerald50, RoundedCornerShape(16.dp)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Default.Flag, contentDescription = null, tint = Emerald700, modifier = Modifier.size(26.dp))
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = when (filterTab) {
                                    "mine" -> "You haven't created a Page yet"
                                    "following" -> "Not following any Pages yet"
                                    else -> "No matching Pages"
                                },
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp,
                                color = Slate900
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Launch a Page with its own @handle, followers, and public updates.",
                                fontSize = 12.sp,
                                color = Slate500
                            )
                            Spacer(modifier = Modifier.height(14.dp))
                            JnPrimaryButton(
                                text = "Create Page in Profile",
                                onClick = onCreatePageInProfile
                            )
                        }
                    }
                }
            } else {
                items(visiblePages, key = { it.id }) { page ->
                    val isOwner = page.ownerUid == currentUser.uid
                    val isFollowing = page.id in followingPageIds

                    Surface(
                        shape = RoundedCornerShape(22.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, Slate200),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelectPage(page.id) }
                    ) {
                        Column {
                            val coverModel = rememberImageModel(page.coverUrl)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(92.dp)
                                    .background(
                                        Brush.linearGradient(
                                            listOf(Emerald700, Emerald600, Slate900)
                                        )
                                    )
                            ) {
                                if (coverModel != null) {
                                    AsyncImage(
                                        model = coverModel,
                                        contentDescription = page.name,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                }
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = Color.Black.copy(alpha = 0.55f),
                                    modifier = Modifier
                                        .align(Alignment.TopStart)
                                        .padding(10.dp)
                                ) {
                                    Text(
                                        text = page.category,
                                        color = Color.White,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                            }

                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        UserAvatar(avatarUrl = page.avatarUrl, name = page.name, size = 46.dp)
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Column {
                                            Text(
                                                text = page.name,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 15.sp,
                                                color = Slate900,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = "@${page.handle}",
                                                fontSize = 12.sp,
                                                color = Slate500,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }

                                    Spacer(modifier = Modifier.width(8.dp))

                                    if (isOwner) {
                                        Surface(shape = RoundedCornerShape(10.dp), color = Emerald50) {
                                            Text(
                                                text = "Your Page",
                                                color = Emerald700,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp)
                                            )
                                        }
                                    } else {
                                        Button(
                                            onClick = { onToggleFollowPage(page) },
                                            shape = RoundedCornerShape(12.dp),
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = if (isFollowing) Slate100 else Emerald600,
                                                contentColor = if (isFollowing) Slate700 else Color.White
                                            ),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                        ) {
                                            Text(
                                                text = if (isFollowing) "Following" else "Follow",
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                        }
                                    }
                                }

                                if (page.bio.isNotBlank()) {
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(
                                        text = page.bio,
                                        fontSize = 13.sp,
                                        color = Slate700,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }

                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    text = "${page.followersCount} followers · ${page.postsCount} posts" +
                                        if (page.location.isNotBlank()) " · ${page.location}" else "",
                                    fontSize = 11.sp,
                                    color = Slate500
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (editorOpen && editingPage != null) {
        PageEditorBottomSheet(
            currentUser = currentUser,
            initialPage = editingPage,
            repository = repository,
            onDismiss = { editorOpen = false },
            onSaved = { savedId ->
                editorOpen = false
                if (savedId != null) onSelectPage(savedId)
            }
        )
    }

    val activeMsgPage = messagingPage
    if (activeMsgPage != null) {
        PageMessagesBottomSheet(
            page = activeMsgPage,
            currentUser = currentUser,
            repository = repository,
            onDismiss = { messagingPage = null }
        )
    }
}

@Composable
private fun PageDetailContent(
    currentUser: PublicProfile,
    page: Page,
    posts: List<Post>,
    isFollowing: Boolean,
    likedPostIds: Set<String>,
    postReactions: Map<String, String> = emptyMap(),
    soundOn: Boolean,
    confirmingDelete: Boolean,
    deleting: Boolean,
    onBack: () -> Unit,
    onToggleFollow: () -> Unit,
    onEdit: () -> Unit,
    onRequestDelete: () -> Unit,
    onCancelDelete: () -> Unit,
    onConfirmDelete: () -> Unit,
    onCreatePostAsPage: (String) -> Unit,
    onOpenMessages: () -> Unit = {},
    onToggleLike: (Post) -> Unit,
    onToggleReaction: (Post, String) -> Unit = { _, _ -> },
    onOpenComments: (Post) -> Unit,
    onDeletePost: (Post) -> Unit,
    onToggleSound: () -> Unit
) {
    val context = LocalContext.current
    val isOwner = page.ownerUid == currentUser.uid
    val pagePosts = remember(posts, page.id) {
        posts.filter { it.pageId == page.id }
    }
    val listState = rememberLazyListState()

    val activeVideoPostId by remember(pagePosts) {
        derivedStateOf {
            val layoutInfo = listState.layoutInfo
            val viewportCenter = (layoutInfo.viewportStartOffset + layoutInfo.viewportEndOffset) / 2
            var bestPostId: String? = null
            var bestDistance = Int.MAX_VALUE
            for (item in layoutInfo.visibleItemsInfo) {
                val key = item.key as? String ?: continue
                val post = pagePosts.firstOrNull { it.id == key } ?: continue
                if (post.mediaType != "video" || post.mediaUrl.isBlank()) continue
                val itemCenter = item.offset + item.size / 2
                val dist = abs(itemCenter - viewportCenter)
                if (dist < bestDistance) {
                    bestDistance = dist
                    bestPostId = post.id
                }
            }
            bestPostId
        }
    }

    LazyColumn(
        state = listState,
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item(key = "page_back") {
            TextButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = null, tint = Slate700, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Back to All Pages", color = Slate700, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            }
        }

        item(key = "page_hero") {
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Slate200),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column {
                    val coverModel = rememberImageModel(page.coverUrl)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(140.dp)
                            .background(Brush.linearGradient(listOf(Emerald700, Emerald600, Slate900)))
                    ) {
                        if (coverModel != null) {
                            AsyncImage(
                                model = coverModel,
                                contentDescription = page.name,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                        }
                    }

                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f)
                            ) {
                                UserAvatar(avatarUrl = page.avatarUrl, name = page.name, size = 58.dp)
                                Spacer(modifier = Modifier.width(12.dp))
                                Column {
                                    Text(page.name, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, color = Slate900)
                                    Text("@${page.handle} · ${page.category}", fontSize = 12.sp, color = Slate500)
                                }
                            }
                        }

                        if (page.bio.isNotBlank()) {
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(page.bio, fontSize = 13.sp, color = Slate700, lineHeight = 19.sp)
                        }

                        Spacer(modifier = Modifier.height(10.dp))
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("${page.followersCount} followers", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Slate900)
                            Text("${page.postsCount} posts", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Slate900)
                            if (page.location.isNotBlank()) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.LocationOn, contentDescription = null, tint = Slate500, modifier = Modifier.size(13.dp))
                                    Spacer(modifier = Modifier.width(2.dp))
                                    Text(page.location, fontSize = 12.sp, color = Slate500)
                                }
                            }
                        }

                        if (page.website.isNotBlank()) {
                            Spacer(modifier = Modifier.height(6.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.clickable {
                                    runCatching {
                                        val parsed = Uri.parse(page.website.trim())
                                        val scheme = parsed.scheme?.lowercase()
                                        if ((scheme == "https" || scheme == "http") && !parsed.host.isNullOrBlank()) {
                                            val intent = Intent(Intent.ACTION_VIEW, parsed)
                                            context.startActivity(intent)
                                        }
                                    }
                                }
                            ) {
                                Icon(Icons.Default.Language, contentDescription = null, tint = Emerald700, modifier = Modifier.size(14.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = page.website.removePrefix("https://").removePrefix("http://"),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Emerald700,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(14.dp))
                        if (isOwner) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = { onCreatePostAsPage("photo") },
                                    shape = RoundedCornerShape(12.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = Emerald600, contentColor = Color.White),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Post on Page", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                                OutlinedButton(
                                    onClick = onEdit,
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(15.dp), tint = Slate700)
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Edit", fontSize = 12.sp, color = Slate700)
                                }
                                IconButton(
                                    onClick = onRequestDelete,
                                    modifier = Modifier
                                        .size(40.dp)
                                        .background(Rose50, RoundedCornerShape(12.dp))
                                ) {
                                    Icon(Icons.Default.DeleteOutline, contentDescription = "Delete Page", tint = Rose600, modifier = Modifier.size(18.dp))
                                }
                            }

                            if (confirmingDelete) {
                                Spacer(modifier = Modifier.height(10.dp))
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = Rose50,
                                    border = BorderStroke(1.dp, Rose600.copy(alpha = 0.25f)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(
                                            text = "Delete @${page.handle}?",
                                            color = Rose600,
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 12.sp,
                                            modifier = Modifier.weight(1f)
                                        )
                                        TextButton(onClick = onCancelDelete, enabled = !deleting) {
                                            Text("Cancel", color = Slate700, fontSize = 12.sp)
                                        }
                                        Button(
                                            onClick = onConfirmDelete,
                                            enabled = !deleting,
                                            colors = ButtonDefaults.buttonColors(containerColor = Rose600, contentColor = Color.White),
                                            shape = RoundedCornerShape(10.dp),
                                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                        ) {
                                            Text(if (deleting) "Deleting..." else "Delete", fontSize = 12.sp)
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            OutlinedButton(
                                onClick = onOpenMessages,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Default.MailOutline, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Page Inbox", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                            }
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Box(modifier = Modifier.weight(1f)) {
                                    JnPrimaryButton(
                                        text = if (isFollowing) "Following Page" else "Follow Page",
                                        onClick = onToggleFollow,
                                        containerColor = if (isFollowing) Slate700 else Emerald600
                                    )
                                }
                                OutlinedButton(
                                    onClick = onOpenMessages,
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.height(48.dp)
                                ) {
                                    Icon(Icons.Default.MailOutline, contentDescription = null, tint = Emerald700, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Message", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Emerald700)
                                }
                            }
                        }
                    }
                }
            }
        }

        if (pagePosts.isEmpty()) {
            item(key = "page_posts_empty") {
                JnCard {
                    Text("No posts on this Page yet", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = if (isOwner) "Tap 'Post on Page' above to publish an update, photo, or reel as ${page.name}."
                        else "Follow this Page to see upcoming posts and reels.",
                        fontSize = 12.sp,
                        color = Slate500
                    )
                }
            }
        } else {
            items(pagePosts, key = { it.id }) { post ->
                val myReaction = postReactions[post.id]
                var showReactions by remember(post.id) { mutableStateOf(false) }
                val postOwner = post.authorUid == currentUser.uid

                JnCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            UserAvatar(avatarUrl = page.avatarUrl, name = page.name, size = 38.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Text(page.name, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Slate900)
                                Text(
                                    text = "@${page.handle} · ${Validation.formatRelativeTime(post.createdAt)} · by ${post.authorName}",
                                    fontSize = 11.sp,
                                    color = Slate500,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        if (postOwner) {
                            IconButton(onClick = { onDeletePost(post) }) {
                                Icon(Icons.Default.DeleteOutline, contentDescription = "Delete post", tint = Slate500)
                            }
                        }
                    }

                    if (post.caption.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(post.caption, fontSize = 14.sp, lineHeight = 20.sp, color = Slate900)
                    }

                    if (post.mediaType == "photo" && post.mediaUrl.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        AsyncImage(
                            model = rememberImageModel(post.mediaUrl),
                            contentDescription = post.caption,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 400.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(Slate100)
                        )
                        if (post.musicUrl.isNotBlank()) {
                            Spacer(modifier = Modifier.height(8.dp))
                            MusicAudioPlayerBanner(
                                musicTitle = post.musicTitle,
                                musicArtist = post.musicArtist,
                                musicUrl = post.musicUrl,
                                autoPlayWhenActive = false,
                                soundOn = soundOn,
                                onToggleSound = onToggleSound
                            )
                        }
                    } else if (post.mediaType == "video" && post.mediaUrl.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        VisibilityVideoPlayer(
                            mediaUrl = post.mediaUrl,
                            isActive = activeVideoPostId == post.id,
                            soundOn = soundOn,
                            onToggleSound = onToggleSound,
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(4f / 5f)
                                .clip(RoundedCornerShape(16.dp))
                        )
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    ReactionBadgesRow(
                        reactionCounts = post.reactionCounts,
                        totalLikes = post.likesCount,
                        onClick = { showReactions = !showReactions }
                    )

                    if (showReactions) {
                        Spacer(modifier = Modifier.height(6.dp))
                        ReactionPickerBar(
                            currentReaction = myReaction,
                            onSelectEmoji = { emoji ->
                                onToggleReaction(post, emoji)
                                showReactions = false
                            }
                        )
                    }

                    Spacer(modifier = Modifier.height(6.dp))
                    HorizontalDivider(color = Slate200)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { showReactions = !showReactions }) {
                            if (!myReaction.isNullOrBlank()) {
                                AnimatedReactionEmoji(emoji = myReaction, fontSize = 16.sp)
                            } else {
                                Icon(
                                    imageVector = Icons.Default.FavoriteBorder,
                                    contentDescription = "React",
                                    tint = Slate700,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = if (myReaction != null) "Reacted" else "React",
                                color = if (myReaction != null) Emerald700 else Slate700,
                                fontSize = 12.sp,
                                fontWeight = if (myReaction != null) FontWeight.SemiBold else FontWeight.Normal
                            )
                        }
                        TextButton(onClick = { onOpenComments(post) }) {
                            Icon(
                                imageVector = Icons.Default.ChatBubbleOutline,
                                contentDescription = "Comment",
                                tint = Slate700,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("${post.commentsCount}", color = Slate700, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PageEditorBottomSheet(
    currentUser: PublicProfile,
    initialPage: Page?,
    repository: JnRepository,
    onDismiss: () -> Unit,
    onSaved: (String?) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isEditing = initialPage != null

    var name by remember(initialPage?.id) { mutableStateOf(initialPage?.name ?: "") }
    var handle by remember(initialPage?.id) { mutableStateOf(initialPage?.handle ?: "") }
    var handleTouched by remember(initialPage?.id) { mutableStateOf(isEditing) }
    var category by remember(initialPage?.id) { mutableStateOf(initialPage?.category ?: Validation.PAGE_CATEGORIES.first()) }
    var bio by remember(initialPage?.id) { mutableStateOf(initialPage?.bio ?: "") }
    var location by remember(initialPage?.id) { mutableStateOf(initialPage?.location ?: "") }
    var website by remember(initialPage?.id) { mutableStateOf(initialPage?.website ?: "") }
    var avatarUrl by remember(initialPage?.id) { mutableStateOf(initialPage?.avatarUrl ?: "") }
    var coverUrl by remember(initialPage?.id) { mutableStateOf(initialPage?.coverUrl ?: "") }
    var handleStatus by remember { mutableStateOf("idle") }
    var saving by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val dataUrl = runCatching {
                    repository.api.compressImageUriToDataUrl(context, uri, 512, 320_000)
                }.getOrNull()
                if (!dataUrl.isNullOrBlank()) {
                    avatarUrl = dataUrl
                } else {
                    errorMsg = "Could not process selected photo."
                }
            }
        }
    }

    val coverPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val dataUrl = runCatching {
                    repository.api.compressImageUriToDataUrl(context, uri, 1280, 420_000)
                }.getOrNull()
                if (!dataUrl.isNullOrBlank()) {
                    coverUrl = dataUrl
                } else {
                    errorMsg = "Could not process selected cover image."
                }
            }
        }
    }

    LaunchedEffect(handle) {
        val clean = Validation.sanitizeHandle(handle)
        if (clean.length < Validation.HANDLE_MIN || Validation.validateHandle(clean) != null) {
            handleStatus = "idle"
            return@LaunchedEffect
        }
        if (initialPage != null && clean == initialPage.handle) {
            handleStatus = "available"
            return@LaunchedEffect
        }
        handleStatus = "checking"
        delay(350L)
        val result = runCatching { repository.checkPageHandleAvailable(clean, initialPage?.handle) }
        handleStatus = result.fold(
            onSuccess = { ok -> if (ok) "available" else "taken" },
            onFailure = { "error" }
        )
    }

    ModalBottomSheet(onDismissRequest = { if (!saving) onDismiss() }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = if (isEditing) "Edit Page" else "Create a Page",
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    color = Slate900
                )
                IconButton(enabled = !saving, onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Slate700)
                }
            }
            Spacer(modifier = Modifier.height(8.dp))

            // Cover + Avatar preview & pickers
            val coverModel = rememberImageModel(coverUrl)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(104.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Brush.linearGradient(listOf(Emerald700, Emerald600, Slate900)))
                    .clickable(enabled = !saving) {
                        coverPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    }
            ) {
                if (coverModel != null) {
                    AsyncImage(
                        model = coverModel,
                        contentDescription = "Page cover",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = Color.Black.copy(alpha = 0.55f),
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(8.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.PhotoCamera, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Cover Photo", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .clickable(enabled = !saving) {
                            avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        }
                ) {
                    UserAvatar(avatarUrl = avatarUrl, name = name.ifBlank { "Page" }, size = 56.dp)
                }
                Spacer(modifier = Modifier.width(12.dp))
                Column {
                    OutlinedButton(
                        enabled = !saving,
                        onClick = {
                            avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        },
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(15.dp), tint = Slate700)
                        Spacer(modifier = Modifier.width(5.dp))
                        Text("Upload Page Photo", fontSize = 12.sp, color = Slate700)
                    }
                    Text("Shown beside posts created by this Page", fontSize = 11.sp, color = Slate500)
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
            OutlinedTextField(
                value = name,
                onValueChange = { next ->
                    val clipped = next.take(Validation.PAGE_NAME_MAX)
                    name = clipped
                    if (!isEditing && !handleTouched) {
                        handle = Validation.sanitizeHandle(clipped.replace(" ", "_"))
                    }
                },
                label = { Text("Page Name") },
                placeholder = { Text("e.g. Lagos Tech Hub") },
                singleLine = true,
                enabled = !saving,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = handle,
                onValueChange = { next ->
                    handleTouched = true
                    handle = Validation.sanitizeHandle(next)
                },
                label = { Text("Page @handle") },
                prefix = { Text("@") },
                singleLine = true,
                enabled = !saving,
                shape = RoundedCornerShape(14.dp),
                supportingText = {
                    val label = when (handleStatus) {
                        "checking" -> "Checking availability..."
                        "available" -> "@$handle is available"
                        "taken" -> "@$handle is already taken"
                        "error" -> "Couldn't check availability right now"
                        else -> "3–24 lowercase letters, numbers, or underscores"
                    }
                    Text(
                        text = label,
                        color = when (handleStatus) {
                            "available" -> Emerald700
                            "taken" -> Rose600
                            "error" -> Color(0xFFB45309)
                            else -> Slate500
                        }
                    )
                },
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(8.dp))
            Text("Category", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
            Spacer(modifier = Modifier.height(6.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Validation.PAGE_CATEGORIES.forEach { cat ->
                    FilterChip(
                        selected = category == cat,
                        onClick = { if (!saving) category = cat },
                        label = { Text(cat, fontSize = 12.sp) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = bio,
                onValueChange = { bio = it.take(Validation.BIO_MAX) },
                label = { Text("Description / Bio") },
                placeholder = { Text("Tell people what this Page is about...") },
                minLines = 2,
                maxLines = 4,
                enabled = !saving,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = location,
                    onValueChange = { location = it.take(Validation.LOCATION_MAX) },
                    label = { Text("Location") },
                    placeholder = { Text("Lagos, Nigeria") },
                    singleLine = true,
                    enabled = !saving,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f)
                )
                OutlinedTextField(
                    value = website,
                    onValueChange = { website = it.take(Validation.PAGE_WEBSITE_MAX) },
                    label = { Text("Website") },
                    placeholder = { Text("https://example.com") },
                    singleLine = true,
                    enabled = !saving,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f)
                )
            }

            if (!errorMsg.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(10.dp))
                Text(errorMsg!!, color = Rose600, fontSize = 12.sp)
            }

            Spacer(modifier = Modifier.height(14.dp))
            JnPrimaryButton(
                text = if (saving) (if (isEditing) "Saving..." else "Creating Page...") else (if (isEditing) "Save Changes" else "Create Page"),
                enabled = !saving && handleStatus != "taken",
                onClick = {
                    scope.launch {
                        saving = true
                        errorMsg = null
                        try {
                            if (initialPage != null) {
                                repository.updatePage(
                                    currentUser.uid, initialPage, name, handle, category,
                                    bio, location, website, avatarUrl, coverUrl
                                )
                                onSaved(initialPage.id)
                            } else {
                                val created = repository.createPage(
                                    currentUser, name, handle, category,
                                    bio, location, website, avatarUrl, coverUrl
                                )
                                onSaved(created.id)
                            }
                        } catch (err: Exception) {
                            errorMsg = err.message ?: "Unable to save Page."
                        } finally {
                            saving = false
                        }
                    }
                }
            )
            Spacer(modifier = Modifier.height(18.dp))
        }
    }
}
