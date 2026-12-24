package com.jnconnect.app.ui.screens

import android.net.Uri
import android.provider.OpenableColumns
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
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.TextFields
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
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
import com.jnconnect.app.model.MusicCatalogTrack
import com.jnconnect.app.model.Page
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.MusicAudioPlayerBanner
import com.jnconnect.app.ui.components.MusicPickerPanel
import com.jnconnect.app.ui.components.MusicSelectionState
import com.jnconnect.app.ui.components.AnimatedReactionEmoji
import com.jnconnect.app.ui.components.ReactionBadgesRow
import com.jnconnect.app.ui.components.ReactionPickerBar
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.components.rememberImageModel
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.ReelsDark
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
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.math.abs

@Composable
private fun FeedSectionCard(
    modifier: Modifier = Modifier,
    horizontalPadding: androidx.compose.ui.unit.Dp = 14.dp,
    verticalPadding: androidx.compose.ui.unit.Dp = 12.dp,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(0.dp),
        color = Color.White,
        shadowElevation = 0.dp
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = horizontalPadding, vertical = verticalPadding),
            content = content
        )
    }
}

@Composable
fun FeedScreen(
    currentUser: PublicProfile,
    posts: List<Post>,
    profiles: List<PublicProfile>,
    followingIds: Set<String>,
    likedPostIds: Set<String>,
    postReactions: Map<String, String> = emptyMap(),
    blockedUids: Set<String>,
    soundOn: Boolean,
    activeLiveCount: Int = 0,
    storyGroups: List<StoryAuthorGroup> = emptyList(),
    onOpenCreateStory: () -> Unit = {},
    onOpenStoryGroup: (Int) -> Unit = {},
    onToggleSound: () -> Unit,
    onOpenCompose: (String) -> Unit,
    onOpenLive: () -> Unit = {},
    onOpenPages: (pageId: String?) -> Unit = {},
    onOpenFriends: () -> Unit = {},
    onToggleLike: (Post) -> Unit,
    onToggleReaction: (Post, String) -> Unit = { _, _ -> },
    onOpenComments: (Post) -> Unit,
    onDeletePost: (Post) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenChat: (PublicProfile) -> Unit,
    onOpenSendMoney: (PublicProfile) -> Unit,
    onViewProfile: (PublicProfile) -> Unit,
    onDownloadMedia: (Post) -> Unit = {}
) {
    var selectedFilter by remember { mutableStateOf("all") }
    var lightboxPost by remember { mutableStateOf<Post?>(null) }
    val firstName = remember(currentUser.displayName) {
        currentUser.displayName.trim().substringBefore(" ").ifBlank { "there" }
    }
    val visiblePosts = remember(posts, blockedUids, followingIds, currentUser.uid, selectedFilter) {
        posts.filter { post ->
            if (post.authorUid in blockedUids) return@filter false
            when (selectedFilter) {
                "following" -> post.authorUid in followingIds || post.authorUid == currentUser.uid
                "photos" -> post.mediaType == "photo"
                "videos" -> post.mediaType == "video"
                else -> true
            }
        }
    }
    val discoverPeople = remember(profiles, currentUser.uid, blockedUids) {
        profiles.filter { it.uid != currentUser.uid && it.uid !in blockedUids }
    }
    val listState = rememberLazyListState()

    // Strict visibility calculation: only the single visible video closest to viewport center plays
    val activeVideoPostId by remember(visiblePosts) {
        derivedStateOf {
            val layoutInfo = listState.layoutInfo
            val viewportCenter = (layoutInfo.viewportStartOffset + layoutInfo.viewportEndOffset) / 2
            var bestPostId: String? = null
            var bestDistance = Int.MAX_VALUE

            for (item in layoutInfo.visibleItemsInfo) {
                val key = item.key as? String ?: continue
                val post = visiblePosts.firstOrNull { it.id == key } ?: continue
                if (post.mediaType != "video" || post.mediaUrl.isBlank()) continue
                val itemCenter = item.offset + item.size / 2
                val visibleTop = maxOf(item.offset, layoutInfo.viewportStartOffset)
                val visibleBottom = minOf(item.offset + item.size, layoutInfo.viewportEndOffset)
                val visibleHeight = visibleBottom - visibleTop
                if (item.size <= 0 || visibleHeight < item.size * 0.45f) continue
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
        contentPadding = PaddingValues(top = 0.dp, bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        item(key = "composer_banner") {
            FeedSectionCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    UserAvatar(avatarUrl = currentUser.avatarUrl, name = currentUser.displayName, size = 40.dp)
                    Spacer(modifier = Modifier.width(12.dp))
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = Slate100,
                        modifier = Modifier
                            .weight(1f)
                            .clickable { onOpenCompose("text") }
                    ) {
                        Text(
                            text = "What's on your mind, $firstName?",
                            color = Slate500,
                            fontSize = 14.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
                        )
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))
                HorizontalDivider(color = Slate200)
                Spacer(modifier = Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    TextButton(
                        onClick = onOpenLive,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Sensors, contentDescription = null, modifier = Modifier.size(16.dp), tint = Rose600)
                        Spacer(modifier = Modifier.width(3.dp))
                        Text(
                            text = if (activeLiveCount > 0) "Live ($activeLiveCount)" else "Live",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Slate700,
                            maxLines = 1
                        )
                    }
                    TextButton(
                        onClick = { onOpenCompose("photo") },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Image, contentDescription = null, modifier = Modifier.size(16.dp), tint = Emerald700)
                        Spacer(modifier = Modifier.width(3.dp))
                        Text("Photo", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate700, maxLines = 1)
                    }
                    TextButton(
                        onClick = { onOpenCompose("video") },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Movie, contentDescription = null, modifier = Modifier.size(16.dp), tint = Emerald600)
                        Spacer(modifier = Modifier.width(3.dp))
                        Text("Reel", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate700, maxLines = 1)
                    }
                    TextButton(
                        onClick = { onOpenCompose("text") },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.TextFields, contentDescription = null, modifier = Modifier.size(16.dp), tint = Slate700)
                        Spacer(modifier = Modifier.width(3.dp))
                        Text("Write", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate700, maxLines = 1)
                    }
                }
            }
        }

        item(key = "stories_strip") {
            StoriesStrip(
                currentUser = currentUser,
                storyGroups = storyGroups,
                onOpenCreateStory = onOpenCreateStory,
                onOpenGroup = onOpenStoryGroup
            )
        }

        item(key = "feed_filters") {
            Surface(
                color = Color.White,
                shape = RoundedCornerShape(0.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf(
                        "all" to "All",
                        "following" to "Following",
                        "photos" to "Photos",
                        "videos" to "Videos"
                    ).forEach { (id, label) ->
                        FilterChip(
                            selected = selectedFilter == id,
                            onClick = { selectedFilter = id },
                            label = { Text(label, fontSize = 12.sp) }
                        )
                    }
                }
            }
        }

        if (discoverPeople.isNotEmpty()) {
            item(key = "add_friends_strip") {
                FeedSectionCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Add Friends",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            color = Slate900
                        )
                        Text(
                            text = "See All (${discoverPeople.size})",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Emerald700,
                            modifier = Modifier.clickable { onOpenFriends() }
                        )
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        discoverPeople.take(12).forEach { person ->
                            val isFollowing = person.uid in followingIds
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = Slate100,
                                border = BorderStroke(1.dp, Slate200),
                                modifier = Modifier.width(136.dp)
                            ) {
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        modifier = Modifier.clickable { onViewProfile(person) }
                                    ) {
                                        UserAvatar(
                                            avatarUrl = person.avatarUrl,
                                            name = person.displayName,
                                            size = 48.dp
                                        )
                                        Spacer(modifier = Modifier.height(6.dp))
                                        Text(
                                            text = person.displayName,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 12.sp,
                                            color = Slate900,
                                            maxLines = 1
                                        )
                                        Text(
                                            text = "@${person.handle}",
                                            fontSize = 10.sp,
                                            color = Slate500,
                                            maxLines = 1
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (isFollowing) Color.White else Emerald600,
                                        border = if (isFollowing) BorderStroke(1.dp, Slate200) else null,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { onToggleFollow(person) }
                                    ) {
                                        Box(
                                            modifier = Modifier.padding(vertical = 7.dp),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                text = if (isFollowing) "Unfollow" else "Follow",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (isFollowing) Rose600 else Color.White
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

        if (visiblePosts.isEmpty()) {
            item(key = "empty_feed") {
                FeedSectionCard {
                    Text(
                        text = "No posts yet",
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        color = Slate900
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Tap Photo or Video Reel above to publish the first moment.",
                        fontSize = 13.sp,
                        color = Slate500
                    )
                }
            }
        } else {
            items(visiblePosts, key = { it.id }) { post ->
                val authorProfile = remember(profiles, post.authorUid) {
                    profiles.firstOrNull { it.uid == post.authorUid } ?: PublicProfile(
                        uid = post.authorUid,
                        handle = post.authorHandle,
                        displayName = post.authorName,
                        avatarUrl = post.authorAvatar
                    )
                }
                val isOwner = post.authorUid == currentUser.uid
                val isFollowing = post.authorUid in followingIds
                val myReaction = postReactions[post.id]
                var showReactions by remember(post.id) { mutableStateOf(false) }

                FeedSectionCard(horizontalPadding = 0.dp, verticalPadding = 12.dp) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        val isPagePost = post.pageId.isNotBlank() && post.pageName.isNotBlank()
                        val displayAvatar = if (isPagePost) post.pageAvatar else post.authorAvatar
                        val displayName = if (isPagePost) post.pageName else post.authorName
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    if (isPagePost) onOpenPages(post.pageId)
                                    else onViewProfile(authorProfile)
                                }
                        ) {
                            UserAvatar(avatarUrl = displayAvatar, name = displayName, size = 40.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = displayName,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 14.sp,
                                        color = Slate900,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (isPagePost) {
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Surface(shape = RoundedCornerShape(6.dp), color = Emerald50) {
                                            Text(
                                                text = "Page",
                                                color = Emerald700,
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                                            )
                                        }
                                    }
                                }
                                Text(
                                    text = if (isPagePost) {
                                        "@${post.pageHandle} · ${Validation.formatRelativeTime(post.createdAt)} · by ${post.authorName}"
                                    } else {
                                        "@${post.authorHandle} · ${Validation.formatRelativeTime(post.createdAt)}"
                                    },
                                    fontSize = 11.sp,
                                    color = Slate500,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }

                        if (isOwner) {
                            IconButton(onClick = { onDeletePost(post) }) {
                                Icon(Icons.Default.DeleteOutline, contentDescription = "Delete post", tint = Slate500)
                            }
                        } else {
                            TextButton(onClick = { onToggleFollow(authorProfile) }) {
                                Text(
                                    text = if (isFollowing) "Following" else "Follow",
                                    color = if (isFollowing) Slate500 else Emerald700,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }

                    if (post.caption.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        val isShortStatus = post.mediaType == "text" && post.caption.length <= 140
                        Text(
                            text = post.caption,
                            fontSize = if (isShortStatus) 18.sp else 14.5.sp,
                            lineHeight = if (isShortStatus) 24.sp else 21.sp,
                            color = Slate900,
                            modifier = Modifier.padding(horizontal = 14.dp)
                        )
                    }

                    if (post.mediaType == "photo" && post.mediaUrl.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        val photoModel = rememberImageModel(post.mediaUrl)
                        AsyncImage(
                            model = photoModel,
                            contentDescription = post.caption,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 240.dp, max = 520.dp)
                                .background(Slate100)
                                .clickable { lightboxPost = post }
                        )
                        if (post.musicUrl.isNotBlank()) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Box(modifier = Modifier.padding(horizontal = 14.dp)) {
                                MusicAudioPlayerBanner(
                                    musicTitle = post.musicTitle,
                                    musicArtist = post.musicArtist,
                                    musicUrl = post.musicUrl,
                                    autoPlayWhenActive = false,
                                    soundOn = soundOn,
                                    onToggleSound = onToggleSound
                                )
                            }
                        }
                    } else if (post.mediaType == "video" && post.mediaUrl.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        VisibilityVideoPlayer(
                            mediaUrl = post.mediaUrl,
                            isActive = activeVideoPostId == post.id,
                            soundOn = soundOn,
                            onToggleSound = onToggleSound,
                            cropFill = true,
                            showBottomTimeline = false,
                            facebookFeedStyle = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(4f / 5f)
                        )
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    Box(modifier = Modifier.padding(horizontal = 14.dp)) {
                        ReactionBadgesRow(
                            reactionCounts = post.reactionCounts,
                            totalLikes = post.likesCount,
                            onClick = { showReactions = !showReactions }
                        )
                    }

                    if (showReactions) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Box(modifier = Modifier.padding(horizontal = 14.dp)) {
                            ReactionPickerBar(
                                currentReaction = myReaction,
                                onSelectEmoji = { emoji ->
                                    onToggleReaction(post, emoji)
                                    showReactions = false
                                }
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(6.dp))
                    HorizontalDivider(color = Slate200)
                    Spacer(modifier = Modifier.height(4.dp))

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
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
                                    contentDescription = "Comments",
                                    tint = Slate700,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("${post.commentsCount}", color = Slate700, fontSize = 12.sp)
                            }
                            if ((post.mediaType == "photo" || post.mediaType == "video") && post.mediaUrl.isNotBlank()) {
                                IconButton(onClick = { onDownloadMedia(post) }) {
                                    Icon(
                                        imageVector = Icons.Default.Download,
                                        contentDescription = if (post.mediaType == "video") "Download video" else "Download photo",
                                        tint = Emerald700,
                                        modifier = Modifier.size(19.dp)
                                    )
                                }
                            }
                        }

                        if (!isOwner) {
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                TextButton(onClick = { onOpenChat(authorProfile) }) {
                                    Text("Chat", fontSize = 12.sp, color = Slate700)
                                }
                                TextButton(onClick = { onOpenSendMoney(authorProfile) }) {
                                    Icon(
                                        Icons.Default.AccountBalanceWallet,
                                        contentDescription = null,
                                        tint = Emerald700,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Pay", fontSize = 12.sp, color = Emerald700, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    val activePhotoPost = lightboxPost
    if (activePhotoPost != null) {
        Dialog(
            onDismissRequest = { lightboxPost = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black)
                    .clickable { lightboxPost = null }
            ) {
                Row(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = { onDownloadMedia(activePhotoPost) },
                        modifier = Modifier
                            .size(44.dp)
                            .background(Color.White.copy(alpha = 0.16f), CircleShape)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Download,
                            contentDescription = "Download photo",
                            tint = Color.White
                        )
                    }
                    IconButton(
                        onClick = { lightboxPost = null },
                        modifier = Modifier
                            .size(44.dp)
                            .background(Color.White.copy(alpha = 0.16f), CircleShape)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = "Close photo",
                            tint = Color.White
                        )
                    }
                }

                AsyncImage(
                    model = rememberImageModel(activePhotoPost.mediaUrl),
                    contentDescription = activePhotoPost.caption,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 12.dp, vertical = 68.dp)
                )

                Column(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f))
                            )
                        )
                        .padding(horizontal = 18.dp, vertical = 20.dp)
                ) {
                    Text(
                        text = activePhotoPost.authorName,
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp
                    )
                    if (activePhotoPost.caption.isNotBlank()) {
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = activePhotoPost.caption,
                            color = Color.White.copy(alpha = 0.9f),
                            fontSize = 13.sp,
                            maxLines = 4,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ReelsScreen(
    currentUser: PublicProfile,
    posts: List<Post>,
    profiles: List<PublicProfile>,
    followingIds: Set<String>,
    likedPostIds: Set<String>,
    postReactions: Map<String, String> = emptyMap(),
    blockedUids: Set<String>,
    soundOn: Boolean,
    activeLiveCount: Int = 0,
    onToggleSound: () -> Unit,
    onOpenComposeVideo: () -> Unit,
    onOpenLive: () -> Unit = {},
    onToggleLike: (Post) -> Unit,
    onToggleReaction: (Post, String) -> Unit = { _, _ -> },
    onOpenComments: (Post) -> Unit,
    onToggleFollow: (PublicProfile) -> Unit,
    onOpenChat: (PublicProfile) -> Unit = {},
    onOpenSendMoney: (PublicProfile) -> Unit,
    onDeletePost: (Post) -> Unit = {},
    onDownloadMedia: (Post) -> Unit = {}
) {
    val reels = remember(posts, blockedUids) {
        posts.filter { it.mediaType == "video" && it.mediaUrl.isNotBlank() && it.authorUid !in blockedUids }
    }

    if (reels.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ReelsDark)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.TopCenter)
                    .statusBarsPadding(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Reels", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = Rose600,
                    modifier = Modifier.clickable(onClick = onOpenLive)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.Sensors, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                        Spacer(modifier = Modifier.width(5.dp))
                        Text(
                            text = if (activeLiveCount > 0) "Live ($activeLiveCount)" else "Live",
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text("No Video Reels Yet", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                Spacer(modifier = Modifier.height(6.dp))
                Text("Upload a vertical video from your phone gallery.", color = Color.White.copy(alpha = 0.7f), fontSize = 13.sp)
                Spacer(modifier = Modifier.height(16.dp))
                JnPrimaryButton(text = "Upload Video Reel", onClick = onOpenComposeVideo)
            }
        }
        return
    }

    val pagerState = rememberPagerState(pageCount = { reels.size })

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ReelsDark)
    ) {
        VerticalPager(
            state = pagerState,
            modifier = Modifier.fillMaxSize()
        ) { page ->
            val reel = reels[page]
            val author = profiles.firstOrNull { it.uid == reel.authorUid } ?: PublicProfile(
                uid = reel.authorUid,
                handle = reel.authorHandle,
                displayName = reel.authorName,
                avatarUrl = reel.authorAvatar
            )
            val myReaction = postReactions[reel.id]
            var showReactions by remember(reel.id) { mutableStateOf(false) }
            val isFollowing = reel.authorUid in followingIds
            val isOwner = reel.authorUid == currentUser.uid

            Box(modifier = Modifier.fillMaxSize()) {
                VisibilityVideoPlayer(
                    mediaUrl = reel.mediaUrl,
                    isActive = pagerState.settledPage == page,
                    soundOn = soundOn,
                    onToggleSound = onToggleSound,
                    cropFill = true,
                    showBottomTimeline = true,
                    modifier = Modifier.fillMaxSize()
                )

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .align(Alignment.BottomCenter)
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f))
                            )
                        )
                        .padding(start = 16.dp, end = 74.dp, top = 48.dp, bottom = 92.dp)
                ) {
                    Column {
                        if (showReactions) {
                            ReactionPickerBar(
                                currentReaction = myReaction,
                                darkTheme = true,
                                onSelectEmoji = { emoji ->
                                    onToggleReaction(reel, emoji)
                                    showReactions = false
                                }
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                        }
                        ReactionBadgesRow(
                            reactionCounts = reel.reactionCounts,
                            totalLikes = reel.likesCount,
                            darkTheme = true,
                            onClick = { showReactions = !showReactions }
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            UserAvatar(avatarUrl = reel.authorAvatar, name = reel.authorName, size = 34.dp)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "@${reel.authorHandle}",
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )
                            if (!isOwner) {
                                Spacer(modifier = Modifier.width(10.dp))
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (isFollowing) Color.White.copy(alpha = 0.18f) else Emerald600,
                                    modifier = Modifier.clickable { onToggleFollow(author) }
                                ) {
                                    Text(
                                        text = if (isFollowing) "Following" else "Follow",
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                        if (reel.caption.isNotBlank()) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = reel.caption,
                                color = Color.White.copy(alpha = 0.92f),
                                fontSize = 13.sp,
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.MusicNote,
                                contentDescription = null,
                                tint = Color.White.copy(alpha = 0.8f),
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = if (reel.musicTitle.isNotBlank()) {
                                    "${reel.musicTitle}${if (reel.musicArtist.isNotBlank()) " · ${reel.musicArtist}" else ""}"
                                } else {
                                    "Original Audio · ${reel.authorName}"
                                },
                                color = Color.White.copy(alpha = 0.8f),
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }

                Column(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 12.dp, bottom = 98.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        IconButton(
                            onClick = { showReactions = !showReactions },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Color.Black.copy(alpha = 0.45f), CircleShape)
                        ) {
                            if (!myReaction.isNullOrBlank()) {
                                AnimatedReactionEmoji(emoji = myReaction, fontSize = 20.sp)
                            } else {
                                Icon(
                                    imageVector = Icons.Default.FavoriteBorder,
                                    contentDescription = "React to reel",
                                    tint = Color.White
                                )
                            }
                        }
                        Text("${reel.likesCount}", color = Color.White, fontSize = 11.sp)
                    }

                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        IconButton(
                            onClick = { onOpenComments(reel) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Color.Black.copy(alpha = 0.45f), CircleShape)
                        ) {
                            Icon(Icons.Default.ChatBubbleOutline, contentDescription = "Comment", tint = Color.White)
                        }
                        Text("${reel.commentsCount}", color = Color.White, fontSize = 11.sp)
                    }

                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        IconButton(
                            onClick = { onDownloadMedia(reel) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Color.Black.copy(alpha = 0.45f), CircleShape)
                        ) {
                            Icon(Icons.Default.Download, contentDescription = "Download Reel", tint = Color.White)
                        }
                        Text("Save", color = Color.White, fontSize = 11.sp)
                    }

                    if (!isOwner) {
                        IconButton(
                            onClick = { onOpenChat(author) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Color.Black.copy(alpha = 0.45f), CircleShape)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Chat", tint = Color.White, modifier = Modifier.size(18.dp))
                        }

                        IconButton(
                            onClick = { onOpenSendMoney(author) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Emerald600, CircleShape)
                        ) {
                            Icon(Icons.Default.AccountBalanceWallet, contentDescription = "Send Naira", tint = Color.White)
                        }
                    } else {
                        IconButton(
                            onClick = { onDeletePost(reel) },
                            modifier = Modifier
                                .size(44.dp)
                                .background(Rose600.copy(alpha = 0.85f), CircleShape)
                        ) {
                            Icon(Icons.Default.DeleteOutline, contentDescription = "Delete Reel", tint = Color.White)
                        }
                    }

                    IconButton(
                        onClick = onOpenComposeVideo,
                        modifier = Modifier
                            .size(44.dp)
                            .background(Color.White.copy(alpha = 0.2f), CircleShape)
                    ) {
                        Icon(Icons.Default.Add, contentDescription = "Create Reel", tint = Color.White)
                    }
                }
            }
        }

        // Top Floating Reels Bar (Live + Sound + Upload)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "Reels",
                color = Color.White,
                fontWeight = FontWeight.ExtraBold,
                fontSize = 16.sp
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = Rose600.copy(alpha = 0.92f),
                    modifier = Modifier.clickable(onClick = onOpenLive)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.Sensors, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (activeLiveCount > 0) "Live ($activeLiveCount)" else "Live",
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
                IconButton(
                    onClick = onToggleSound,
                    modifier = Modifier
                        .size(38.dp)
                        .background(Color.Black.copy(alpha = 0.5f), CircleShape)
                ) {
                    Icon(
                        imageVector = if (soundOn) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                        contentDescription = if (soundOn) "Mute reels" else "Unmute reels",
                        tint = Color.White,
                        modifier = Modifier.size(18.dp)
                    )
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = Emerald600,
                    modifier = Modifier.clickable(onClick = onOpenComposeVideo)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                        Spacer(modifier = Modifier.width(3.dp))
                        Text("Reel", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ComposeBottomSheet(
    defaultMediaType: String,
    repository: JnRepository,
    currentUser: PublicProfile,
    ownedPages: List<Page> = emptyList(),
    defaultPageId: String? = null,
    musicCatalog: List<MusicCatalogTrack> = emptyList(),
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var mediaType by remember(defaultMediaType) { mutableStateOf(defaultMediaType) }
    var showMediaTray by remember(defaultMediaType) { mutableStateOf(defaultMediaType != "text") }
    var selectedPageId by remember(defaultPageId) { mutableStateOf(defaultPageId.orEmpty()) }
    var category by remember(defaultMediaType) {
        mutableStateOf(
            when (defaultMediaType) {
                "video" -> "Reel"
                "text" -> "Update"
                else -> "Moment"
            }
        )
    }
    var caption by remember { mutableStateOf("") }
    var selectedUri by remember { mutableStateOf<Uri?>(null) }
    var selectedFileName by remember { mutableStateOf("") }
    var musicSelection by remember { mutableStateOf(MusicSelectionState()) }
    var progress by remember { mutableFloatStateOf(0f) }
    var publishing by remember { mutableStateOf(false) }
    var uploadJob by remember { mutableStateOf<Job?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val targetPage = remember(ownedPages, selectedPageId) {
        ownedPages.firstOrNull { it.id == selectedPageId }
    }
    val activeAuthorName = targetPage?.name ?: currentUser.displayName
    val activeAuthorAvatar = targetPage?.avatarUrl ?: currentUser.avatarUrl
    val firstName = remember(currentUser.displayName) {
        currentUser.displayName.trim().substringBefore(" ").ifBlank { "there" }
    }

    val mediaPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            selectedUri = uri
            showMediaTray = true
            var resolvedName = ""
            runCatching {
                context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0) resolvedName = cursor.getString(idx).orEmpty()
                    }
                }
            }
            val mime = context.contentResolver.getType(uri).orEmpty().lowercase()
            val candidateName = resolvedName.ifBlank { uri.lastPathSegment.orEmpty() }
            val ext = candidateName.substringAfterLast('.', "").lowercase()
            val genericMime = mime.isBlank() || mime == "application/octet-stream" || mime == "application/mp4"
            val isVideoPick = mime.startsWith("video/") ||
                (genericMime && ext in setOf("mp4", "mov", "webm", "m4v", "3gp", "3g2", "mkv", "ogv", "mpeg", "mpg", "avi", "wmv", "flv", "ts", "mts", "m2ts"))
            val isImagePick = mime.startsWith("image/") ||
                (genericMime && ext in setOf("jpg", "jpeg", "png", "webp", "gif", "bmp", "heic", "heif", "avif"))
            if (isVideoPick) {
                mediaType = "video"
                category = "Reel"
                musicSelection = MusicSelectionState()
            } else if (isImagePick) {
                mediaType = "photo"
                category = "Moment"
            }
            selectedFileName = resolvedName
            errorMsg = null
        }
    }

    val effectiveType = if (selectedUri != null) {
        if (mediaType == "video") "video" else "photo"
    } else {
        "text"
    }
    val canPost = !publishing && (caption.isNotBlank() || selectedUri != null)

    ModalBottomSheet(onDismissRequest = { if (!publishing) onDismiss() }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 16.dp)
        ) {
            // Facebook-style Create Post Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Spacer(modifier = Modifier.size(36.dp))
                Text("Create Post", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = Slate900)
                IconButton(
                    enabled = !publishing,
                    onClick = { onDismiss() },
                    modifier = Modifier
                        .size(36.dp)
                        .background(Slate100, CircleShape)
                ) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Slate700, modifier = Modifier.size(18.dp))
                }
            }
            HorizontalDivider(color = Slate200)

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 12.dp)
            ) {
                // Author Row + Public & Category
                Row(verticalAlignment = Alignment.CenterVertically) {
                    UserAvatar(avatarUrl = activeAuthorAvatar, name = activeAuthorName, size = 44.dp)
                    Spacer(modifier = Modifier.width(12.dp))
                    Column {
                        Text(activeAuthorName, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Slate900)
                        Spacer(modifier = Modifier.height(2.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Surface(shape = RoundedCornerShape(6.dp), color = Slate100) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(Icons.Default.Public, contentDescription = null, tint = Emerald700, modifier = Modifier.size(12.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Public", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate700)
                                }
                            }
                            listOf("Moment", "Reel", "Update").forEach { cat ->
                                Surface(
                                    shape = RoundedCornerShape(6.dp),
                                    color = if (category == cat) Emerald50 else Slate100,
                                    modifier = Modifier.clickable(enabled = !publishing) { category = cat }
                                ) {
                                    Text(
                                        text = cat,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (category == cat) Emerald700 else Slate500,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                if (ownedPages.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Post as:", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate500)
                        FilterChip(
                            selected = selectedPageId.isEmpty(),
                            onClick = { if (!publishing) selectedPageId = "" },
                            label = { Text("Your Profile", fontSize = 11.sp) }
                        )
                        ownedPages.forEach { pg ->
                            FilterChip(
                                selected = selectedPageId == pg.id,
                                onClick = { if (!publishing) selectedPageId = pg.id },
                                label = { Text("${pg.name} (Page)", fontSize = 11.sp) }
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                // Borderless spacious Facebook-style input (caption preserved across media toggles)
                OutlinedTextField(
                    value = caption,
                    onValueChange = { caption = it.take(Validation.CAPTION_MAX) },
                    enabled = !publishing,
                    placeholder = {
                        Text(
                            text = if (targetPage != null) "Share an update as ${targetPage.name}..." else "What's on your mind, $firstName?",
                            color = Slate500,
                            fontSize = if (!showMediaTray && selectedUri == null) 18.sp else 15.sp
                        )
                    },
                    minLines = if (showMediaTray || selectedUri != null) 2 else 4,
                    maxLines = 7,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Color.Transparent,
                        unfocusedBorderColor = Color.Transparent,
                        disabledBorderColor = Color.Transparent,
                        focusedContainerColor = Color.Transparent,
                        unfocusedContainerColor = Color.Transparent
                    ),
                    modifier = Modifier.fillMaxWidth()
                )

                // Facebook-style Media Dropzone / Live Preview Card
                if (showMediaTray) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, Slate200),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        if (selectedUri != null) {
                            Column(modifier = Modifier.padding(8.dp)) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(if (mediaType == "video") Slate900 else Slate100)
                                ) {
                                    if (mediaType == "photo") {
                                        AsyncImage(
                                            model = selectedUri,
                                            contentDescription = "Selected photo",
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .heightIn(min = 140.dp, max = 260.dp)
                                        )
                                    } else {
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 28.dp, horizontal = 16.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally
                                        ) {
                                            Icon(Icons.Default.Movie, contentDescription = null, tint = Color.White, modifier = Modifier.size(38.dp))
                                            Spacer(modifier = Modifier.height(8.dp))
                                            Text(
                                                text = selectedFileName.ifBlank { "Selected Video Reel" },
                                                color = Color.White,
                                                fontWeight = FontWeight.SemiBold,
                                                fontSize = 13.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = "Ready for 4 MB chunked upload (up to 100 MB)",
                                                color = Color.White.copy(alpha = 0.72f),
                                                fontSize = 11.sp
                                            )
                                        }
                                    }

                                    if (!publishing) {
                                        Row(
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .padding(8.dp),
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = Color.White.copy(alpha = 0.94f),
                                                modifier = Modifier.clickable {
                                                    mediaPicker.launch(
                                                        PickVisualMediaRequest(
                                                            if (mediaType == "video") ActivityResultContracts.PickVisualMedia.VideoOnly
                                                            else ActivityResultContracts.PickVisualMedia.ImageAndVideo
                                                        )
                                                    )
                                                }
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Icon(Icons.Default.Refresh, contentDescription = null, tint = Slate900, modifier = Modifier.size(14.dp))
                                                    Spacer(modifier = Modifier.width(4.dp))
                                                    Text("Change", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Slate900)
                                                }
                                            }
                                            Surface(
                                                shape = CircleShape,
                                                color = Color.White.copy(alpha = 0.94f),
                                                modifier = Modifier
                                                    .size(28.dp)
                                                    .clickable {
                                                        selectedUri = null
                                                        selectedFileName = ""
                                                        showMediaTray = false
                                                        mediaType = "text"
                                                    }
                                            ) {
                                                Box(contentAlignment = Alignment.Center) {
                                                    Icon(Icons.Default.Close, contentDescription = "Remove", tint = Slate900, modifier = Modifier.size(16.dp))
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            Box(modifier = Modifier.padding(8.dp)) {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = SurfaceBg,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable(enabled = !publishing) {
                                            mediaPicker.launch(
                                                PickVisualMediaRequest(
                                                    if (mediaType == "video") ActivityResultContracts.PickVisualMedia.VideoOnly
                                                    else ActivityResultContracts.PickVisualMedia.ImageAndVideo
                                                )
                                            )
                                        }
                                ) {
                                    Column(
                                        modifier = Modifier.padding(vertical = 26.dp, horizontal = 16.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(44.dp)
                                                .background(Slate200, CircleShape),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                imageVector = if (mediaType == "video") Icons.Default.Movie else Icons.Default.Image,
                                                contentDescription = null,
                                                tint = if (mediaType == "video") Rose600 else Emerald700,
                                                modifier = Modifier.size(22.dp)
                                            )
                                        }
                                        Spacer(modifier = Modifier.height(8.dp))
                                        Text(
                                            text = if (mediaType == "video") "Add Video Reel" else "Add Photos/Videos",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp,
                                            color = Slate900
                                        )
                                        Text(
                                            text = if (mediaType == "video") "Tap to pick a video up to 100 MB from gallery" else "Tap to choose photo or video from gallery",
                                            fontSize = 11.sp,
                                            color = Slate500
                                        )
                                    }
                                }

                                if (!publishing) {
                                    Surface(
                                        shape = CircleShape,
                                        color = Color.White,
                                        border = BorderStroke(1.dp, Slate200),
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .padding(8.dp)
                                            .size(28.dp)
                                            .clickable {
                                                showMediaTray = false
                                                mediaType = "text"
                                            }
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(Icons.Default.Close, contentDescription = "Close media tray", tint = Slate700, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                }

                if (effectiveType == "photo") {
                    MusicPickerPanel(
                        selection = musicSelection,
                        musicCatalog = musicCatalog,
                        enabled = !publishing,
                        onSelectionChange = { musicSelection = it }
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                }

                // Facebook "Add to your post" Dock
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, Slate200),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("Add to your post", fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            IconButton(
                                enabled = !publishing,
                                onClick = {
                                    mediaType = "photo"
                                    category = "Moment"
                                    showMediaTray = true
                                    mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                }
                            ) {
                                Icon(Icons.Default.Image, contentDescription = "Add Photo", tint = Emerald600)
                            }
                            IconButton(
                                enabled = !publishing,
                                onClick = {
                                    mediaType = "video"
                                    category = "Reel"
                                    musicSelection = MusicSelectionState()
                                    showMediaTray = true
                                    mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                                }
                            ) {
                                Icon(Icons.Default.Movie, contentDescription = "Add Video Reel", tint = Rose600)
                            }
                            if (showMediaTray) {
                                IconButton(
                                    enabled = !publishing,
                                    onClick = {
                                        selectedUri = null
                                        selectedFileName = ""
                                        musicSelection = MusicSelectionState()
                                        showMediaTray = false
                                        mediaType = "text"
                                        if (category == "Reel") category = "Update"
                                    }
                                ) {
                                    Icon(Icons.Default.TextFields, contentDescription = "Text Only", tint = Slate700)
                                }
                            }
                        }
                    }
                }

                if (publishing && (effectiveType != "text" || musicSelection.fileUri != null)) {
                    Spacer(modifier = Modifier.height(10.dp))
                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier.fillMaxWidth(),
                        color = Emerald600
                    )
                    Text(
                        text = "Uploading media... ${(progress * 100).toInt()}%",
                        fontSize = 12.sp,
                        color = Slate500,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }

                if (!errorMsg.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(errorMsg!!, color = Rose600, fontSize = 12.sp)
                }

                Spacer(modifier = Modifier.height(14.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (publishing) {
                        OutlinedButton(
                            onClick = {
                                uploadJob?.cancel()
                                uploadJob = null
                                publishing = false
                                progress = 0f
                                errorMsg = "Upload cancelled."
                            },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.height(50.dp)
                        ) {
                            Text("Cancel", color = Slate700, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Box(modifier = Modifier.weight(1f)) {
                        JnPrimaryButton(
                            text = if (publishing) "Posting..." else if (effectiveType == "video") "Post Video Reel" else "Post",
                            enabled = canPost,
                            onClick = {
                                if (effectiveType == "photo" && musicSelection.source == "online" && musicSelection.url.isNotBlank()) {
                                    val urlErr = Validation.validateAudioUrl(musicSelection.url)
                                    if (urlErr != null) {
                                        errorMsg = urlErr
                                        return@JnPrimaryButton
                                    }
                                }
                                uploadJob = scope.launch {
                                    publishing = true
                                    progress = 0f
                                    errorMsg = null
                                    try {
                                        val attachMusic = effectiveType == "photo"
                                        repository.publishPost(
                                            context = context,
                                            me = currentUser,
                                            captionRaw = caption,
                                            mediaType = effectiveType,
                                            mediaUri = selectedUri,
                                            category = category,
                                            onProgress = { p -> progress = p },
                                            targetPage = targetPage,
                                            musicUri = if (attachMusic) musicSelection.fileUri else null,
                                            musicTitle = if (attachMusic) musicSelection.title else "",
                                            musicArtist = if (attachMusic) musicSelection.artist else "",
                                            musicUrl = if (attachMusic) musicSelection.url else "",
                                            musicSource = if (attachMusic) musicSelection.source else ""
                                        )
                                        onDismiss()
                                    } catch (ce: CancellationException) {
                                        errorMsg = "Upload cancelled."
                                    } catch (err: Exception) {
                                        errorMsg = err.message ?: "Unable to publish post."
                                    } finally {
                                        publishing = false
                                        uploadJob = null
                                    }
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CommentsBottomSheet(
    post: Post,
    currentUser: PublicProfile,
    repository: JnRepository,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var loadError by remember(post.id) { mutableStateOf<String?>(null) }
    var sendError by remember(post.id) { mutableStateOf<String?>(null) }
    val commentsFlow = remember(post.id) {
        repository.observePostComments(post.id) { errMsg ->
            loadError = errMsg.ifBlank { null }
        }
    }
    val comments by commentsFlow.collectAsState(initial = emptyList())
    var commentText by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .padding(horizontal = 16.dp, vertical = 8.dp)
        ) {
            Text(
                text = "Comments on ${post.authorName}'s post",
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                color = Slate900
            )
            Spacer(modifier = Modifier.height(10.dp))

            val activeError = sendError ?: loadError
            if (!activeError.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Rose50,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 8.dp)
                ) {
                    Text(
                        text = activeError,
                        color = Rose600,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                    )
                }
            }

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 120.dp, max = 320.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (comments.isEmpty()) {
                    item {
                        Text("No comments yet. Start the conversation.", color = Slate500, fontSize = 13.sp)
                    }
                } else {
                    items(comments, key = { it.id }) { comment ->
                        Row(verticalAlignment = Alignment.Top) {
                            UserAvatar(avatarUrl = comment.authorAvatar, name = comment.authorName, size = 32.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(comment.authorName, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = Slate900)
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(Validation.formatRelativeTime(comment.createdAt), fontSize = 11.sp, color = Slate500)
                                }
                                Text(comment.text, fontSize = 13.sp, color = Slate700)
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = commentText,
                    onValueChange = {
                        commentText = it.take(Validation.COMMENT_MAX)
                        sendError = null
                    },
                    placeholder = { Text("Add a comment...") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                IconButton(
                    enabled = commentText.isNotBlank() && !sending,
                    onClick = {
                        scope.launch {
                            sending = true
                            sendError = null
                            runCatching { repository.addComment(post, currentUser, commentText) }
                                .onSuccess { commentText = "" }
                                .onFailure { err ->
                                    sendError = err.message ?: "Unable to post comment. Please try again."
                                }
                            sending = false
                        }
                    },
                    modifier = Modifier
                        .size(46.dp)
                        .background(Emerald600, RoundedCornerShape(14.dp))
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send comment", tint = Color.White)
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}
