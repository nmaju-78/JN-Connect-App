package com.jnconnect.app

import android.content.Context
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.FirebaseUser
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.AppTab
import com.jnconnect.app.model.BlockedUser
import com.jnconnect.app.model.Conversation
import com.jnconnect.app.model.PaystackInitResult
import com.jnconnect.app.model.PaystackVerifyResult
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PrivacyLevel
import com.jnconnect.app.model.ProviderStatus
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.UserAccount
import com.jnconnect.app.model.UserSettings
import com.jnconnect.app.model.Wallet
import com.jnconnect.app.model.WalletTransaction
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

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
    val likedPostIds: Set<String> = emptySet(),
    val transactions: List<WalletTransaction> = emptyList(),
    val conversations: List<Conversation> = emptyList(),
    val blockedUsers: List<BlockedUser> = emptyList(),
    val providerStatus: ProviderStatus = ProviderStatus(),
    val activeTab: AppTab = AppTab.FEED,
    val viewedProfile: PublicProfile? = null,
    val selectedChatTarget: PublicProfile? = null,
    val pendingPaystackRef: String? = null,
    val globalSoundOn: Boolean = false,
    val authError: String? = null
)

class JnViewModel(
    val repository: JnRepository = JnRepository()
) : ViewModel() {

    private val _state = MutableStateFlow(JnUiState())
    val state: StateFlow<JnUiState> = _state.asStateFlow()

    private var userJobs: List<Job> = emptyList()

    init {
        viewModelScope.launch {
            val ps = repository.getProviderStatus()
            _state.update { it.copy(providerStatus = ps) }
        }
        viewModelScope.launch {
            repository.observeAuthUser().collect { user ->
                userJobs.forEach { it.cancel() }
                userJobs = emptyList()

                if (user == null) {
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
                            likedPostIds = emptySet(),
                            transactions = emptyList(),
                            conversations = emptyList(),
                            blockedUsers = emptyList()
                        )
                    }
                } else {
                    _state.update { it.copy(authReady = true, firebaseUser = user, loadingProfile = true, authError = null) }
                    attachUserStreams(user.uid)
                }
            }
        }
    }

    private fun attachUserStreams(uid: String) {
        userJobs = listOf(
            viewModelScope.launch {
                repository.observeProfile(uid).collect { prof ->
                    _state.update { it.copy(profile = prof, loadingProfile = false) }
                }
            },
            viewModelScope.launch {
                repository.observeAccount(uid).collect { acct ->
                    _state.update { it.copy(account = acct) }
                }
            },
            viewModelScope.launch {
                repository.observeWallet(uid).collect { wallet ->
                    _state.update { it.copy(wallet = wallet) }
                    val txs = _state.value.transactions
                    if (wallet != null && txs.isNotEmpty()) {
                        repository.resetUnverifiedLegacyWalletIfNeeded(uid, wallet, txs)
                    }
                }
            },
            viewModelScope.launch {
                repository.observeSettings(uid).collect { settings ->
                    _state.update { it.copy(settings = settings) }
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
            }
        )
    }

    private fun refreshLikes(uid: String, posts: List<Post>) {
        viewModelScope.launch {
            val liked = mutableSetOf<String>()
            for (post in posts.take(30)) {
                if (runCatching { repository.hasLikedPost(post.id, uid) }.getOrDefault(false)) {
                    liked.add(post.id)
                }
            }
            _state.update { it.copy(likedPostIds = liked) }
        }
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
        if (!reference.isNullOrBlank()) {
            _state.update { it.copy(pendingPaystackRef = reference, activeTab = AppTab.WALLET) }
        }
    }

    fun clearPendingPaystackRef() {
        _state.update { it.copy(pendingPaystackRef = null) }
    }

    fun setAuthError(msg: String?) {
        _state.update { it.copy(authError = msg) }
    }

    suspend fun signInWithGoogleToken(idToken: String) {
        repository.signInWithGoogleIdToken(idToken)
    }suspend fun signUpWithEmail(
    email: String,
    password: String
): FirebaseUser {
    val result = auth.createUserWithEmailAndPassword(
        email.trim(),
        password
    ).await()

    return result.user
        ?: throw IllegalStateException("Account creation failed.")
}

suspend fun signInWithEmail(
    email: String,
    password: String
): FirebaseUser {
    val result = auth.signInWithEmailAndPassword(
        email.trim(),
        password
    ).await()

    return result.user
        ?: throw IllegalStateException("Login failed.")
}

suspend fun resetEmailPassword(email: String) {
    auth.sendPasswordResetEmail(email.trim()).await()
}

    fun signOut() {
        repository.signOut()
    }

    suspend fun toggleLike(post: Post) {
        val uid = _state.value.profile?.uid ?: return
        val currentlyLiked = post.id in _state.value.likedPostIds
        _state.update {
            it.copy(likedPostIds = if (currentlyLiked) it.likedPostIds - post.id else it.likedPostIds + post.id)
        }
        runCatching { repository.toggleLike(post, uid, currentlyLiked) }.onFailure {
            _state.update {
                it.copy(likedPostIds = if (currentlyLiked) it.likedPostIds + post.id else it.likedPostIds - post.id)
            }
        }
    }

    suspend fun publishPost(
        context: Context,
        caption: String,
        mediaType: String,
        mediaUri: Uri?,
        category: String,
        onProgress: (Float) -> Unit
    ) {
        val me = _state.value.profile ?: throw IllegalStateException("Profile not ready.")
        repository.publishPost(context, me, caption, mediaType, mediaUri, category, onProgress)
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

    suspend fun initializePaystackDeposit(amount: Double, idempotencyKey: String): PaystackInitResult {
        val uid = _state.value.profile?.uid ?: throw IllegalStateException("Profile not ready.")
        val wallet = _state.value.wallet ?: throw IllegalStateException("Wallet not ready.")
        return repository.initializePaystackDeposit(uid, wallet, amount, idempotencyKey)
    }

    suspend fun verifyPaystackDeposit(reference: String): PaystackVerifyResult {
        val uid = _state.value.profile?.uid ?: throw IllegalStateException("Profile not ready.")
        val wallet = _state.value.wallet ?: throw IllegalStateException("Wallet not ready.")
        return repository.verifyPaystackDeposit(uid, wallet, reference)
    }
}
