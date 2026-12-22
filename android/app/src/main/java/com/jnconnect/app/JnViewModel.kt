package com.jnconnect.app

import android.app.Activity
import android.content.Context
import android.net.Uri
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.FirebaseException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.PhoneAuthCredential
import com.google.firebase.auth.PhoneAuthProvider
import com.jnconnect.app.data.ChatSocketManager
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.AppTab
import com.jnconnect.app.model.BlockedUser
import com.jnconnect.app.model.ChatMediaItem
import com.jnconnect.app.model.Conversation
import com.jnconnect.app.model.LiveStream
import com.jnconnect.app.model.MusicCatalogTrack
import com.jnconnect.app.model.Page
import com.jnconnect.app.model.PaystackInitResult
import com.jnconnect.app.model.PaystackVerifyResult
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PrivacyLevel
import com.jnconnect.app.model.ProviderStatus
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.RememberedAccount
import com.jnconnect.app.model.Story
import com.jnconnect.app.model.UserAccount
import com.jnconnect.app.model.UserSettings
import com.jnconnect.app.model.Wallet
import com.jnconnect.app.model.WalletTransaction
import com.jnconnect.app.util.Validation
import com.jnconnect.app.util.WalletBiometricHelper
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

data class JnUiState(
    val authReady: Boolean = false,
    val firebaseUser: FirebaseUser? = null,
    val loadingProfile: Boolean = true,
    val profile: PublicProfile? = null,
    val account: UserAccount? = null,
    val wallet: Wallet? = null,
    val settings: UserSettings? = null,
    val posts: List<Post> = emptyList(),
    val profiles: List<PublicProfile> = emptyList(),
    val followingIds: Set<String> = emptySet(),
    val postReactions: Map<String, String> = emptyMap(),
    val transactions: List<WalletTransaction> = emptyList(),
    val conversations: List<Conversation> = emptyList(),
    val liveStreams: List<LiveStream> = emptyList(),
    val pages: List<Page> = emptyList(),
    val followingPageIds: Set<String> = emptySet(),
    val stories: List<Story> = emptyList(),
    val viewedStoryIds: Set<String> = emptySet(),
    val blockedUsers: List<BlockedUser> = emptyList(),
    val providerStatus: ProviderStatus = ProviderStatus(),
    val musicCatalog: List<MusicCatalogTrack> = emptyList(),
    val chatStickers: List<ChatMediaItem> = emptyList(),
    val chatGifs: List<ChatMediaItem> = emptyList(),
    val rememberedAccounts: List<RememberedAccount> = emptyList(),
    val activeTab: AppTab = AppTab.FEED,
    val viewedProfile: PublicProfile? = null,
    val selectedPageId: String? = null,
    val selectedChatTarget: PublicProfile? = null,
    val pendingPaystackRef: String? = null,
    val pendingCoinRef: String? = null,
    val globalSoundOn: Boolean = false,
    val authError: String? = null,
    val authInfo: String? = null,
    val authBusy: Boolean = false,
    val phoneE164Pending: String = "",
    val phoneVerificationId: String? = null,
    val phoneCooldownSeconds: Int = 0
) {
    val likedPostIds: Set<String> get() = postReactions.keys
}

class JnViewModel(
    val repository: JnRepository = JnRepository()
) : ViewModel() {

    val chatSocket: ChatSocketManager = ChatSocketManager()
    private val _state = MutableStateFlow(JnUiState())
    val state: StateFlow<JnUiState> = _state.asStateFlow()

    private var userJobs: List<Job> = emptyList()
    private var cooldownJob: Job? = null
    private var phoneResendToken: PhoneAuthProvider.ForceResendingToken? = null

    init {
        viewModelScope.launch {
            val ps = repository.getProviderStatus()
            val catalog = repository.fetchMusicCatalog()
            val stickers = repository.fetchChatStickers()
            val gifs = repository.fetchChatGifs()
            _state.update {
                it.copy(
                    providerStatus = ps,
                    musicCatalog = catalog,
                    chatStickers = stickers,
                    chatGifs = gifs
                )
            }
        }
        viewModelScope.launch {
            repository.observeAuthUser().collect { user ->
                userJobs.forEach { it.cancel() }
                userJobs = emptyList()

                if (user == null) {
                    chatSocket.disconnect()
                    _state.update {
                        it.copy(
                            authReady = true,
                            firebaseUser = null,
                            loadingProfile = false,
                            profile = null,
                            account = null,
                            wallet = null,
                            settings = null,
                            posts = emptyList(),
                            profiles = emptyList(),
                            followingIds = emptySet(),
                            postReactions = emptyMap(),
                            transactions = emptyList(),
                            conversations = emptyList(),
                            liveStreams = emptyList(),
                            pages = emptyList(),
                            followingPageIds = emptySet(),
                            stories = emptyList(),
                            viewedStoryIds = emptySet(),
                            selectedPageId = null,
                            blockedUsers = emptyList()
                        )
                    }
                } else {
                    _state.update {
                        it.copy(
                            authReady = true,
                            firebaseUser = user,
                            loadingProfile = true,
                            authError = null,
                            authInfo = null,
                            authBusy = false,
                            phoneVerificationId = null,
                            phoneE164Pending = ""
                        )
                    }
                    cooldownJob?.cancel()
                    phoneResendToken = null
                    chatSocket.connect(user.uid) {
                        runCatching { user.getIdToken(false).await().token }.getOrNull()
                    }
                    attachUserStreams(user.uid)
                }
            }
        }
    }

    private fun attachUserStreams(uid: String) {
        var profileLoaded = false
        var walletLoaded = false
        var settingsLoaded = false

        fun updateLoadedFlag() {
            if (profileLoaded && walletLoaded && settingsLoaded) {
                _state.update { it.copy(loadingProfile = false) }
            }
        }

        userJobs = listOf(
            viewModelScope.launch {
                repository.observeProfile(uid).collect { prof ->
                    profileLoaded = true
                    _state.update { it.copy(profile = prof) }
                    updateLoadedFlag()
                }
            },
            viewModelScope.launch {
                repository.observeAccount(uid).collect { acct ->
                    _state.update { it.copy(account = acct) }
                }
            },
            viewModelScope.launch {
                repository.observeWallet(uid).collect { wallet ->
                    walletLoaded = true
                    _state.update { it.copy(wallet = wallet) }
                    updateLoadedFlag()
                    val txs = _state.value.transactions
                    if (wallet != null && txs.isNotEmpty()) {
                        repository.resetUnverifiedLegacyWalletIfNeeded(uid, wallet, txs)
                    }
                }
            },
            viewModelScope.launch {
                repository.observeSettings(uid).collect { settings ->
                    settingsLoaded = true
                    _state.update { it.copy(settings = settings) }
                    updateLoadedFlag()
                }
            },
            viewModelScope.launch {
                repository.observePosts().collect { posts ->
                    _state.update { it.copy(posts = posts) }
                    refreshLikes(uid, posts)
                }
            },
            viewModelScope.launch {
                repository.observePublicProfiles().collect { profiles ->
                    _state.update { it.copy(profiles = profiles) }
                }
            },
            viewModelScope.launch {
                repository.observeFollowingIds(uid).collect { ids ->
                    _state.update { it.copy(followingIds = ids) }
                }
            },
            viewModelScope.launch {
                repository.observeTransactions(uid).collect { txs ->
                    _state.update { it.copy(transactions = txs) }
                    val wallet = _state.value.wallet
                    if (wallet != null) {
                        repository.resetUnverifiedLegacyWalletIfNeeded(uid, wallet, txs)
                    }
                }
            },
            viewModelScope.launch {
                repository.observeConversations(uid).collect { convs ->
                    _state.update { it.copy(conversations = convs) }
                }
            },
            viewModelScope.launch {
                repository.observeBlockedUsers(uid).collect { blocked ->
                    _state.update { it.copy(blockedUsers = blocked) }
                }
            },
            viewModelScope.launch {
                repository.observeLiveStreams().collect { streams ->
                    _state.update { it.copy(liveStreams = streams) }
                }
            },
            viewModelScope.launch {
                repository.observePages().collect { pages ->
                    _state.update { it.copy(pages = pages) }
                }
            },
            viewModelScope.launch {
                repository.observeFollowingPageIds(uid).collect { pageIds ->
                    _state.update { it.copy(followingPageIds = pageIds) }
                }
            },
            viewModelScope.launch {
                repository.observeStories().collect { stories ->
                    _state.update { it.copy(stories = stories) }
                    refreshViewedStories(uid, stories)
                }
            }
        )
    }

    private fun refreshViewedStories(uid: String, stories: List<Story>) {
        viewModelScope.launch {
            val viewed = mutableSetOf<String>()
            for (story in stories.take(40)) {
                if (runCatching { repository.hasViewedStory(story.id, uid) }.getOrDefault(false)) {
                    viewed.add(story.id)
                }
            }
            _state.update { it.copy(viewedStoryIds = viewed) }
        }
    }

    private fun refreshLikes(uid: String, posts: List<Post>) {
        viewModelScope.launch {
            val map = mutableMapOf<String, String>()
            for (post in posts.take(30)) {
                val reaction = runCatching { repository.getPostReaction(post.id, uid) }.getOrNull()
                if (reaction != null) {
                    map[post.id] = reaction
                }
            }
            _state.update { it.copy(postReactions = map) }
        }
    }

    fun refreshMusicCatalog() {
        viewModelScope.launch {
            val tracks = repository.fetchMusicCatalog()
            if (tracks.isNotEmpty()) {
                _state.update { it.copy(musicCatalog = tracks) }
            }
        }
    }

    fun refreshChatAssets() {
        viewModelScope.launch {
            val stickers = repository.fetchChatStickers()
            val gifs = repository.fetchChatGifs()
            _state.update {
                it.copy(
                    chatStickers = if (stickers.isNotEmpty()) stickers else it.chatStickers,
                    chatGifs = if (gifs.isNotEmpty()) gifs else it.chatGifs
                )
            }
        }
    }

    suspend fun enrollAndroidBiometric(activity: FragmentActivity, pin: String? = null): String {
        val me = _state.value.profile ?: throw IllegalStateException("Profile not ready.")
        val enrolled = WalletBiometricHelper.enrollWithBiometricPrompt(activity, me.uid)
        val saved = repository.enrollAndroidBiometric(
            credentialId = enrolled.credentialId,
            publicKeyBase64 = enrolled.publicKeySpkiBase64,
            biometricLabel = "Android Fingerprint / Face Unlock",
            pin = pin?.takeIf { it.isNotBlank() }
        )
        return "Enabled ${saved.biometricLabel} for Naira Wallet."
    }

    suspend fun verifyAndroidBiometric(
        activity: FragmentActivity,
        title: String = "Unlock JN Naira Wallet",
        subtitle: String = "Confirm with Fingerprint or Face Unlock"
    ): String {
        val me = _state.value.profile ?: throw IllegalStateException("Profile not ready.")
        val settings = _state.value.settings ?: throw IllegalStateException("Settings not loaded.")
        if (settings.biometricCredentialId.isBlank() || settings.biometricType != "android_ecdsa") {
            throw IllegalStateException("Android Fingerprint / Face Unlock is not enrolled on this device yet. Enable it in Security Settings.")
        }
        val challenge = repository.requestBiometricChallenge()
        val sigB64 = WalletBiometricHelper.signChallengeWithBiometricPrompt(
            activity = activity,
            uid = me.uid,
            credentialId = settings.biometricCredentialId,
            challenge = challenge,
            title = title,
            subtitle = subtitle
        )
        return repository.verifyAndroidBiometricSignature(settings.biometricCredentialId, sigB64)
    }

    suspend fun removeAndroidBiometric() {
        repository.removeAndroidBiometric()
    }

    suspend fun logCallSummary(target: PublicProfile, summaryText: String) {
        val me = _state.value.profile ?: return
        repository.sendDirectMessage(
            me = me,
            target = target,
            textRaw = summaryText,
            messageType = "call"
        )
    }

    fun refreshRememberedAccounts(context: Context) {
        val accounts = repository.loadRememberedAccounts(context)
        _state.update { it.copy(rememberedAccounts = accounts) }
    }

    fun recordRememberedAccount(context: Context) {
        val prof = _state.value.profile ?: return
        val user = _state.value.firebaseUser ?: return
        val updated = repository.saveRememberedAccount(context, prof, user)
        _state.update { it.copy(rememberedAccounts = updated) }
    }

    fun forgetRememberedAccount(context: Context, uid: String) {
        val updated = repository.forgetRememberedAccount(context, uid)
        _state.update { it.copy(rememberedAccounts = updated) }
    }

    fun selectTab(tab: AppTab) {
        _state.update {
            it.copy(
                activeTab = tab,
                viewedProfile = if (tab == AppTab.PROFILE) null else it.viewedProfile
            )
        }
    }

    fun openProfile(target: PublicProfile) {
        _state.update { it.copy(viewedProfile = target, activeTab = AppTab.PROFILE) }
    }

    fun openPages(pageId: String? = null) {
        _state.update { it.copy(selectedPageId = pageId, activeTab = AppTab.PAGES) }
    }

    fun selectPage(pageId: String?) {
        _state.update { it.copy(selectedPageId = pageId) }
    }

    fun openChatWith(target: PublicProfile) {
        _state.update { it.copy(selectedChatTarget = target, activeTab = AppTab.MESSAGES) }
    }

    fun clearChatTarget() {
        _state.update { it.copy(selectedChatTarget = null) }
    }

    fun toggleGlobalSound() {
        _state.update { it.copy(globalSoundOn = !it.globalSoundOn) }
    }

    fun handlePaystackDeepLink(reference: String?) {
        if (reference.isNullOrBlank()) return
        if (reference.startsWith("JNC_", ignoreCase = true)) {
            _state.update { it.copy(pendingCoinRef = reference, activeTab = AppTab.LIVE) }
        } else {
            _state.update { it.copy(pendingPaystackRef = reference, activeTab = AppTab.WALLET) }
        }
    }

    fun clearPendingPaystackRef() {
        _state.update { it.copy(pendingPaystackRef = null) }
    }

    fun clearPendingCoinRef() {
        _state.update { it.copy(pendingCoinRef = null) }
    }

    fun setAuthError(msg: String?) {
        _state.update { it.copy(authError = msg, authInfo = null) }
    }

    fun clearAuthFeedback() {
        _state.update { it.copy(authError = null, authInfo = null) }
    }

    private fun startOtpCooldown(seconds: Int = 60) {
        cooldownJob?.cancel()
        cooldownJob = viewModelScope.launch {
            var remaining = seconds
            while (remaining >= 0) {
                _state.update { it.copy(phoneCooldownSeconds = remaining) }
                if (remaining == 0) break
                delay(1000L)
                remaining--
            }
        }
    }

    fun startPhoneVerification(activity: Activity, e164Phone: String, isResend: Boolean = false) {
        if (_state.value.authBusy) return
        if (isResend && _state.value.phoneCooldownSeconds > 0) return

        _state.update {
            it.copy(
                authBusy = true,
                authError = null,
                authInfo = null,
                phoneE164Pending = e164Phone
            )
        }

        val callbacks = object : PhoneAuthProvider.OnVerificationStateChangedCallbacks() {
            override fun onVerificationCompleted(credential: PhoneAuthCredential) {
                viewModelScope.launch {
                    _state.update { it.copy(authBusy = true, authError = null, authInfo = "Phone verified automatically...") }
                    runCatching { repository.signInWithPhoneCredential(credential) }
                        .onFailure { err ->
                            _state.update {
                                it.copy(authBusy = false, authError = repository.mapAuthError(err))
                            }
                        }
                }
            }

            override fun onVerificationFailed(e: FirebaseException) {
                _state.update {
                    it.copy(
                        authBusy = false,
                        authError = repository.mapAuthError(e)
                    )
                }
            }

            override fun onCodeSent(
                verificationId: String,
                token: PhoneAuthProvider.ForceResendingToken
            ) {
                phoneResendToken = token
                _state.update {
                    it.copy(
                        authBusy = false,
                        authError = null,
                        authInfo = "6-digit OTP code sent to $e164Phone.",
                        phoneVerificationId = verificationId,
                        phoneE164Pending = e164Phone
                    )
                }
                startOtpCooldown(60)
            }
        }

        runCatching {
            repository.sendPhoneVerificationCode(
                activity = activity,
                e164Phone = e164Phone,
                resendToken = if (isResend) phoneResendToken else null,
                callbacks = callbacks
            )
        }.onFailure { err ->
            _state.update {
                it.copy(authBusy = false, authError = repository.mapAuthError(err))
            }
        }
    }

    fun submitPhoneOtp(smsCode: String) {
        val verificationId = _state.value.phoneVerificationId
        if (verificationId.isNullOrBlank()) {
            _state.update { it.copy(authError = "Request a new OTP verification code first.") }
            return
        }
        if (_state.value.authBusy) return
        viewModelScope.launch {
            _state.update { it.copy(authBusy = true, authError = null, authInfo = null) }
            runCatching { repository.verifyPhoneOtp(verificationId, smsCode) }
                .onFailure { err ->
                    _state.update {
                        it.copy(authBusy = false, authError = repository.mapAuthError(err))
                    }
                }
        }
    }

    fun resetPhoneVerification() {
        cooldownJob?.cancel()
        phoneResendToken = null
        _state.update {
            it.copy(
                authBusy = false,
                authError = null,
                authInfo = null,
                phoneVerificationId = null,
                phoneE164Pending = "",
                phoneCooldownSeconds = 0
            )
        }
    }

    fun registerWithEmail(email: String, password: String, confirmPassword: String) {
        if (_state.value.authBusy) return
        if (password != confirmPassword) {
            _state.update { it.copy(authError = "Passwords do not match.") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(authBusy = true, authError = null, authInfo = null) }
            runCatching { repository.registerWithEmail(email, password) }
                .onFailure { err ->
                    _state.update {
                        it.copy(authBusy = false, authError = repository.mapAuthError(err))
                    }
                }
        }
    }

    fun signInWithEmail(email: String, password: String) {
        if (_state.value.authBusy) return
        viewModelScope.launch {
            _state.update { it.copy(authBusy = true, authError = null, authInfo = null) }
            runCatching { repository.signInWithEmail(email, password) }
                .onFailure { err ->
                    _state.update {
                        it.copy(authBusy = false, authError = repository.mapAuthError(err))
                    }
                }
        }
    }

    fun sendPasswordReset(email: String) {
        if (_state.value.authBusy) return
        viewModelScope.launch {
            _state.update { it.copy(authBusy = true, authError = null, authInfo = null) }
            runCatching { repository.sendPasswordResetEmail(email) }
                .onSuccess {
                    _state.update {
                        it.copy(
                            authBusy = false,
                            authInfo = "Password reset link sent to ${email.trim()}. Check your inbox or spam folder."
                        )
                    }
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(authBusy = false, authError = repository.mapAuthError(err))
                    }
                }
        }
    }

    suspend fun signInWithGoogleToken(idToken: String) {
        repository.signInWithGoogleIdToken(idToken)
    }

    fun signOut(context: Context? = null) {
        cooldownJob?.cancel()
        phoneResendToken = null
        if (context != null) {
            val appCtx = context.applicationContext
            viewModelScope.launch {
                repository.unregisterAndroidPush(appCtx)
            }
        }
        repository.signOut()
    }

    fun ensureAndroidPushRegistered(context: Context, settings: UserSettings) {
        val appCtx = context.applicationContext
        if (!com.jnconnect.app.util.NotificationHelper.isBackgroundEnabled(appCtx) &&
            com.jnconnect.app.util.NotificationHelper.getPollToken(appCtx) != null
        ) {
            return
        }
        if (!com.jnconnect.app.util.NotificationHelper.hasNotificationPermission(appCtx)) {
            return
        }
        viewModelScope.launch {
            runCatching {
                repository.registerAndroidPush(appCtx, settings)
            }
        }
    }

    suspend fun toggleReaction(post: Post, emoji: String = "❤️") {
        val profile = _state.value.profile ?: return
        val uid = profile.uid
        val safeEmoji = if (emoji in Validation.POST_REACTIONS) emoji else "❤️"
        val prevMap = _state.value.postReactions
        val prevEmoji = prevMap[post.id]
        val nextMap = prevMap.toMutableMap()
        if (prevEmoji == safeEmoji) {
            nextMap.remove(post.id)
        } else {
            nextMap[post.id] = safeEmoji
        }
        _state.update { it.copy(postReactions = nextMap) }
        runCatching { repository.toggleReaction(post, uid, safeEmoji, profile.displayName) }.onFailure {
            _state.update { it.copy(postReactions = prevMap) }
        }
    }

    suspend fun toggleLike(post: Post) {
        val current = _state.value.postReactions[post.id]
        toggleReaction(post, current ?: "❤️")
    }

    suspend fun publishPost(
        context: Context,
        caption: String,
        mediaType: String,
        mediaUri: Uri?,
        category: String,
        onProgress: (Float) -> Unit,
        targetPage: Page? = null,
        musicUri: Uri? = null,
        musicTitle: String = "",
        musicArtist: String = "",
        musicUrl: String = "",
        musicSource: String = ""
    ) {
        val me = _state.value.profile ?: throw IllegalStateException("Profile not ready.")
        repository.publishPost(
            context = context,
            me = me,
            captionRaw = caption,
            mediaType = mediaType,
            mediaUri = mediaUri,
            category = category,
            onProgress = onProgress,
            targetPage = targetPage,
            musicUri = musicUri,
            musicTitle = musicTitle,
            musicArtist = musicArtist,
            musicUrl = musicUrl,
            musicSource = musicSource
        )
    }

    suspend fun deletePost(post: Post) {
        val uid = _state.value.profile?.uid ?: return
        repository.deletePost(post, uid)
    }

    suspend fun toggleFollow(target: PublicProfile) {
        val uid = _state.value.profile?.uid ?: return
        val isFollowing = target.uid in _state.value.followingIds
        repository.toggleFollow(uid, target, isFollowing)
    }

    suspend fun toggleFollowPage(page: Page) {
        val uid = _state.value.profile?.uid ?: return
        val isFollowing = page.id in _state.value.followingPageIds
        repository.toggleFollowPage(uid, page, isFollowing)
    }

    suspend fun sendDirectMessage(target: PublicProfile, text: String) {
        val me = _state.value.profile ?: return
        repository.sendDirectMessage(me, target, text)
    }

    suspend fun updateProfile(
        displayName: String,
        handle: String,
        bio: String,
        work: String,
        school: String,
        relationshipStatus: String,
        location: String,
        avatarUrl: String,
        coverUrl: String,
        privacyBio: PrivacyLevel,
        privacyWork: PrivacyLevel,
        privacySchool: PrivacyLevel,
        privacyRelationship: PrivacyLevel,
        privacyLocation: PrivacyLevel
    ) {
        val me = _state.value.profile ?: return
        repository.updateProfile(
            me, displayName, handle, bio, work, school, relationshipStatus,
            location, avatarUrl, coverUrl, privacyBio, privacyWork, privacySchool,
            privacyRelationship, privacyLocation
        )
    }

    suspend fun initializePaystackDeposit(
        amount: Double,
        idempotencyKey: String,
        channels: List<String>? = null
    ): PaystackInitResult {
        val uid = _state.value.profile?.uid ?: throw IllegalStateException("Profile not ready.")
        val wallet = _state.value.wallet ?: throw IllegalStateException("Wallet not ready.")
        return repository.initializePaystackDeposit(uid, wallet, amount, idempotencyKey, channels)
    }

    suspend fun verifyPaystackDeposit(reference: String): PaystackVerifyResult {
        val uid = _state.value.profile?.uid ?: throw IllegalStateException("Profile not ready.")
        val wallet = _state.value.wallet ?: throw IllegalStateException("Wallet not ready.")
        return repository.verifyPaystackDeposit(uid, wallet, reference)
    }

    suspend fun startLiveStream(
        title: String,
        topic: String,
        layoutMode: String = "solo",
        broadcastSource: String = "camera",
        gameTitle: String = ""
    ): String {
        val me = _state.value.profile ?: throw IllegalStateException("Profile not ready.")
        return repository.startLiveStream(me, title, topic, layoutMode, broadcastSource, gameTitle)
    }

    suspend fun updateLiveLayout(
        streamId: String,
        layoutMode: String,
        broadcastSource: String,
        gameTitle: String
    ) {
        repository.updateLiveLayout(streamId, layoutMode, broadcastSource, gameTitle)
    }

    suspend fun endLiveStream(streamId: String) {
        repository.endLiveStream(streamId)
    }

    suspend fun joinLiveViewer(streamId: String) {
        val me = _state.value.profile ?: return
        repository.joinLiveViewer(streamId, me)
    }

    suspend fun leaveLiveViewer(streamId: String) {
        val uid = _state.value.profile?.uid ?: return
        repository.leaveLiveViewer(streamId, uid)
    }

    suspend fun likeLiveStream(streamId: String) {
        repository.likeLiveStream(streamId)
    }

    suspend fun sendLiveComment(
        streamId: String,
        text: String,
        kind: String = "chat",
        tipAmount: Double = 0.0
    ) {
        val me = _state.value.profile ?: return
        repository.sendLiveComment(streamId, me, text, kind, tipAmount)
    }

    suspend fun createStory(
        context: Context,
        mediaType: String,
        mediaUri: Uri?,
        text: String,
        bgGradient: String,
        onProgress: (Float) -> Unit,
        musicUri: Uri? = null,
        musicTitle: String = "",
        musicArtist: String = "",
        musicUrl: String = "",
        musicSource: String = ""
    ) {
        val me = _state.value.profile ?: throw IllegalStateException("Profile not ready.")
        repository.createStory(
            context = context,
            me = me,
            mediaType = mediaType,
            mediaUri = mediaUri,
            textRaw = text,
            bgGradientRaw = bgGradient,
            onProgress = onProgress,
            musicUri = musicUri,
            musicTitle = musicTitle,
            musicArtist = musicArtist,
            musicUrl = musicUrl,
            musicSource = musicSource
        )
    }

    suspend fun deleteStory(story: Story) {
        val uid = _state.value.profile?.uid ?: return
        repository.deleteStory(story, uid)
    }

    suspend fun markStoryViewed(storyId: String, reaction: String? = null) {
        val me = _state.value.profile ?: return
        _state.update { it.copy(viewedStoryIds = it.viewedStoryIds + storyId) }
        repository.markStoryViewed(storyId, me, reaction)
    }

    override fun onCleared() {
        chatSocket.close()
        super.onCleared()
    }
}

