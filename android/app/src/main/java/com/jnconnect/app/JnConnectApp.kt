package com.jnconnect.app

import android.media.Ringtone
import android.media.RingtoneManager
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.ChatBubble
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.jnconnect.app.data.ChatCallEvent
import com.jnconnect.app.model.ActiveCallSession
import com.jnconnect.app.model.AppTab
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.CallOverlayDialog
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.util.Validation
import com.jnconnect.app.ui.screens.AddFriendsScreen
import com.jnconnect.app.ui.screens.AuthPortalScreen
import com.jnconnect.app.ui.screens.CommentsBottomSheet
import com.jnconnect.app.ui.screens.JnOpeningLogoScreen
import com.jnconnect.app.ui.screens.ComposeBottomSheet
import com.jnconnect.app.ui.screens.CreateStoryBottomSheet
import com.jnconnect.app.ui.screens.FeedScreen
import com.jnconnect.app.ui.screens.JnAiAssistantDialog
import com.jnconnect.app.ui.screens.LiveScreen
import com.jnconnect.app.ui.screens.MessagesScreen
import com.jnconnect.app.ui.screens.PagesScreen
import com.jnconnect.app.ui.screens.ProfileScreen
import com.jnconnect.app.ui.screens.ProfileSetupScreen
import com.jnconnect.app.ui.screens.ReelsScreen
import com.jnconnect.app.ui.screens.SettingsScreen
import com.jnconnect.app.ui.screens.SettingsSection
import com.jnconnect.app.ui.screens.StoryViewerDialog
import com.jnconnect.app.ui.screens.WalletMode
import com.jnconnect.app.ui.screens.WalletScreen
import com.jnconnect.app.ui.screens.buildStoryGroups
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.ReelsDark
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import kotlinx.coroutines.launch

@Composable
fun JnConnectRoot(
    viewModel: JnViewModel,
    signingIn: Boolean,
    onGoogleSignInClick: () -> Unit,
    onSendPhoneOtp: (e164Phone: String, isResend: Boolean) -> Unit
) {
    val state by viewModel.state.collectAsState()
    val onlineUids by viewModel.chatSocket.onlineUids.collectAsState()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var composeOpen by remember { mutableStateOf(false) }
    var composeDefaultType by remember { mutableStateOf("photo") }
    var composeDefaultPageId by remember { mutableStateOf<String?>(null) }
    var createStoryOpen by remember { mutableStateOf(false) }
    var activeStoryGroupIndex by remember { mutableStateOf<Int?>(null) }
    var openCreatePageInProfile by remember { mutableStateOf(false) }
    var commentsPost by remember { mutableStateOf<Post?>(null) }
    var walletInitialMode by remember { mutableStateOf(WalletMode.NONE) }
    var walletInitialRecipient by remember { mutableStateOf<PublicProfile?>(null) }
    var settingsSection by remember { mutableStateOf(SettingsSection.MENU) }
    var openProfileEditor by remember { mutableStateOf(false) }
    var incomingCall by remember { mutableStateOf<ChatCallEvent?>(null) }
    var activeCall by remember { mutableStateOf<ActiveCallSession?>(null) }
    var aiAssistantOpen by remember { mutableStateOf(false) }
    val loggedCallIds = remember { mutableSetOf<String>() }

    val firebaseUser = state.firebaseUser
    val profile = state.profile
    val wallet = state.wallet
    val settings = state.settings

    LaunchedEffect(state.authReady, profile?.uid, firebaseUser?.uid, settings?.uid) {
        viewModel.refreshRememberedAccounts(context)
        if (profile != null && firebaseUser != null) {
            viewModel.recordRememberedAccount(context)
            if (settings != null) {
                viewModel.ensureAndroidPushRegistered(context, settings)
            }
        }
    }

    if (!state.authReady || (firebaseUser != null && state.loadingProfile)) {
        JnOpeningLogoScreen(
            showSpinner = firebaseUser != null,
            statusLabel = if (firebaseUser != null) "Signing into your JN CONNECT account..." else null
        )
        return
    }

    if (firebaseUser == null) {
        AuthPortalScreen(
            authError = state.authError,
            authInfo = state.authInfo,
            authBusy = state.authBusy,
            googleSigningIn = signingIn,
            phoneE164Pending = state.phoneE164Pending,
            phoneVerificationId = state.phoneVerificationId,
            phoneCooldownSeconds = state.phoneCooldownSeconds,
            rememberedAccounts = state.rememberedAccounts,
            onForgetRememberedAccount = { uid -> viewModel.forgetRememberedAccount(context, uid) },
            onGoogleSignInClick = onGoogleSignInClick,
            onSendPhoneOtp = onSendPhoneOtp,
            onVerifyPhoneOtp = { code -> viewModel.submitPhoneOtp(code) },
            onResetPhoneOtp = { viewModel.resetPhoneVerification() },
            onRegisterWithEmail = { email, pw, confirm -> viewModel.registerWithEmail(email, pw, confirm) },
            onSignInWithEmail = { email, pw -> viewModel.signInWithEmail(email, pw) },
            onSendPasswordReset = { email -> viewModel.sendPasswordReset(email) },
            onSetLocalError = { msg -> viewModel.setAuthError(msg) },
            onClearFeedback = { viewModel.clearAuthFeedback() }
        )
        return
    }

    if (profile == null || wallet == null || settings == null) {
        ProfileSetupScreen(
            user = firebaseUser,
            repository = viewModel.repository,
            onSignOut = { viewModel.signOut(context) }
        )
        return
    }

    val blockedUids = remember(state.blockedUsers) {
        state.blockedUsers.map { it.blockedUid }.toSet()
    }
    val storyGroups = remember(state.stories, blockedUids, state.viewedStoryIds, profile.uid) {
        buildStoryGroups(state.stories, blockedUids, state.viewedStoryIds, profile.uid)
    }
    var activeStoryAuthorOrder by remember { mutableStateOf<List<String>>(emptyList()) }
    val activeLiveCount = remember(state.liveStreams, blockedUids) {
        state.liveStreams.count { it.status == "live" && it.hostUid !in blockedUids }
    }
    val unreadMessagesCount = remember(state.conversations, profile.uid, blockedUids) {
        state.conversations.sumOf { conv ->
            val otherUid = if (conv.participantA == profile.uid) conv.participantB else conv.participantA
            if (otherUid in blockedUids) return@sumOf 0L
            val isA = conv.participantA == profile.uid
            val explicit = if (isA) conv.unreadCountA else conv.unreadCountB
            if (explicit > 0L) return@sumOf explicit
            if (conv.lastSenderUid != profile.uid) {
                val readMs = (if (isA) conv.lastReadAtA?.toDate()?.time else conv.lastReadAtB?.toDate()?.time) ?: 0L
                val updatedMs = conv.updatedAt?.toDate()?.time ?: 0L
                if (updatedMs > 0L && readMs == 0L) return@sumOf 1L
            }
            0L
        }
    }
    val isReels = state.activeTab == AppTab.REELS

    LaunchedEffect(profile.uid, blockedUids) {
        viewModel.chatSocket.callEvents.collect { evt ->
            if (evt.fromUid in blockedUids) return@collect
            when (evt.type) {
                "call-invite" -> {
                    if (activeCall != null || incomingCall != null) {
                        viewModel.chatSocket.sendCallSignal(
                            mapOf(
                                "type" to "call-busy",
                                "targetUid" to evt.fromUid,
                                "callId" to evt.callId
                            )
                        )
                    } else {
                        incomingCall = evt
                    }
                }
                "call-end", "call-decline" -> {
                    if (incomingCall?.callId == evt.callId) {
                        incomingCall = null
                    }
                }
            }
        }
    }

    // Play gentle system ringtone while incoming call banner is visible
    DisposableEffect(incomingCall?.callId) {
        val currentIncoming = incomingCall
        var ringtone: Ringtone? = null
        if (currentIncoming != null) {
            runCatching {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                ringtone = RingtoneManager.getRingtone(context, uri)?.apply { play() }
            }
        }
        onDispose {
            runCatching { ringtone?.stop() }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(if (isReels) ReelsDark else SurfaceBg)
    ) {
        if (!isReels) {
            Surface(color = Color.White, shadowElevation = 1.dp) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "JN CONNECT",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 15.sp,
                        maxLines = 1,
                        softWrap = false,
                        color = Slate900,
                        modifier = Modifier.clickable { viewModel.selectTab(AppTab.FEED) }
                    )

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Surface(
                            shape = RoundedCornerShape(9.dp),
                            color = Slate900,
                            modifier = Modifier
                                .size(32.dp)
                                .clickable { aiAssistantOpen = true }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Default.AutoAwesome,
                                    contentDescription = "JN AI Assistant",
                                    tint = Color(0xFF34D399),
                                    modifier = Modifier.size(17.dp)
                                )
                            }
                        }

                        IconButton(
                            onClick = { viewModel.selectTab(AppTab.FRIENDS) },
                            modifier = Modifier.size(32.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.PersonAdd,
                                contentDescription = "Add Friends",
                                tint = if (state.activeTab == AppTab.FRIENDS) Emerald600 else Slate500,
                                modifier = Modifier.size(19.dp)
                            )
                        }

                        IconButton(
                            onClick = { viewModel.openPages(null) },
                            modifier = Modifier.size(32.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Flag,
                                contentDescription = "Pages",
                                tint = if (state.activeTab == AppTab.PAGES) Emerald600 else Slate500,
                                modifier = Modifier.size(19.dp)
                            )
                        }

                        IconButton(
                            onClick = { viewModel.selectTab(AppTab.LIVE) },
                            modifier = Modifier.size(32.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Sensors,
                                contentDescription = "Live",
                                tint = if (state.activeTab == AppTab.LIVE || activeLiveCount > 0) Color(0xFFE11D48) else Slate500,
                                modifier = Modifier.size(19.dp)
                            )
                        }

                        Surface(
                            shape = RoundedCornerShape(9.dp),
                            color = Emerald50,
                            modifier = Modifier
                                .size(32.dp)
                                .clickable { viewModel.selectTab(AppTab.WALLET) }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Default.AccountBalanceWallet,
                                    contentDescription = "Wallet",
                                    tint = Emerald700,
                                    modifier = Modifier.size(17.dp)
                                )
                            }
                        }

                        IconButton(
                            onClick = {
                                settingsSection = SettingsSection.MENU
                                viewModel.selectTab(AppTab.SETTINGS)
                            },
                            modifier = Modifier.size(32.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Settings,
                                contentDescription = "Settings",
                                tint = Slate500,
                                modifier = Modifier.size(19.dp)
                            )
                        }

                        UserAvatar(
                            avatarUrl = profile.avatarUrl,
                            name = profile.displayName,
                            size = 30.dp,
                            modifier = Modifier.clickable { viewModel.openProfile(profile) }
                        )
                    }
                }
            }
        }

        Box(modifier = Modifier.weight(1f)) {
            when (state.activeTab) {
                AppTab.FEED -> FeedScreen(
                    currentUser = profile,
                    posts = state.posts,
                    profiles = state.profiles,
                    followingIds = state.followingIds,
                    likedPostIds = state.likedPostIds,
                    postReactions = state.postReactions,
                    blockedUids = blockedUids,
                    soundOn = state.globalSoundOn,
                    activeLiveCount = activeLiveCount,
                    storyGroups = storyGroups,
                    onOpenCreateStory = { createStoryOpen = true },
                    onOpenStoryGroup = { idx ->
                        activeStoryAuthorOrder = storyGroups.map { it.authorUid }
                        activeStoryGroupIndex = idx
                    },
                    onToggleSound = { viewModel.toggleGlobalSound() },
                    onOpenCompose = { type ->
                        composeDefaultPageId = null
                        composeDefaultType = type
                        composeOpen = true
                    },
                    onOpenLive = { viewModel.selectTab(AppTab.LIVE) },
                    onOpenPages = { pageId -> viewModel.openPages(pageId) },
                    onOpenFriends = { viewModel.selectTab(AppTab.FRIENDS) },
                    onToggleLike = { post -> scope.launch { viewModel.toggleLike(post) } },
                    onToggleReaction = { post, emoji -> scope.launch { viewModel.toggleReaction(post, emoji) } },
                    onOpenComments = { post -> commentsPost = post },
                    onDeletePost = { post -> scope.launch { viewModel.deletePost(post) } },
                    onToggleFollow = { target -> scope.launch { viewModel.toggleFollow(target) } },
                    onOpenChat = { target -> viewModel.openChatWith(target) },
                    onOpenSendMoney = { target ->
                        walletInitialMode = WalletMode.TRANSFER
                        walletInitialRecipient = target
                        viewModel.selectTab(AppTab.WALLET)
                    },
                    onViewProfile = { target ->
                        openCreatePageInProfile = false
                        viewModel.openProfile(target)
                    },
                    onDownloadMedia = { post ->
                        val isVideo = post.mediaType == "video"
                        Toast.makeText(
                            context,
                            if (isVideo) "Downloading video..." else "Downloading image...",
                            Toast.LENGTH_SHORT
                        ).show()
                        scope.launch {
                            val (_, msg) = viewModel.repository.downloadMediaToGallery(
                                context = context,
                                mediaUrl = post.mediaUrl,
                                filenameBase = "jn-${post.mediaType}-${post.authorHandle}-${post.id.take(6)}",
                                isVideo = isVideo
                            )
                            Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
                        }
                    }
                )

                AppTab.FRIENDS -> AddFriendsScreen(
                    currentUser = profile,
                    profiles = state.profiles,
                    followingIds = state.followingIds,
                    blockedUids = blockedUids,
                    onlineUids = onlineUids,
                    onToggleFollow = { target -> scope.launch { viewModel.toggleFollow(target) } },
                    onOpenChat = { target -> viewModel.openChatWith(target) },
                    onOpenSendMoney = { target ->
                        walletInitialMode = WalletMode.TRANSFER
                        walletInitialRecipient = target
                        viewModel.selectTab(AppTab.WALLET)
                    },
                    onViewProfile = { target ->
                        openCreatePageInProfile = false
                        viewModel.openProfile(target)
                    }
                )

                AppTab.PAGES -> PagesScreen(
                    currentUser = profile,
                    pages = state.pages,
                    posts = state.posts,
                    followingPageIds = state.followingPageIds,
                    likedPostIds = state.likedPostIds,
                    postReactions = state.postReactions,
                    blockedUids = blockedUids,
                    selectedPageId = state.selectedPageId,
                    soundOn = state.globalSoundOn,
                    repository = viewModel.repository,
                    onCreatePageInProfile = {
                        openCreatePageInProfile = true
                        viewModel.selectTab(AppTab.PROFILE)
                    },
                    onSelectPage = { id -> viewModel.selectPage(id) },
                    onToggleFollowPage = { page -> scope.launch { viewModel.toggleFollowPage(page) } },
                    onCreatePostAsPage = { page, type ->
                        composeDefaultPageId = page.id
                        composeDefaultType = type
                        composeOpen = true
                    },
                    onToggleLike = { post -> scope.launch { viewModel.toggleLike(post) } },
                    onToggleReaction = { post, emoji -> scope.launch { viewModel.toggleReaction(post, emoji) } },
                    onOpenComments = { post -> commentsPost = post },
                    onDeletePost = { post -> scope.launch { viewModel.deletePost(post) } },
                    onToggleSound = { viewModel.toggleGlobalSound() }
                )

                AppTab.LIVE -> LiveScreen(
                    currentUser = profile,
                    profiles = state.profiles,
                    liveStreams = state.liveStreams,
                    followingIds = state.followingIds,
                    blockedUids = blockedUids,
                    repository = viewModel.repository,
                    userEmail = firebaseUser.email,
                    userEmailVerified = firebaseUser.isEmailVerified,
                    onStartLive = { title, topic, layoutMode, broadcastSource, gameTitle ->
                        viewModel.startLiveStream(title, topic, layoutMode, broadcastSource, gameTitle)
                    },
                    onUpdateLiveLayout = { id, layoutMode, broadcastSource, gameTitle ->
                        viewModel.updateLiveLayout(id, layoutMode, broadcastSource, gameTitle)
                    },
                    onEndLive = { id -> viewModel.endLiveStream(id) },
                    onJoinViewer = { id -> viewModel.joinLiveViewer(id) },
                    onLeaveViewer = { id -> viewModel.leaveLiveViewer(id) },
                    onLikeLive = { id -> viewModel.likeLiveStream(id) },
                    onSendLiveComment = { id, text, kind, tipAmount -> viewModel.sendLiveComment(id, text, kind, tipAmount) },
                    onToggleFollow = { target -> scope.launch { viewModel.toggleFollow(target) } },
                    onOpenSendMoney = { target ->
                        walletInitialMode = WalletMode.TRANSFER
                        walletInitialRecipient = target
                        viewModel.selectTab(AppTab.WALLET)
                    },
                    onOpenWallet = { viewModel.selectTab(AppTab.WALLET) },
                    onViewProfile = { target -> viewModel.openProfile(target) },
                    onOpenComposeVideo = {
                        composeDefaultType = "video"
                        composeOpen = true
                    },
                    pendingCoinRef = state.pendingCoinRef,
                    onClearPendingCoinRef = { viewModel.clearPendingCoinRef() }
                )

                AppTab.REELS -> Box(modifier = Modifier.fillMaxSize().statusBarsPadding()) {
                    ReelsScreen(
                        currentUser = profile,
                        posts = state.posts,
                        profiles = state.profiles,
                        followingIds = state.followingIds,
                        likedPostIds = state.likedPostIds,
                        postReactions = state.postReactions,
                        blockedUids = blockedUids,
                        soundOn = state.globalSoundOn,
                        activeLiveCount = activeLiveCount,
                        onToggleSound = { viewModel.toggleGlobalSound() },
                        onOpenComposeVideo = { composeDefaultType = "video"; composeOpen = true },
                        onOpenLive = { viewModel.selectTab(AppTab.LIVE) },
                        onToggleLike = { post -> scope.launch { viewModel.toggleLike(post) } },
                        onToggleReaction = { post, emoji -> scope.launch { viewModel.toggleReaction(post, emoji) } },
                        onOpenComments = { post -> commentsPost = post },
                        onToggleFollow = { target -> scope.launch { viewModel.toggleFollow(target) } },
                        onOpenChat = { target -> viewModel.openChatWith(target) },
                        onOpenSendMoney = { target ->
                            walletInitialMode = WalletMode.TRANSFER
                            walletInitialRecipient = target
                            viewModel.selectTab(AppTab.WALLET)
                        },
                        onDeletePost = { post -> scope.launch { viewModel.deletePost(post) } },
                        onDownloadMedia = { post ->
                            Toast.makeText(context, "Downloading video...", Toast.LENGTH_SHORT).show()
                            scope.launch {
                                val (_, msg) = viewModel.repository.downloadMediaToGallery(
                                    context = context,
                                    mediaUrl = post.mediaUrl,
                                    filenameBase = "jn-reel-${post.authorHandle}-${post.id.take(6)}",
                                    isVideo = true
                                )
                                Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
                            }
                        }
                    )
                }

                AppTab.WALLET -> WalletScreen(
                    currentUser = profile,
                    wallet = wallet,
                    settings = settings,
                    profiles = state.profiles,
                    transactions = state.transactions,
                    providerStatus = state.providerStatus,
                    repository = viewModel.repository,
                    initialMode = walletInitialMode,
                    initialRecipient = walletInitialRecipient,
                    pendingPaystackRef = state.pendingPaystackRef,
                    onClearPendingPaystackRef = { viewModel.clearPendingPaystackRef() },
                    onOpenPinSettings = {
                        settingsSection = SettingsSection.SECURITY
                        viewModel.selectTab(AppTab.SETTINGS)
                    },
                    onVerifyPaystackDeposit = { ref -> viewModel.verifyPaystackDeposit(ref) },
                    onInitializePaystackDeposit = { amt, key, channels -> viewModel.initializePaystackDeposit(amt, key, channels) },
                    onVerifyBiometric = { act, title, sub -> viewModel.verifyAndroidBiometric(act, title, sub) }
                )

                AppTab.MESSAGES -> MessagesScreen(
                    currentUser = profile,
                    profiles = state.profiles,
                    conversations = state.conversations,
                    blockedUids = blockedUids,
                    selectedTarget = state.selectedChatTarget,
                    repository = viewModel.repository,
                    chatSocket = viewModel.chatSocket,
                    chatStickers = state.chatStickers,
                    chatGifs = state.chatGifs,
                    onRefreshChatAssets = { viewModel.refreshChatAssets() },
                    onSelectTarget = { target ->
                        if (target == null) viewModel.clearChatTarget() else viewModel.openChatWith(target)
                    },
                    onSendPaymentInChat = { target ->
                        walletInitialMode = WalletMode.TRANSFER
                        walletInitialRecipient = target
                        viewModel.selectTab(AppTab.WALLET)
                    },
                    onStartCall = { target, mode ->
                        if (activeCall == null && target.uid != profile.uid) {
                            val convId = listOf(profile.uid, target.uid).sorted().joinToString("_")
                            activeCall = ActiveCallSession(
                                callId = Validation.newIdempotencyKey("call"),
                                peerUid = target.uid,
                                peerName = target.displayName,
                                peerHandle = target.handle,
                                peerAvatar = target.avatarUrl,
                                mode = if (mode == "video") "video" else "audio",
                                direction = "outgoing",
                                conversationId = convId,
                                acceptedInitially = false
                            )
                        }
                    }
                )

                AppTab.PROFILE -> {
                    val target = state.viewedProfile ?: profile
                    ProfileScreen(
                        currentUser = profile,
                        targetProfile = target,
                        posts = state.posts,
                        pages = state.pages,
                        isFollowing = target.uid in state.followingIds,
                        postReactions = state.postReactions,
                        soundOn = state.globalSoundOn,
                        onToggleSound = { viewModel.toggleGlobalSound() },
                        onToggleReaction = { post, emoji -> scope.launch { viewModel.toggleReaction(post, emoji) } },
                        onOpenComments = { post -> commentsPost = post },
                        repository = viewModel.repository,
                        openEditorInitially = openProfileEditor,
                        openCreatePageInitially = openCreatePageInProfile,
                        onConsumeOpenCreatePage = { openCreatePageInProfile = false },
                        onBack = if (target.uid != profile.uid) { { viewModel.selectTab(AppTab.FEED) } } else null,
                        onOpenSettings = {
                            openProfileEditor = false
                            openCreatePageInProfile = false
                            settingsSection = SettingsSection.MENU
                            viewModel.selectTab(AppTab.SETTINGS)
                        },
                        onOpenPage = { pageId -> viewModel.openPages(pageId) },
                        onToggleFollow = { t -> scope.launch { viewModel.toggleFollow(t) } },
                        onOpenChat = { t -> viewModel.openChatWith(t) },
                        onOpenSendMoney = { t ->
                            walletInitialMode = WalletMode.TRANSFER
                            walletInitialRecipient = t
                            viewModel.selectTab(AppTab.WALLET)
                        },
                        onBlockUser = { t ->
                            scope.launch {
                                viewModel.repository.blockUser(profile.uid, t)
                                viewModel.selectTab(AppTab.FEED)
                            }
                        }
                    )
                }

                AppTab.SETTINGS -> SettingsScreen(
                    firebaseUser = firebaseUser,
                    profile = profile,
                    account = state.account,
                    settings = settings,
                    blockedUsers = state.blockedUsers,
                    repository = viewModel.repository,
                    initialSection = settingsSection,
                    onBackToProfile = { viewModel.openProfile(profile) },
                    onOpenEditProfile = {
                        openProfileEditor = true
                        viewModel.openProfile(profile)
                    },
                    onSignOut = { viewModel.signOut(context) },
                    onEnrollBiometric = { act, pin -> viewModel.enrollAndroidBiometric(act, pin) },
                    onVerifyBiometric = { act, title, sub -> viewModel.verifyAndroidBiometric(act, title, sub) },
                    onRemoveBiometric = { viewModel.removeAndroidBiometric() }
                )
            }
        }

        // Thumb-zone Bottom Navigation Bar
        Surface(
            color = if (isReels) ReelsDark else Color.White,
            shadowElevation = 4.dp
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .height(62.dp)
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceAround
            ) {
                NavTabItem("Feed", Icons.Default.Home, state.activeTab == AppTab.FEED, isReels) {
                    viewModel.selectTab(AppTab.FEED)
                }
                NavTabItem("Reels", Icons.Default.Movie, state.activeTab == AppTab.REELS, isReels) {
                    viewModel.selectTab(AppTab.REELS)
                }
                Box(
                    modifier = Modifier
                        .size(width = 46.dp, height = 36.dp)
                        .background(Emerald600, RoundedCornerShape(12.dp))
                        .clickable {
                        composeDefaultPageId = null
                        composeDefaultType = if (isReels) "video" else "photo"
                        composeOpen = true
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Default.Add, contentDescription = "Create", tint = Color.White)
                }
                NavTabItem("Wallet", Icons.Default.AccountBalanceWallet, state.activeTab == AppTab.WALLET, isReels) {
                    walletInitialMode = WalletMode.NONE
                    walletInitialRecipient = null
                    viewModel.selectTab(AppTab.WALLET)
                }
                NavTabItem(
                    label = "Chat",
                    icon = Icons.Default.ChatBubble,
                    selected = state.activeTab == AppTab.MESSAGES,
                    darkTheme = isReels,
                    badgeCount = unreadMessagesCount.toInt()
                ) {
                    viewModel.selectTab(AppTab.MESSAGES)
                }
            }
        }
    }

    if (composeOpen) {
        val ownedPages = remember(state.pages, profile.uid) {
            state.pages.filter { it.ownerUid == profile.uid }
        }
        ComposeBottomSheet(
            defaultMediaType = composeDefaultType,
            repository = viewModel.repository,
            currentUser = profile,
            ownedPages = ownedPages,
            defaultPageId = composeDefaultPageId,
            musicCatalog = state.musicCatalog,
            onDismiss = {
                composeOpen = false
                composeDefaultPageId = null
            }
        )
    }

    if (commentsPost != null) {
        CommentsBottomSheet(
            post = commentsPost!!,
            currentUser = profile,
            repository = viewModel.repository,
            onDismiss = { commentsPost = null }
        )
    }

    if (createStoryOpen) {
        CreateStoryBottomSheet(
            currentUser = profile,
            repository = viewModel.repository,
            musicCatalog = state.musicCatalog,
            onDismiss = { createStoryOpen = false }
        )
    }

    if (activeStoryGroupIndex != null && storyGroups.isNotEmpty()) {
        val viewerGroups = remember(storyGroups, activeStoryAuthorOrder) {
            if (activeStoryAuthorOrder.isEmpty()) {
                storyGroups
            } else {
                val byUid = storyGroups.associateBy { it.authorUid }
                val ordered = activeStoryAuthorOrder.mapNotNull { byUid[it] }
                ordered.ifEmpty { storyGroups }
            }
        }
        StoryViewerDialog(
            groups = viewerGroups,
            initialGroupIndex = activeStoryGroupIndex!!,
            currentUser = profile,
            profiles = state.profiles,
            repository = viewModel.repository,
            soundOn = state.globalSoundOn,
            onToggleSound = { viewModel.toggleGlobalSound() },
            onMarkViewed = { storyId, reaction ->
                scope.launch { viewModel.markStoryViewed(storyId, reaction) }
            },
            onDeleteStory = { story -> viewModel.deleteStory(story) },
            onSendStoryReply = { target, story, text ->
                val preview = story.text.take(40).ifBlank { story.mediaType }
                viewModel.sendDirectMessage(target, "Replied to your Story ($preview): $text")
            },
            onClose = {
                activeStoryGroupIndex = null
                activeStoryAuthorOrder = emptyList()
            }
        )
    }

    // Global Incoming Call Banner
    val ringEvt = incomingCall
    if (ringEvt != null && activeCall == null) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            contentAlignment = Alignment.TopCenter
        ) {
            Surface(
                color = Color(0xFF0F172A),
                shape = RoundedCornerShape(20.dp),
                shadowElevation = 10.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        UserAvatar(
                            avatarUrl = ringEvt.fromAvatar,
                            name = ringEvt.fromName.ifBlank { "JN Member" },
                            size = 44.dp
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column {
                            Text(
                                text = ringEvt.fromName.ifBlank { "JN Member" },
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp
                            )
                            Text(
                                text = if (ringEvt.mode == "video") "Incoming video call..." else "Incoming voice call...",
                                color = Color(0xFF6EE7B7),
                                fontSize = 12.sp
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Surface(
                            color = Color(0xFFE11D48),
                            shape = CircleShape,
                            modifier = Modifier
                                .size(44.dp)
                                .clickable {
                                    viewModel.chatSocket.sendCallSignal(
                                        mapOf(
                                            "type" to "call-decline",
                                            "targetUid" to ringEvt.fromUid,
                                            "callId" to ringEvt.callId
                                        )
                                    )
                                    incomingCall = null
                                }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Default.CallEnd, contentDescription = "Decline", tint = Color.White, modifier = Modifier.size(20.dp))
                            }
                        }
                        Surface(
                            color = Emerald600,
                            shape = CircleShape,
                            modifier = Modifier
                                .size(44.dp)
                                .clickable {
                                    val peerProfile = state.profiles.firstOrNull { it.uid == ringEvt.fromUid }
                                    val convId = ringEvt.conversationId.ifBlank {
                                        listOf(profile.uid, ringEvt.fromUid).sorted().joinToString("_")
                                    }
                                    activeCall = ActiveCallSession(
                                        callId = ringEvt.callId,
                                        peerUid = ringEvt.fromUid,
                                        peerName = ringEvt.fromName.ifBlank { peerProfile?.displayName ?: "JN Member" },
                                        peerHandle = ringEvt.fromHandle.ifBlank { peerProfile?.handle ?: "member" },
                                        peerAvatar = ringEvt.fromAvatar.ifBlank { peerProfile?.avatarUrl ?: "" },
                                        mode = if (ringEvt.mode == "video") "video" else "audio",
                                        direction = "incoming",
                                        conversationId = convId,
                                        acceptedInitially = true
                                    )
                                    incomingCall = null
                                }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = if (ringEvt.mode == "video") Icons.Default.Videocam else Icons.Default.Call,
                                    contentDescription = "Answer",
                                    tint = Color.White,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    // Active 1:1 Call Dialog
    val currentCall = activeCall
    if (currentCall != null) {
        CallOverlayDialog(
            session = currentCall,
            currentUser = profile,
            chatSocket = viewModel.chatSocket,
            onCallFinished = { callId, mode, connectedSec ->
                val finishedSession = activeCall
                activeCall = null
                if (finishedSession != null && finishedSession.direction == "outgoing" && loggedCallIds.add(callId)) {
                    val targetProfile = state.profiles.firstOrNull { it.uid == finishedSession.peerUid }
                        ?: PublicProfile(
                            uid = finishedSession.peerUid,
                            displayName = finishedSession.peerName,
                            handle = finishedSession.peerHandle,
                            avatarUrl = finishedSession.peerAvatar
                        )
                    val durLabel = if (connectedSec > 0) {
                        val m = connectedSec / 60
                        val s = connectedSec % 60
                        val timeStr = if (m > 0) "${m}m ${s}s" else "${s}s"
                        if (mode == "video") "Video call · $timeStr" else "Voice call · $timeStr"
                    } else {
                        if (mode == "video") "Missed video call" else "Missed voice call"
                    }
                    scope.launch {
                        runCatching { viewModel.logCallSummary(targetProfile, durLabel) }
                    }
                }
            }
        )
    }

    if (aiAssistantOpen) {
        JnAiAssistantDialog(
            currentUser = profile,
            repository = viewModel.repository,
            onDismiss = { aiAssistantOpen = false }
        )
    }
}

@Composable
private fun NavTabItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    darkTheme: Boolean,
    badgeCount: Int = 0,
    onClick: () -> Unit
) {
    val color = when {
        selected && darkTheme -> Color.White
        selected -> Emerald600
        darkTheme -> Color.White.copy(alpha = 0.55f)
        else -> Slate500
    }
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Box {
            Icon(icon, contentDescription = label, tint = color, modifier = Modifier.size(21.dp))
            if (badgeCount > 0) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .background(Emerald600, RoundedCornerShape(8.dp))
                        .padding(horizontal = 4.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = if (badgeCount > 9) "9+" else badgeCount.toString(),
                        color = Color.White,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
        Text(label, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = color)
    }
}
