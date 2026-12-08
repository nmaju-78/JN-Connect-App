package com.jnconnect.app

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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChatBubble
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.jnconnect.app.model.AppTab
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.screens.AuthPortalScreen
import com.jnconnect.app.ui.screens.CommentsBottomSheet
import com.jnconnect.app.ui.screens.JnOpeningLogoScreen
import com.jnconnect.app.ui.screens.ComposeBottomSheet
import com.jnconnect.app.ui.screens.FeedScreen
import com.jnconnect.app.ui.screens.MessagesScreen
import com.jnconnect.app.ui.screens.ProfileScreen
import com.jnconnect.app.ui.screens.ProfileSetupScreen
import com.jnconnect.app.ui.screens.ReelsScreen
import com.jnconnect.app.ui.screens.SettingsScreen
import com.jnconnect.app.ui.screens.SettingsSection
import com.jnconnect.app.ui.screens.WalletMode
import com.jnconnect.app.ui.screens.WalletScreen
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.ReelsDark
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun JnConnectRoot(
    viewModel: JnViewModel,
    signingIn: Boolean,
    onGoogleSignInClick: () -> Unit,
    onSendPhoneOtp: (e164Phone: String, isResend: Boolean) -> Unit
) {
    val state by viewModel.state.collectAsState()
    val scope = rememberCoroutineScope()

    var composeOpen by remember { mutableStateOf(false) }
    var composeDefaultType by remember { mutableStateOf("photo") }
    var commentsPost by remember { mutableStateOf<Post?>(null) }
    var walletInitialMode by remember { mutableStateOf(WalletMode.NONE) }
    var walletInitialRecipient by remember { mutableStateOf<PublicProfile?>(null) }
    var settingsSection by remember { mutableStateOf(SettingsSection.MENU) }
    var openProfileEditor by remember { mutableStateOf(false) }
    var splashCompleted by remember { mutableStateOf(false) }

    val firebaseUser = state.firebaseUser
    LaunchedEffect(state.authReady, firebaseUser?.uid) {
        if (state.authReady && firebaseUser == null) {
            splashCompleted = false
            delay(1000L)
            splashCompleted = true
        } else if (firebaseUser != null) {
            splashCompleted = true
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
        if (!splashCompleted) {
            JnOpeningLogoScreen()
        } else {
            AuthPortalScreen(
                authError = state.authError,
                authInfo = state.authInfo,
                authBusy = state.authBusy,
                googleSigningIn = signingIn,
                phoneE164Pending = state.phoneE164Pending,
                phoneVerificationId = state.phoneVerificationId,
                phoneCooldownSeconds = state.phoneCooldownSeconds,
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
        }
        return
    }

    val profile = state.profile
    val wallet = state.wallet
    val settings = state.settings
    if (profile == null || wallet == null || settings == null) {
        ProfileSetupScreen(
            user = firebaseUser,
            repository = viewModel.repository,
            onSignOut = { viewModel.signOut() }
        )
        return
    }

    val blockedUids = remember(state.blockedUsers) {
        state.blockedUsers.map { it.blockedUid }.toSet()
    }
    val isReels = state.activeTab == AppTab.REELS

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
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "JN CONNECT",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 18.sp,
                        color = Slate900,
                        modifier = Modifier.clickable { viewModel.selectTab(AppTab.FEED) }
                    )

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = Emerald50,
                            modifier = Modifier.clickable { viewModel.selectTab(AppTab.WALLET) }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Emerald700, modifier = Modifier.size(14.dp))
                                Spacer(modifier = Modifier.width(5.dp))
                                Text(
                                    text = Validation.formatCurrency(wallet.balance),
                                    color = Emerald700,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }

                        IconButton(onClick = {
                            settingsSection = SettingsSection.MENU
                            viewModel.selectTab(AppTab.SETTINGS)
                        }) {
                            Icon(Icons.Default.Settings, contentDescription = "Settings", tint = Slate500)
                        }

                        UserAvatar(
                            avatarUrl = profile.avatarUrl,
                            name = profile.displayName,
                            size = 32.dp,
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
                    blockedUids = blockedUids,
                    soundOn = state.globalSoundOn,
                    onToggleSound = { viewModel.toggleGlobalSound() },
                    onOpenCompose = { type -> composeDefaultType = type; composeOpen = true },
                    onToggleLike = { post -> scope.launch { viewModel.toggleLike(post) } },
                    onOpenComments = { post -> commentsPost = post },
                    onDeletePost = { post -> scope.launch { viewModel.deletePost(post) } },
                    onToggleFollow = { target -> scope.launch { viewModel.toggleFollow(target) } },
                    onOpenChat = { target -> viewModel.openChatWith(target) },
                    onOpenSendMoney = { target ->
                        walletInitialMode = WalletMode.TRANSFER
                        walletInitialRecipient = target
                        viewModel.selectTab(AppTab.WALLET)
                    },
                    onViewProfile = { target -> viewModel.openProfile(target) }
                )

                AppTab.REELS -> Box(modifier = Modifier.fillMaxSize().statusBarsPadding()) {
                    ReelsScreen(
                        currentUser = profile,
                        posts = state.posts,
                        profiles = state.profiles,
                        followingIds = state.followingIds,
                        likedPostIds = state.likedPostIds,
                        blockedUids = blockedUids,
                        soundOn = state.globalSoundOn,
                        onToggleSound = { viewModel.toggleGlobalSound() },
                        onOpenComposeVideo = { composeDefaultType = "video"; composeOpen = true },
                        onToggleLike = { post -> scope.launch { viewModel.toggleLike(post) } },
                        onOpenComments = { post -> commentsPost = post },
                        onToggleFollow = { target -> scope.launch { viewModel.toggleFollow(target) } },
                        onOpenSendMoney = { target ->
                            walletInitialMode = WalletMode.TRANSFER
                            walletInitialRecipient = target
                            viewModel.selectTab(AppTab.WALLET)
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
                        settingsSection = SettingsSection.WALLET_PIN
                        viewModel.selectTab(AppTab.SETTINGS)
                    },
                    onVerifyPaystackDeposit = { ref -> viewModel.verifyPaystackDeposit(ref) },
                    onInitializePaystackDeposit = { amt, key -> viewModel.initializePaystackDeposit(amt, key) }
                )

                AppTab.MESSAGES -> MessagesScreen(
                    currentUser = profile,
                    profiles = state.profiles,
                    conversations = state.conversations,
                    blockedUids = blockedUids,
                    selectedTarget = state.selectedChatTarget,
                    repository = viewModel.repository,
                    onSelectTarget = { target ->
                        if (target == null) viewModel.clearChatTarget() else viewModel.openChatWith(target)
                    },
                    onSendPaymentInChat = { target ->
                        walletInitialMode = WalletMode.TRANSFER
                        walletInitialRecipient = target
                        viewModel.selectTab(AppTab.WALLET)
                    }
                )

                AppTab.PROFILE -> {
                    val target = state.viewedProfile ?: profile
                    ProfileScreen(
                        currentUser = profile,
                        targetProfile = target,
                        posts = state.posts,
                        isFollowing = target.uid in state.followingIds,
                        walletBalance = wallet.balance,
                        soundOn = state.globalSoundOn,
                        onToggleSound = { viewModel.toggleGlobalSound() },
                        repository = viewModel.repository,
                        openEditorInitially = openProfileEditor,
                        onBack = if (target.uid != profile.uid) { { viewModel.selectTab(AppTab.FEED) } } else null,
                        onOpenSettings = {
                            openProfileEditor = false
                            settingsSection = SettingsSection.MENU
                            viewModel.selectTab(AppTab.SETTINGS)
                        },
                        onOpenWallet = { viewModel.selectTab(AppTab.WALLET) },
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
                    onSignOut = { viewModel.signOut() }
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
                NavTabItem("Chat", Icons.Default.ChatBubble, state.activeTab == AppTab.MESSAGES, isReels) {
                    viewModel.selectTab(AppTab.MESSAGES)
                }
            }
        }
    }

    if (composeOpen) {
        ComposeBottomSheet(
            defaultMediaType = composeDefaultType,
            repository = viewModel.repository,
            currentUser = profile,
            onDismiss = { composeOpen = false }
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
}

@Composable
private fun NavTabItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    darkTheme: Boolean,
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
        Icon(icon, contentDescription = label, tint = color, modifier = Modifier.size(21.dp))
        Text(label, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = color)
    }
}
