package com.jnconnect.app.data

import android.app.Activity
import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
import com.google.firebase.Timestamp
import com.google.firebase.auth.EmailAuthProvider
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import com.google.firebase.auth.FirebaseAuthWeakPasswordException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.PhoneAuthCredential
import com.google.firebase.auth.PhoneAuthOptions
import com.google.firebase.auth.PhoneAuthProvider
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.FieldValue
import com.jnconnect.app.model.BankOption
import com.jnconnect.app.model.BankReceiveAccountResult
import com.jnconnect.app.model.BankResolveResult
import com.jnconnect.app.model.BankTransferCheckRef
import com.jnconnect.app.model.BlockedUser
import com.jnconnect.app.model.CoinRechargeInitResult
import com.jnconnect.app.model.CoinRechargeVerifyResult
import com.jnconnect.app.model.Conversation
import com.jnconnect.app.model.DirectMessage
import com.jnconnect.app.model.GiftConvertResult
import com.jnconnect.app.model.GiftWithdrawResult
import com.jnconnect.app.model.GroupChat
import com.jnconnect.app.model.GroupMessage
import com.jnconnect.app.model.JnAiMessage
import com.jnconnect.app.model.LiveCoinBalanceResult
import com.jnconnect.app.model.LiveComment
import com.jnconnect.app.model.LiveGiftCatalog
import com.jnconnect.app.model.LiveGiftLeaderboard
import com.jnconnect.app.model.LiveStream
import com.jnconnect.app.model.LiveStreamGiftSummary
import com.jnconnect.app.model.MusicCatalogTrack
import com.jnconnect.app.model.PageMessageThread
import com.jnconnect.app.model.SendLiveGiftResult
import com.jnconnect.app.model.Page
import com.jnconnect.app.model.PaystackInitResult
import com.jnconnect.app.model.PaystackVerifyResult
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PostComment
import com.jnconnect.app.model.PrivacyLevel
import com.jnconnect.app.model.ProviderStatus
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.RememberedAccount
import com.jnconnect.app.model.Story
import com.jnconnect.app.model.StoryView
import com.jnconnect.app.model.UserAccount
import com.jnconnect.app.model.UserSettings
import com.jnconnect.app.model.Wallet
import com.jnconnect.app.model.WalletTransaction
import com.jnconnect.app.util.ScryptPin
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.math.ceil

class JnRepository(
    val api: ApiClient = ApiClient()
) {
    private val auth = JnFirebase.auth
    private val db = JnFirebase.db

    // Ephemeral in-memory credentials for cross-validation only (never persisted to storage or Firestore)
    @Volatile
    private var sessionLoginPassword: String = ""

    @Volatile
    private var sessionWalletPin: String = ""

    @Volatile
    private var localPinFailCount: Int = 0

    @Volatile
    private var localPinLockUntilMs: Long = 0L

    fun currentUser(): FirebaseUser? = auth.currentUser

    private fun sanitizeProfileFields(p: PublicProfile): Triple<String, String, String> {
        val safeName = p.displayName.trim().let { if (it.length >= 2) it.take(60) else "JN Member" }
        val safeHandle = Validation.sanitizeHandle(p.handle.ifBlank { "member" })
            .let { if (it.length >= 3) it.take(24) else "jn_member" }
        val safeAvatar = p.avatarUrl.take(400_000)
        return Triple(safeName, safeHandle, safeAvatar)
    }

    fun observeAuthUser(): Flow<FirebaseUser?> = callbackFlow {
        val listener = com.google.firebase.auth.FirebaseAuth.AuthStateListener { fa ->
            if (fa.currentUser == null) {
                sessionLoginPassword = ""
                sessionWalletPin = ""
            }
            trySend(fa.currentUser)
        }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }

    suspend fun signInWithGoogleIdToken(idToken: String): FirebaseUser {
        val cred = GoogleAuthProvider.getCredential(idToken, null)
        val result = auth.signInWithCredential(cred).await()
        return result.user ?: throw IllegalStateException("Google Sign-In failed.")
    }

    suspend fun registerWithEmail(emailRaw: String, password: String): FirebaseUser {
        val email = emailRaw.trim()
        Validation.validateEmail(email)?.let { throw IllegalArgumentException(it) }
        Validation.validatePasswordDistinctFromPin(
            password,
            sessionWalletPin.ifBlank { null }
        )?.let { throw IllegalArgumentException(it) }
        val result = auth.createUserWithEmailAndPassword(email, password).await()
        val user = result.user ?: throw IllegalStateException("Could not create account.")
        sessionLoginPassword = password
        runCatching { user.sendEmailVerification().await() }
        return user
    }

    suspend fun signInWithEmail(emailRaw: String, password: String): FirebaseUser {
        val email = emailRaw.trim()
        Validation.validateEmail(email)?.let { throw IllegalArgumentException(it) }
        if (password.isBlank()) throw IllegalArgumentException("Enter your password.")
        val result = auth.signInWithEmailAndPassword(email, password).await()
        sessionLoginPassword = password
        return result.user ?: throw IllegalStateException("Email sign-in failed.")
    }

    suspend fun sendPasswordResetEmail(emailRaw: String) {
        val email = emailRaw.trim()
        Validation.validateEmail(email)?.let { throw IllegalArgumentException(it) }
        auth.sendPasswordResetEmail(email).await()
    }

    suspend fun sendEmailVerificationLink() {
        val user = currentUser() ?: throw IllegalStateException("Please sign in first.")
        user.sendEmailVerification().await()
    }

    fun sendPhoneVerificationCode(
        activity: Activity,
        e164Phone: String,
        resendToken: PhoneAuthProvider.ForceResendingToken?,
        callbacks: PhoneAuthProvider.OnVerificationStateChangedCallbacks
    ) {
        val builder = PhoneAuthOptions.newBuilder(auth)
            .setPhoneNumber(e164Phone)
            .setTimeout(60L, TimeUnit.SECONDS)
            .setActivity(activity)
            .setCallbacks(callbacks)
        if (resendToken != null) {
            builder.setForceResendingToken(resendToken)
        }
        PhoneAuthProvider.verifyPhoneNumber(builder.build())
    }

    suspend fun signInWithPhoneCredential(credential: PhoneAuthCredential): FirebaseUser {
        val result = auth.signInWithCredential(credential).await()
        return result.user ?: throw IllegalStateException("Phone verification sign-in failed.")
    }

    suspend fun verifyPhoneOtp(verificationId: String, smsCode: String): FirebaseUser {
        val cleanCode = smsCode.trim().filter { it.isDigit() }
        if (cleanCode.length != 6) {
            throw IllegalArgumentException("Enter the 6-digit OTP code sent via SMS.")
        }
        val credential = PhoneAuthProvider.getCredential(verificationId, cleanCode)
        return signInWithPhoneCredential(credential)
    }

    fun mapAuthError(err: Throwable): String {
        return when (err) {
            is IllegalArgumentException -> err.message ?: "Check your details and try again."
            is FirebaseNetworkException -> "Network connection error. Please check your internet and try again."
            is FirebaseTooManyRequestsException -> "Too many verification attempts. Please wait a few minutes before trying again."
            is FirebaseAuthUserCollisionException -> "An account with these details already exists. Try logging in instead."
            is FirebaseAuthWeakPasswordException -> "Password is too weak. Use at least 8 characters with letters and numbers."
            is FirebaseAuthInvalidUserException -> "No JN CONNECT account was found with these details."
            is FirebaseAuthInvalidCredentialsException -> when (err.errorCode) {
                "ERROR_INVALID_VERIFICATION_CODE" -> "Incorrect OTP code. Check the SMS code and try again."
                "ERROR_SESSION_EXPIRED" -> "This OTP code has expired. Tap Resend OTP for a fresh code."
                "ERROR_INVALID_PHONE_NUMBER" -> "Enter a valid mobile phone number with country code."
                "ERROR_INVALID_EMAIL" -> "Enter a valid email address."
                else -> "Incorrect email, password, or verification code."
            }
            is FirebaseAuthException -> when (err.errorCode) {
                "ERROR_OPERATION_NOT_ALLOWED" -> "This sign-in method needs to be enabled in Firebase Console."
                "ERROR_INVALID_VERIFICATION_CODE" -> "Incorrect OTP code. Check the SMS code and try again."
                "ERROR_SESSION_EXPIRED" -> "This OTP code has expired. Tap Resend OTP for a fresh code."
                "ERROR_QUOTA_EXCEEDED" -> "SMS verification limit reached temporarily. Please try again later."
                else -> err.localizedMessage ?: "Authentication failed. Please try again."
            }
            else -> err.localizedMessage ?: "Authentication failed. Please try again."
        }
    }

    fun signOut() {
        sessionLoginPassword = ""
        sessionWalletPin = ""
        auth.signOut()
    }

    suspend fun checkHandleAvailable(rawHandle: String): Boolean {
        val clean = Validation.sanitizeHandle(rawHandle)
        if (Validation.validateHandle(clean) != null) return false
        val snap = db.collection("handles").document(clean).get().await()
        return !snap.exists()
    }

    suspend fun registerProfile(
        user: FirebaseUser,
        handleRaw: String,
        displayNameRaw: String,
        bioRaw: String,
        locationRaw: String,
        avatarUrl: String,
        phoneRaw: String
    ) {
        val existingProfileSnap = db.collection("publicProfiles").document(user.uid).get().await()
        val existingWalletSnap = db.collection("wallets").document(user.uid).get().await()
        if (existingProfileSnap.exists() && existingWalletSnap.exists()) {
            // Existing user already has a profile and wallet — preserve their account and data
            return
        }

        val handle = Validation.sanitizeHandle(handleRaw)
        Validation.validateHandle(handle)?.let { throw IllegalArgumentException(it) }
        val displayName = displayNameRaw.trim()
        Validation.validateDisplayName(displayName)?.let { throw IllegalArgumentException(it) }

        val existingHandle = db.collection("handles").document(handle).get().await()
        if (existingHandle.exists() && existingHandle.getString("uid") != user.uid) {
            throw IllegalStateException("This @handle is already taken. Choose another one.")
        }

        if (user.displayName.isNullOrBlank()) {
            runCatching {
                val updates = UserProfileChangeRequest.Builder()
                    .setDisplayName(displayName)
                    .build()
                user.updateProfile(updates).await()
            }
        }

        val acctNum = Validation.deriveAccountNumber(user.uid)
        val verifiedPhone = user.phoneNumber?.trim().orEmpty()
        val cleanPhone = (if (verifiedPhone.isNotBlank()) verifiedPhone else phoneRaw.trim())
            .take(Validation.PHONE_MAX)
        val cleanEmail = (user.email ?: "").trim().take(160)
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()

        batch.set(
            db.collection("handles").document(handle),
            mapOf(
                "handle" to handle,
                "uid" to user.uid,
                "createdAt" to now
            )
        )

        if (!db.collection("users").document(user.uid).get().await().exists()) {
            batch.set(
                db.collection("users").document(user.uid),
                mapOf(
                    "uid" to user.uid,
                    "email" to cleanEmail,
                    "phone" to cleanPhone,
                    "handle" to handle,
                    "displayName" to displayName,
                    "createdAt" to now,
                    "updatedAt" to now
                )
            )
        }

        if (!existingProfileSnap.exists()) {
            batch.set(
                db.collection("publicProfiles").document(user.uid),
                mapOf(
                    "uid" to user.uid,
                    "handle" to handle,
                    "displayName" to displayName,
                    "bio" to bioRaw.trim().take(Validation.BIO_MAX),
                    "work" to "",
                    "school" to "",
                    "relationshipStatus" to "",
                    "avatarUrl" to avatarUrl,
                    "coverUrl" to "",
                    "location" to locationRaw.trim().take(Validation.LOCATION_MAX),
                    "accountNumber" to acctNum,
                    "privacyBio" to "public",
                    "privacyWork" to "public",
                    "privacySchool" to "public",
                    "privacyRelationship" to "followers",
                    "privacyLocation" to "public",
                    "isPublic" to true,
                    "followersCount" to 0L,
                    "followingCount" to 0L,
                    "postsCount" to 0L,
                    "createdAt" to now,
                    "updatedAt" to now
                )
            )
        }

        // New user wallets ALWAYS start at ₦0.00 (no demo/starting credit); existing wallets are never overwritten
        if (!existingWalletSnap.exists()) {
            batch.set(
                db.collection("wallets").document(user.uid),
                mapOf(
                    "uid" to user.uid,
                    "balance" to 0.0,
                    "currency" to "NGN",
                    "totalSent" to 0.0,
                    "totalReceived" to 0.0,
                    "lastTxId" to "init",
                    "createdAt" to now,
                    "updatedAt" to now
                )
            )
        }

        if (!db.collection("userSettings").document(user.uid).get().await().exists()) {
            batch.set(
                db.collection("userSettings").document(user.uid),
                mapOf(
                    "uid" to user.uid,
                    "notifyLikes" to true,
                    "notifyComments" to true,
                    "notifyMessages" to true,
                    "notifyPayments" to true,
                    "twoFactorPrompt" to false,
                    "loginAlerts" to true,
                    "biometricLock" to false,
                    "profileDiscoverable" to true,
                    "allowDmsFrom" to "everyone",
                    "privacyPhoneLookup" to true,
                    "pinHash" to "",
                    "pinSet" to false,
                    "pinUpdatedAt" to "",
                    "biometricCredentialId" to "",
                    "biometricPublicKey" to "",
                    "biometricType" to "",
                    "biometricLabel" to "",
                    "biometricEnrolledAt" to "",
                    "createdAt" to now,
                    "updatedAt" to now
                )
            )
        }

        val dirData = mapOf(
            "uid" to user.uid,
            "handle" to handle,
            "displayName" to displayName,
            "avatarUrl" to avatarUrl,
            "accountNumber" to acctNum,
            "updatedAt" to now
        )
        batch.set(db.collection("paymentDirectory").document("h_$handle"), dirData + ("lookupKey" to "h_$handle"))
        batch.set(db.collection("paymentDirectory").document("a_$acctNum"), dirData + ("lookupKey" to "a_$acctNum"))

        if (cleanPhone.isNotBlank()) {
            Validation.hashPhoneLookupKey(cleanPhone)?.let { phoneKey ->
                batch.set(db.collection("paymentDirectory").document(phoneKey), dirData + ("lookupKey" to phoneKey))
            }
        }

        batch.commit().await()
    }

    fun observeProfile(uid: String): Flow<PublicProfile?> = callbackFlow {
        val reg = db.collection("publicProfiles").document(uid)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) trySend(PublicProfile.fromDoc(snap))
            }
        awaitClose { reg.remove() }
    }

    fun observeAccount(uid: String): Flow<UserAccount?> = callbackFlow {
        val reg = db.collection("users").document(uid)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) trySend(UserAccount.fromDoc(snap))
            }
        awaitClose { reg.remove() }
    }

    fun observeWallet(uid: String): Flow<Wallet?> = callbackFlow {
        val reg = db.collection("wallets").document(uid)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) trySend(Wallet.fromDoc(snap))
            }
        awaitClose { reg.remove() }
    }

    fun observeSettings(uid: String): Flow<UserSettings?> = callbackFlow {
        val reg = db.collection("userSettings").document(uid)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) trySend(UserSettings.fromDoc(snap))
            }
        awaitClose { reg.remove() }
    }

    fun observePosts(): Flow<List<Post>> = callbackFlow {
        val reg = db.collection("posts")
            .whereEqualTo("visibility", "public")
            .limit(60)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val items = snap.documents.mapNotNull { Post.fromDoc(it) }
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(items)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observePublicProfiles(): Flow<List<PublicProfile>> = callbackFlow {
        val reg = db.collection("publicProfiles")
            .whereEqualTo("isPublic", true)
            .limit(50)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    trySend(snap.documents.mapNotNull { PublicProfile.fromDoc(it) })
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeFollowingIds(uid: String): Flow<Set<String>> = callbackFlow {
        val reg = db.collection("follows")
            .whereEqualTo("followerUid", uid)
            .limit(200)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    trySend(snap.documents.mapNotNull { it.getString("followingUid") }.toSet())
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeTransactions(uid: String): Flow<List<WalletTransaction>> = callbackFlow {
        val reg = db.collection("walletTransactions")
            .whereArrayContains("participantUids", uid)
            .limit(100)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val list = snap.documents.mapNotNull { WalletTransaction.fromDoc(it) }
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(list)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeConversations(uid: String): Flow<List<Conversation>> = callbackFlow {
        val reg = db.collection("conversations")
            .whereArrayContains("participantUids", uid)
            .limit(50)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val list = snap.documents.mapNotNull { Conversation.fromDoc(it) }
                        .sortedByDescending { it.updatedAt?.toDate()?.time ?: 0L }
                    trySend(list)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeBlockedUsers(uid: String): Flow<List<BlockedUser>> = callbackFlow {
        val reg = db.collection("blocks")
            .whereEqualTo("blockerUid", uid)
            .limit(100)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val list = snap.documents.mapNotNull { BlockedUser.fromDoc(it) }
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(list)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observePostComments(
        postId: String,
        onError: ((String) -> Unit)? = null
    ): Flow<List<PostComment>> = callbackFlow {
        val reg = db.collection("posts").document(postId)
            .collection("comments")
            .whereEqualTo("postId", postId)
            .limit(60)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    onError?.invoke(err.localizedMessage ?: "Unable to load comments.")
                } else if (snap != null) {
                    onError?.invoke("")
                    val list = snap.documents.mapNotNull { PostComment.fromDoc(it) }
                        .sortedBy { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(list)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeMessages(
        conversationId: String,
        currentUid: String,
        onError: ((String) -> Unit)? = null
    ): Flow<List<DirectMessage>> = callbackFlow {
        if (currentUid.isBlank() || conversationId.isBlank()) {
            trySend(emptyList())
            awaitClose { }
            return@callbackFlow
        }
        val reg = db.collection("conversations").document(conversationId)
            .collection("messages")
            .whereArrayContains("participantUids", currentUid)
            .limit(100)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    onError?.invoke(err.localizedMessage ?: "Unable to load conversation messages.")
                } else if (snap != null) {
                    onError?.invoke("")
                    val list = snap.documents.mapNotNull { DirectMessage.fromDoc(it) }
                        .sortedBy { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(list)
                }
            }
        awaitClose { reg.remove() }
    }

    suspend fun getPostReaction(postId: String, uid: String): String? {
        val snap = db.collection("posts").document(postId).collection("likes").document(uid).get().await()
        if (!snap.exists()) return null
        val emoji = snap.getString("reaction").orEmpty()
        return if (emoji in Validation.POST_REACTIONS) emoji else "❤️"
    }

    suspend fun toggleReaction(post: Post, uid: String, targetEmoji: String = "❤️", senderName: String = "") {
        val safeEmoji = if (targetEmoji in Validation.POST_REACTIONS) targetEmoji else "❤️"
        val postRef = db.collection("posts").document(post.id)
        val likeRef = postRef.collection("likes").document(uid)
        var shouldNotify = false

        db.runTransaction { tx ->
            val postSnap = tx.get(postRef)
            if (!postSnap.exists()) return@runTransaction
            val likeSnap = tx.get(likeRef)
            val currentLikes = (postSnap.getLong("likesCount") ?: 0L).coerceAtLeast(0L)
            val counts = mutableMapOf<String, Long>()
            val existingCounts = postSnap.get("reactionCounts") as? Map<*, *>
            existingCounts?.forEach { (k, v) ->
                val key = k as? String ?: return@forEach
                val num = (v as? Number)?.toLong()?.coerceAtLeast(0L) ?: 0L
                if (key in Validation.POST_REACTIONS && num > 0L) {
                    counts[key] = num
                }
            }

            val prevEmoji = if (likeSnap.exists()) {
                val r = likeSnap.getString("reaction").orEmpty()
                if (r in Validation.POST_REACTIONS) r else "❤️"
            } else {
                null
            }

            val now = FieldValue.serverTimestamp()
            when {
                prevEmoji == null -> {
                    tx.set(
                        likeRef,
                        mapOf(
                            "uid" to uid,
                            "postId" to post.id,
                            "reaction" to safeEmoji,
                            "createdAt" to now
                        )
                    )
                    counts[safeEmoji] = (counts[safeEmoji] ?: 0L) + 1L
                    tx.update(
                        postRef,
                        mapOf(
                            "likesCount" to (currentLikes + 1L),
                            "reactionCounts" to counts,
                            "updatedAt" to now
                        )
                    )
                }
                prevEmoji == safeEmoji -> {
                    tx.delete(likeRef)
                    val dec = (counts[prevEmoji] ?: 1L) - 1L
                    if (dec > 0L) counts[prevEmoji] = dec else counts.remove(prevEmoji)
                    tx.update(
                        postRef,
                        mapOf(
                            "likesCount" to (currentLikes - 1L).coerceAtLeast(0L),
                            "reactionCounts" to counts,
                            "updatedAt" to now
                        )
                    )
                }
                else -> {
                    tx.update(likeRef, "reaction", safeEmoji)
                    val dec = (counts[prevEmoji] ?: 1L) - 1L
                    if (dec > 0L) counts[prevEmoji] = dec else counts.remove(prevEmoji)
                    counts[safeEmoji] = (counts[safeEmoji] ?: 0L) + 1L
                    shouldNotify = true
                    tx.update(
                        postRef,
                        mapOf(
                            "likesCount" to currentLikes,
                            "reactionCounts" to counts,
                            "updatedAt" to now
                        )
                    )
                }
            }
        }.await()

        if (shouldNotify && post.authorUid.isNotBlank() && post.authorUid != uid) {
            sendBackgroundPush(
                targetUid = post.authorUid,
                type = "like",
                title = senderName.ifBlank { "JN CONNECT" },
                bodyText = "Reacted $safeEmoji to your post",
                url = "/?tab=feed",
                tag = "jn-like-${post.id}"
            )
        }
    }

    suspend fun addComment(post: Post, me: PublicProfile, rawText: String) {
        val text = rawText.trim().take(Validation.COMMENT_MAX)
        if (text.isBlank()) throw IllegalArgumentException("Enter a comment.")
        val safeName = me.displayName.trim().let { if (it.length >= 2) it.take(60) else "JN Member" }
        val safeHandle = Validation.sanitizeHandle(me.handle.ifBlank { "member" })
            .let { if (it.length >= 3) it.take(24) else "jn_member" }
        val safeAvatar = me.avatarUrl.take(400_000)

        val commentId = "c_${UUID.randomUUID().toString().replace("-", "").take(16)}"
        val postRef = db.collection("posts").document(post.id)
        val batch = db.batch()
        batch.set(
            postRef.collection("comments").document(commentId),
            mapOf(
                "id" to commentId,
                "postId" to post.id,
                "authorUid" to me.uid,
                "authorName" to safeName,
                "authorHandle" to safeHandle,
                "authorAvatar" to safeAvatar,
                "text" to text,
                "createdAt" to FieldValue.serverTimestamp()
            )
        )
        batch.update(postRef, mapOf("commentsCount" to FieldValue.increment(1), "updatedAt" to FieldValue.serverTimestamp()))
        batch.commit().await()
        if (post.authorUid.isNotBlank() && post.authorUid != me.uid) {
            sendBackgroundPush(
                targetUid = post.authorUid,
                type = "comment",
                title = safeName,
                bodyText = "Commented: ${text.take(120)}",
                url = "/?tab=feed",
                tag = "jn-comment-${post.id}"
            )
        }
    }

    private suspend fun resolveMusicAttachment(
        context: Context,
        user: FirebaseUser,
        tokenProvider: suspend (Boolean) -> String,
        musicUri: Uri?,
        musicTitleRaw: String,
        musicArtistRaw: String,
        musicUrlRaw: String,
        musicSourceRaw: String,
        onProgress: (Float) -> Unit
    ): Map<String, String> {
        val title = musicTitleRaw.trim().take(100)
        val artist = musicArtistRaw.trim().take(80)
        if (musicUri != null) {
            val uploadedAudioUrl = uploadMediaWithFirestoreFallback(
                context = context,
                user = user,
                tokenProvider = tokenProvider,
                uri = musicUri,
                mediaKind = "audio",
                onProgress = onProgress
            )
            return mapOf(
                "musicTitle" to title.ifBlank { "Custom Audio" },
                "musicArtist" to artist.ifBlank { "Uploaded Audio" },
                "musicUrl" to uploadedAudioUrl,
                "musicSource" to "file"
            )
        }
        val cleanUrl = musicUrlRaw.trim().take(500)
        if (cleanUrl.isBlank()) {
            return emptyMap()
        }
        val validSource = when (musicSourceRaw) {
            "library", "file", "online" -> musicSourceRaw
            else -> if (cleanUrl.startsWith("/api/music/")) "library" else "online"
        }
        if (validSource == "online") {
            Validation.validateAudioUrl(cleanUrl)?.let { throw IllegalArgumentException(it) }
        }
        return mapOf(
            "musicTitle" to title.ifBlank { "Background Music" },
            "musicArtist" to artist.ifBlank { "Online Track" },
            "musicUrl" to cleanUrl,
            "musicSource" to validSource
        )
    }

    suspend fun publishPost(
        context: Context,
        me: PublicProfile,
        captionRaw: String,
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
        val caption = captionRaw.trim().take(Validation.CAPTION_MAX)
        if (mediaType == "text" && caption.isBlank()) {
            throw IllegalArgumentException("Write a caption before publishing.")
        }
        if (targetPage != null && targetPage.ownerUid != me.uid) {
            throw IllegalStateException("Only the Page owner can publish as this Page.")
        }

        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val tokenProvider: suspend (Boolean) -> String = { forceRefresh ->
            user.getIdToken(forceRefresh).await().token
                ?: throw IllegalStateException("Unable to authenticate upload. Please sign in again.")
        }

        val hasMusic = mediaType == "photo" && (musicUri != null || musicUrl.isNotBlank())
        val finalMediaUrl = when {
            mediaType == "text" || mediaUri == null -> ""
            mediaType == "photo" -> {
                onProgress(0.2f)
                val compressed = runCatching {
                    api.compressImageUriToDataUrl(context, mediaUri, 1080, 420_000)
                }.getOrNull()
                if (!compressed.isNullOrBlank()) {
                    if (!hasMusic) onProgress(1f) else onProgress(0.45f)
                    compressed
                } else {
                    uploadMediaWithFirestoreFallback(
                        context, user, tokenProvider, mediaUri, mediaKind = "photo"
                    ) { p -> onProgress(if (hasMusic) p * 0.5f else p) }
                }
            }
            else -> uploadMediaWithFirestoreFallback(
                context, user, tokenProvider, mediaUri, mediaKind = "video", onProgress = onProgress
            )
        }

        val musicFields = if (hasMusic) {
            resolveMusicAttachment(
                context = context,
                user = user,
                tokenProvider = tokenProvider,
                musicUri = musicUri,
                musicTitleRaw = musicTitle,
                musicArtistRaw = musicArtist,
                musicUrlRaw = musicUrl,
                musicSourceRaw = musicSource
            ) { audioProgress ->
                onProgress((0.5f + audioProgress * 0.5f).coerceIn(0.5f, 1f))
            }
        } else {
            emptyMap()
        }

        val postId = "p_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val now = FieldValue.serverTimestamp()
        val (safeName, safeHandle, safeAvatar) = sanitizeProfileFields(me)
        val batch = db.batch()
        val postData = mutableMapOf<String, Any>(
            "id" to postId,
            "authorUid" to me.uid,
            "authorName" to safeName,
            "authorHandle" to safeHandle,
            "authorAvatar" to safeAvatar,
            "visibility" to "public",
            "mediaType" to mediaType,
            "mediaUrl" to finalMediaUrl,
            "caption" to caption,
            "category" to category,
            "likesCount" to 0L,
            "reactionCounts" to emptyMap<String, Long>(),
            "commentsCount" to 0L,
            "createdAt" to now,
            "updatedAt" to now
        )
        postData.putAll(musicFields)
        if (targetPage != null) {
            val safePageName = targetPage.name.trim().let { if (it.length >= 2) it.take(60) else "JN Page" }
            val safePageHandle = Validation.sanitizeHandle(targetPage.handle.ifBlank { "page" })
                .let { if (it.length >= 3) it.take(24) else "jn_page" }
            postData["pageId"] = targetPage.id
            postData["pageName"] = safePageName
            postData["pageHandle"] = safePageHandle
            postData["pageAvatar"] = targetPage.avatarUrl.take(400_000)
        }
        batch.set(db.collection("posts").document(postId), postData)
        batch.update(
            db.collection("publicProfiles").document(me.uid),
            mapOf("postsCount" to FieldValue.increment(1), "updatedAt" to now)
        )
        if (targetPage != null) {
            batch.update(
                db.collection("pages").document(targetPage.id),
                mapOf("postsCount" to FieldValue.increment(1), "updatedAt" to now)
            )
        }
        batch.commit().await()
    }

    private suspend fun uploadMediaWithFirestoreFallback(
        context: Context,
        user: FirebaseUser,
        tokenProvider: suspend (Boolean) -> String,
        uri: Uri,
        isVideo: Boolean = true,
        mediaKind: String = if (isVideo) "video" else "photo",
        onProgress: (Float) -> Unit
    ): String {
        return try {
            api.uploadMediaChunked(
                context = context,
                getIdToken = tokenProvider,
                uri = uri,
                isVideo = mediaKind == "video",
                mediaKind = mediaKind,
                onProgress = onProgress
            )
        } catch (err: Exception) {
            if (err is CancellationException) throw err
            // Fall back to direct permanent Firestore chunk storage for files up to 50 MB
            // whenever the HTTP upload route cannot initialize or is unavailable.
            uploadMediaDirectToFirestore(context, user.uid, uri, mediaKind, onProgress)
        }
    }

    /**
     * Direct Firestore chunked upload (up to 50 MB / 210 chunks, 25 MB for audio) used when the HTTP
     * server upload route is unavailable or fails initialization, matching server.ts mediaFiles schema.
     */
    private suspend fun uploadMediaDirectToFirestore(
        context: Context,
        ownerUid: String,
        uri: Uri,
        mediaKind: String,
        onProgress: (Float) -> Unit
    ): String = withContext(Dispatchers.IO) {
        val cr = context.contentResolver
        val defaultExt = when (mediaKind) {
            "audio" -> "m4a"
            "photo" -> "jpg"
            else -> "mp4"
        }
        val defaultMime = when (mediaKind) {
            "audio" -> "audio/mp4"
            "photo" -> "image/jpeg"
            else -> "video/mp4"
        }
        val rawMime = cr.getType(uri)?.trim().orEmpty()
        val mimeType = (if (rawMime.length in 3..64) rawMime else defaultMime).take(64)

        var displayName = ""
        var fileSize = -1L
        cr.query(uri, null, null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameIdx >= 0) displayName = cursor.getString(nameIdx)?.trim().orEmpty()
                if (sizeIdx >= 0) fileSize = cursor.getLong(sizeIdx)
            }
        }
        if (fileSize <= 0L) {
            cr.openAssetFileDescriptor(uri, "r")?.use { afd ->
                fileSize = afd.length
            }
        }
        if (fileSize <= 0L) {
            throw IllegalStateException("Selected media file appears empty or unreadable.")
        }

        val maxDirectBytes = if (mediaKind == "audio") Validation.MUSIC_MAX_BYTES else 50L * 1024L * 1024L
        if (fileSize > maxDirectBytes) {
            val sizeMb = ((fileSize * 10.0) / (1024.0 * 1024.0)).toInt() / 10.0
            val limitLabel = if (mediaKind == "audio") "25 MB" else "50 MB"
            throw IllegalStateException(
                "This file is $sizeMb MB. Choose a file under $limitLabel."
            )
        }

        val rawExt = displayName.substringAfterLast('.', "").lowercase(Locale.US)
            .replace(Regex("[^a-z0-9]"), "")
        val safeExt = when {
            rawExt in setOf("mp4", "mov", "webm", "m4v", "3gp", "mkv", "jpg", "jpeg", "png", "webp", "mp3", "m4a", "aac", "wav", "ogg", "flac", "opus") ->
                if (rawExt == "jpeg") "jpg" else rawExt
            else -> defaultExt
        }

        val uniqueSuffix = UUID.randomUUID().toString().replace("-", "").take(10)
        val filename = "media_${System.currentTimeMillis().toString(36)}_$uniqueSuffix.$safeExt"
        val fileId = MediaCacheHydrator.filenameToFileId(filename)
        val chunkSize = 512 * 1024 // 512 KB <= 600 KB Firestore rule cap
        val chunkCount = ceil(fileSize.toDouble() / chunkSize.toDouble()).toInt().coerceAtLeast(1)
        if (chunkCount > 210) {
            throw IllegalStateException("File requires too many chunks for direct storage. Pick a smaller file.")
        }

        val mediaDocRef = db.collection("mediaFiles").document(fileId)
        val buffer = ByteArray(chunkSize)
        var chunkIndex = 0
        var uploadedBytes = 0L
        var manifestCreated = false

        val stream = cr.openInputStream(uri)
            ?: throw IllegalStateException("Cannot open selected file for upload.")

        try {
            stream.use { input ->
                var batch = db.batch()
                var batchChunkCount = 0

                // Queue manifest in the first atomic batch
                batch.set(
                    mediaDocRef,
                    mapOf(
                        "id" to fileId,
                        "ownerUid" to ownerUid,
                        "filename" to filename,
                        "mimeType" to mimeType,
                        "size" to fileSize,
                        "chunkCount" to chunkCount,
                        "visibility" to "public",
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                )

                while (true) {
                    currentCoroutineContext().ensureActive()
                    var offset = 0
                    while (offset < buffer.size) {
                        val read = input.read(buffer, offset, buffer.size - offset)
                        if (read == -1) break
                        offset += read
                    }
                    if (offset <= 0) break

                    if (chunkIndex >= 210) {
                        throw IllegalStateException("File requires too many chunks for direct storage.")
                    }

                    val slice = if (offset == buffer.size) buffer else buffer.copyOf(offset)
                    batch.set(
                        mediaDocRef.collection("chunks").document(chunkIndex.toString()),
                        mapOf(
                            "fileId" to fileId,
                            "chunkIndex" to chunkIndex,
                            "ownerUid" to ownerUid,
                            "data" to Blob.fromBytes(slice)
                        )
                    )
                    chunkIndex++
                    uploadedBytes += offset
                    batchChunkCount++

                    // Commit 3 chunks per batch (~1.5 MB) to stay well within Firestore's 10 MB batch limit
                    if (batchChunkCount >= 3) {
                        batch.commit().await()
                        manifestCreated = true
                        batch = db.batch()
                        batchChunkCount = 0
                        onProgress((uploadedBytes.toFloat() / fileSize.toFloat()).coerceIn(0.05f, 0.98f))
                    }
                }

                if (!manifestCreated || batchChunkCount > 0) {
                    batch.commit().await()
                    manifestCreated = true
                }
            }
        } catch (t: Throwable) {
            if (manifestCreated) {
                runCatching { mediaDocRef.delete().await() }
            }
            throw t
        }

        onProgress(1f)
        "/api/media/$filename"
    }

    private suspend fun deleteFirestoreMediaIfOwned(mediaUrl: String, uid: String) {
        val filename = MediaCacheHydrator.extractFilename(mediaUrl) ?: return
        val fileId = MediaCacheHydrator.filenameToFileId(filename)
        runCatching {
            val docRef = db.collection("mediaFiles").document(fileId)
            val snap = docRef.get().await()
            if (!snap.exists() || snap.getString("ownerUid") != uid) return
            val chunkCount = (snap.getLong("chunkCount") ?: 0L).toInt().coerceIn(0, 210)
            val deleteTargets = buildList {
                add(docRef)
                for (idx in 0 until chunkCount) {
                    add(docRef.collection("chunks").document(idx.toString()))
                }
            }
            for (batchTargets in deleteTargets.chunked(40)) {
                val batch = db.batch()
                for (ref in batchTargets) {
                    batch.delete(ref)
                }
                runCatching { batch.commit().await() }
            }
        }
    }

    suspend fun deletePost(post: Post, uid: String) {
        if (post.authorUid != uid) return
        val idToken = if (post.mediaUrl.startsWith("/api/media/") || post.musicUrl.startsWith("/api/media/")) {
            runCatching { currentUser()?.getIdToken(false)?.await()?.token }.getOrNull()
        } else null
        if (post.mediaUrl.startsWith("/api/media/")) {
            if (!idToken.isNullOrBlank()) {
                api.deleteUploadedMedia(idToken, post.mediaUrl, post.id)
            }
            deleteFirestoreMediaIfOwned(post.mediaUrl, uid)
        }
        if (post.musicUrl.startsWith("/api/media/")) {
            if (!idToken.isNullOrBlank()) {
                api.deleteUploadedMedia(idToken, post.musicUrl, post.id)
            }
            deleteFirestoreMediaIfOwned(post.musicUrl, uid)
        }
        val profileSnap = runCatching {
            db.collection("publicProfiles").document(uid).get().await()
        }.getOrNull()
        val currentPostsCount = profileSnap?.getLong("postsCount") ?: 0L

        val pageSnap = if (post.pageId.isNotBlank()) {
            runCatching { db.collection("pages").document(post.pageId).get().await() }.getOrNull()
        } else null
        val pagePostsCount = pageSnap?.getLong("postsCount") ?: 0L
        val shouldDecrementPage = post.pageId.isNotBlank() &&
            pageSnap != null &&
            pageSnap.exists() &&
            pageSnap.getString("ownerUid") == uid &&
            pagePostsCount > 0L

        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        batch.delete(db.collection("posts").document(post.id))
        if (currentPostsCount > 0L) {
            batch.update(
                db.collection("publicProfiles").document(uid),
                mapOf("postsCount" to FieldValue.increment(-1), "updatedAt" to now)
            )
        }
        if (shouldDecrementPage) {
            batch.update(
                db.collection("pages").document(post.pageId),
                mapOf("postsCount" to FieldValue.increment(-1), "updatedAt" to now)
            )
        }
        batch.commit().await()
    }

    suspend fun toggleFollow(meUid: String, target: PublicProfile, isFollowing: Boolean) {
        if (meUid == target.uid) return
        val followId = "${meUid}_${target.uid}"
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        val followRef = db.collection("follows").document(followId)
        val targetRef = db.collection("publicProfiles").document(target.uid)
        val meRef = db.collection("publicProfiles").document(meUid)

        if (isFollowing) {
            batch.delete(followRef)
            batch.update(targetRef, mapOf("followersCount" to FieldValue.increment(-1), "updatedAt" to now))
            batch.update(meRef, mapOf("followingCount" to FieldValue.increment(-1), "updatedAt" to now))
        } else {
            batch.set(followRef, mapOf("id" to followId, "followerUid" to meUid, "followingUid" to target.uid, "createdAt" to now))
            batch.update(targetRef, mapOf("followersCount" to FieldValue.increment(1), "updatedAt" to now))
            batch.update(meRef, mapOf("followingCount" to FieldValue.increment(1), "updatedAt" to now))
        }
        batch.commit().await()
    }

    suspend fun uploadChatMedia(
        context: Context,
        uri: Uri,
        mediaKind: String,
        onProgress: (Float) -> Unit
    ): String {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val tokenProvider: suspend (Boolean) -> String = { forceRefresh ->
            user.getIdToken(forceRefresh).await().token
                ?: throw IllegalStateException("Unable to authenticate upload. Please sign in again.")
        }
        if (mediaKind == "image") {
            onProgress(0.25f)
            val compressed = runCatching {
                api.compressImageUriToDataUrl(context, uri, 1080, 420_000)
            }.getOrNull()
            if (!compressed.isNullOrBlank()) {
                onProgress(1f)
                return compressed
            }
        }
        return uploadMediaWithFirestoreFallback(
            context = context,
            user = user,
            tokenProvider = tokenProvider,
            uri = uri,
            isVideo = mediaKind == "video",
            mediaKind = mediaKind,
            onProgress = onProgress
        )
    }

    suspend fun sendDirectMessage(
        me: PublicProfile,
        target: PublicProfile,
        textRaw: String,
        messageType: String = "text",
        paymentAmount: Double = 0.0,
        mediaUrlRaw: String = "",
        mediaDurationSec: Long = 0L,
        replyToId: String = "",
        replyToSenderUid: String = "",
        replyToText: String = ""
    ) {
        val text = textRaw.trim().take(Validation.MESSAGE_MAX)
        val mediaUrl = mediaUrlRaw.trim().take(600_000)
        if (text.isBlank() && mediaUrl.isBlank()) return
        if (me.uid == target.uid) return

        fun sanitizeParticipant(p: PublicProfile): PublicProfile {
            val cleanName = p.displayName.trim().let { if (it.length >= 2) it.take(60) else "JN Member" }
            val cleanHandle = Validation.sanitizeHandle(p.handle.ifBlank { "member" })
                .let { if (it.length >= 3) it.take(24) else "jn_member" }
            return p.copy(
                displayName = cleanName,
                handle = cleanHandle,
                avatarUrl = p.avatarUrl.take(400_000)
            )
        }

        val participants = listOf(me.uid, target.uid).sorted()
        val convId = participants.joinToString("_")
        val firstIsMe = participants[0] == me.uid
        val convRef = db.collection("conversations").document(convId)
        val existingConv = convRef.get().await()
        val now = FieldValue.serverTimestamp()
        val msgId = "m_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"

        val summaryText = when {
            text.isNotBlank() -> text.take(500)
            messageType == "image" -> "📷 Photo"
            messageType == "video" -> "🎥 Video"
            messageType == "audio" -> "🎤 Voice note"
            messageType == "gif" -> "🎞️ GIF"
            messageType == "sticker" -> "✨ Sticker"
            messageType == "call" -> "📞 Call"
            else -> "Message"
        }

        val prevUnreadA = (existingConv.getLong("unreadCountA") ?: 0L).coerceAtLeast(0L)
        val prevUnreadB = (existingConv.getLong("unreadCountB") ?: 0L).coerceAtLeast(0L)
        val readUnreadMap = if (firstIsMe) {
            mapOf(
                "lastReadAtA" to now,
                "unreadCountA" to 0L,
                "unreadCountB" to (prevUnreadB + 1L).coerceAtMost(9999L)
            )
        } else {
            mapOf(
                "lastReadAtB" to now,
                "unreadCountB" to 0L,
                "unreadCountA" to (prevUnreadA + 1L).coerceAtMost(9999L)
            )
        }

        val batch = db.batch()
        if (!existingConv.exists()) {
            val profileA = sanitizeParticipant(if (participants[0] == me.uid) me else target)
            val profileB = sanitizeParticipant(if (participants[1] == me.uid) me else target)
            batch.set(
                convRef,
                mapOf(
                    "id" to convId,
                    "participantUids" to participants,
                    "participantA" to profileA.uid,
                    "participantB" to profileB.uid,
                    "participantAName" to profileA.displayName,
                    "participantBName" to profileB.displayName,
                    "participantAHandle" to profileA.handle,
                    "participantBHandle" to profileB.handle,
                    "participantAAvatar" to profileA.avatarUrl,
                    "participantBAvatar" to profileB.avatarUrl,
                    "lastMessage" to summaryText,
                    "lastMessageType" to messageType,
                    "lastSenderUid" to me.uid,
                    "createdAt" to now,
                    "updatedAt" to now
                ) + readUnreadMap
            )
        } else {
            batch.update(
                convRef,
                mapOf(
                    "lastMessage" to summaryText,
                    "lastMessageType" to messageType,
                    "lastSenderUid" to me.uid,
                    "updatedAt" to now
                ) + readUnreadMap
            )
        }

        val msgPayload = mutableMapOf<String, Any>(
            "id" to msgId,
            "conversationId" to convId,
            "participantUids" to participants,
            "senderUid" to me.uid,
            "text" to text,
            "messageType" to messageType,
            "paymentAmount" to paymentAmount,
            "createdAt" to now
        )
        if (mediaUrl.isNotBlank()) {
            msgPayload["mediaUrl"] = mediaUrl
        }
        if (mediaDurationSec > 0L) {
            msgPayload["mediaDurationSec"] = mediaDurationSec.coerceAtMost(3600L)
        }
        if (replyToId.isNotBlank()) {
            msgPayload["replyToId"] = replyToId.take(128)
            msgPayload["replyToSenderUid"] = replyToSenderUid.take(128)
            msgPayload["replyToText"] = replyToText.trim().take(200)
        }

        batch.set(convRef.collection("messages").document(msgId), msgPayload)
        batch.commit().await()
        val senderMeta = sanitizeParticipant(me)
        sendBackgroundPush(
            targetUid = target.uid,
            type = if (messageType == "call") "call" else "message",
            title = senderMeta.displayName,
            bodyText = summaryText.take(160),
            url = "/?tab=messages",
            tag = "jn-msg-$convId"
        )
    }

    suspend fun markConversationRead(conv: Conversation, currentUid: String) {
        val isA = conv.participantA == currentUid
        if (!isA && conv.participantB != currentUid) return
        val myUnread = if (isA) conv.unreadCountA else conv.unreadCountB
        val myLastReadMs = (if (isA) conv.lastReadAtA?.toDate()?.time else conv.lastReadAtB?.toDate()?.time) ?: 0L
        val updatedMs = conv.updatedAt?.toDate()?.time ?: 0L
        if (myUnread == 0L && (conv.lastSenderUid == currentUid || myLastReadMs >= updatedMs)) return

        val fields = if (isA) {
            mapOf("lastReadAtA" to FieldValue.serverTimestamp(), "unreadCountA" to 0L)
        } else {
            mapOf("lastReadAtB" to FieldValue.serverTimestamp(), "unreadCountB" to 0L)
        }
        runCatching {
            db.collection("conversations").document(conv.id).update(fields).await()
        }
    }

    suspend fun toggleMessageReaction(
        conversationId: String,
        messageId: String,
        currentUid: String,
        emoji: String,
        currentReactions: Map<String, String>
    ) {
        if (currentUid.isBlank() || emoji.isBlank()) return
        val next = currentReactions.filter { it.key.isNotBlank() && it.value.isNotBlank() }.toMutableMap()
        if (next[currentUid] == emoji) {
            next.remove(currentUid)
        } else {
            next[currentUid] = emoji
        }
        db.collection("conversations").document(conversationId)
            .collection("messages").document(messageId)
            .update("reactions", next)
            .await()
    }

    suspend fun editDirectMessage(
        conversationId: String,
        messageId: String,
        currentUid: String,
        rawText: String,
        isLastMessage: Boolean
    ) {
        val text = rawText.trim().take(Validation.MESSAGE_MAX)
        if (text.isBlank()) return
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        val convRef = db.collection("conversations").document(conversationId)
        batch.update(
            convRef.collection("messages").document(messageId),
            mapOf(
                "text" to text,
                "edited" to true,
                "editedAt" to now
            )
        )
        if (isLastMessage) {
            batch.update(
                convRef,
                mapOf(
                    "lastMessage" to text.take(500),
                    "lastSenderUid" to currentUid,
                    "updatedAt" to now
                )
            )
        }
        batch.commit().await()
    }

    suspend fun unsendDirectMessage(
        conversationId: String,
        msg: DirectMessage,
        currentUid: String,
        isLastMessage: Boolean
    ) {
        if (msg.senderUid != currentUid || msg.messageType == "payment") return
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        val convRef = db.collection("conversations").document(conversationId)
        batch.update(
            convRef.collection("messages").document(msg.id),
            mapOf(
                "text" to "This message was unsent",
                "mediaUrl" to "",
                "deleted" to true,
                "editedAt" to now
            )
        )
        if (isLastMessage) {
            batch.update(
                convRef,
                mapOf(
                    "lastMessage" to "Message unsent",
                    "lastMessageType" to "text",
                    "lastSenderUid" to currentUid,
                    "updatedAt" to now
                )
            )
        }
        batch.commit().await()
        if (msg.mediaUrl.startsWith("/api/media/")) {
            runCatching { deleteFirestoreMediaIfOwned(msg.mediaUrl, currentUid) }
        }
    }

    suspend fun updateProfile(
        currentProfile: PublicProfile,
        displayNameRaw: String,
        handleRaw: String,
        bioRaw: String,
        workRaw: String,
        schoolRaw: String,
        relationshipStatus: String,
        locationRaw: String,
        avatarUrl: String,
        coverUrl: String,
        privacyBio: PrivacyLevel,
        privacyWork: PrivacyLevel,
        privacySchool: PrivacyLevel,
        privacyRelationship: PrivacyLevel,
        privacyLocation: PrivacyLevel
    ) {
        val displayName = displayNameRaw.trim()
        Validation.validateDisplayName(displayName)?.let { throw IllegalArgumentException(it) }
        val newHandle = Validation.sanitizeHandle(handleRaw)
        Validation.validateHandle(newHandle)?.let { throw IllegalArgumentException(it) }

        val oldHandle = currentProfile.handle
        val handleChanged = newHandle != oldHandle
        if (handleChanged) {
            val snap = db.collection("handles").document(newHandle).get().await()
            if (snap.exists() && snap.getString("uid") != currentProfile.uid) {
                throw IllegalStateException("This @username is already taken.")
            }
        }

        val acctNum = currentProfile.accountNumber.ifBlank { Validation.deriveAccountNumber(currentProfile.uid) }
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()

        if (handleChanged) {
            batch.set(
                db.collection("handles").document(newHandle),
                mapOf("handle" to newHandle, "uid" to currentProfile.uid, "createdAt" to now)
            )
            batch.delete(db.collection("handles").document(oldHandle))
            batch.delete(db.collection("paymentDirectory").document("h_$oldHandle"))
        }

        batch.update(
            db.collection("publicProfiles").document(currentProfile.uid),
            mapOf(
                "displayName" to displayName,
                "handle" to newHandle,
                "bio" to bioRaw.trim().take(Validation.BIO_MAX),
                "work" to workRaw.trim().take(Validation.WORK_MAX),
                "school" to schoolRaw.trim().take(Validation.SCHOOL_MAX),
                "relationshipStatus" to relationshipStatus,
                "location" to locationRaw.trim().take(Validation.LOCATION_MAX),
                "avatarUrl" to avatarUrl,
                "coverUrl" to coverUrl,
                "accountNumber" to acctNum,
                "privacyBio" to privacyBio.value,
                "privacyWork" to privacyWork.value,
                "privacySchool" to privacySchool.value,
                "privacyRelationship" to privacyRelationship.value,
                "privacyLocation" to privacyLocation.value,
                "updatedAt" to now
            )
        )

        batch.update(
            db.collection("users").document(currentProfile.uid),
            mapOf(
                "displayName" to displayName,
                "handle" to newHandle,
                "updatedAt" to now
            )
        )

        val dirEntry = mapOf(
            "uid" to currentProfile.uid,
            "handle" to newHandle,
            "displayName" to displayName,
            "avatarUrl" to avatarUrl,
            "accountNumber" to acctNum,
            "updatedAt" to now
        )
        batch.set(db.collection("paymentDirectory").document("h_$newHandle"), dirEntry + ("lookupKey" to "h_$newHandle"))
        batch.set(db.collection("paymentDirectory").document("a_$acctNum"), dirEntry + ("lookupKey" to "a_$acctNum"))

        batch.commit().await()
    }

    suspend fun saveSettings(uid: String, fields: Map<String, Any>) {
        db.collection("userSettings").document(uid)
            .update(fields + ("updatedAt" to FieldValue.serverTimestamp()))
            .await()
    }

    suspend fun updateAccountPhone(me: PublicProfile, settings: UserSettings, rawPhone: String) {
        val cleanPhone = rawPhone.trim().take(Validation.PHONE_MAX)
        val now = FieldValue.serverTimestamp()
        val acctNum = me.accountNumber.ifBlank { Validation.deriveAccountNumber(me.uid) }
        db.collection("users").document(me.uid)
            .update(mapOf("phone" to cleanPhone, "updatedAt" to now))
            .await()

        if (settings.privacyPhoneLookup && cleanPhone.isNotBlank()) {
            Validation.hashPhoneLookupKey(cleanPhone)?.let { key ->
                db.collection("paymentDirectory").document(key).set(
                    mapOf(
                        "lookupKey" to key,
                        "uid" to me.uid,
                        "handle" to me.handle,
                        "displayName" to me.displayName,
                        "avatarUrl" to me.avatarUrl,
                        "accountNumber" to acctNum,
                        "updatedAt" to now
                    )
                ).await()
            }
        }
    }

    suspend fun setOrChangeWalletPin(
        settings: UserSettings,
        newPin: String,
        currentPin: String?,
        loginPassword: String? = null
    ) {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val pwCandidate = loginPassword?.takeIf { it.isNotBlank() } ?: sessionLoginPassword.ifBlank { null }
        Validation.validatePinDistinctFromPassword(newPin, pwCandidate)?.let {
            throw IllegalArgumentException(it)
        }

        val hasPassword = user.providerData.any { it.providerId == EmailAuthProvider.PROVIDER_ID } &&
            !user.email.isNullOrBlank()
        if (hasPassword && !loginPassword.isNullOrBlank()) {
            try {
                val cred = EmailAuthProvider.getCredential(user.email!!, loginPassword)
                user.reauthenticate(cred).await()
                sessionLoginPassword = loginPassword
            } catch (_: Exception) {
                throw IllegalStateException("Current Login Password is incorrect. Enter your Login Password to confirm Wallet PIN ≠ Login Password.")
            }
        }

        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        val (pinHash, pinUpdatedAt) = try {
            api.setWalletPin(idToken, newPin, currentPin, settings.pinHash)
        } catch (_: BackendUnavailableException) {
            val snap = runCatching { db.collection("userSettings").document(user.uid).get().await() }.getOrNull()
            val storedHash = snap?.getString("pinHash").orEmpty().ifBlank { settings.pinHash }
            if (ScryptPin.isValidStoredHash(storedHash)) {
                verifyLocalPinWithLockout(currentPin.orEmpty(), storedHash)
                if (currentPin == newPin) {
                    throw IllegalArgumentException("New PIN must be different from your current Wallet PIN.")
                }
            }
            val generatedHash = withContext(Dispatchers.Default) { ScryptPin.hash(newPin) }
            val isoNow = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }.format(Date())
            generatedHash to isoNow
        }
        val settingsRef = db.collection("userSettings").document(user.uid)
        val now = FieldValue.serverTimestamp()
        if (settingsRef.get().await().exists()) {
            settingsRef.update(
                mapOf(
                    "pinHash" to pinHash,
                    "pinSet" to true,
                    "pinUpdatedAt" to pinUpdatedAt,
                    "updatedAt" to now
                )
            ).await()
        } else {
            settingsRef.set(
                mapOf(
                    "uid" to user.uid,
                    "notifyLikes" to true,
                    "notifyComments" to true,
                    "notifyMessages" to true,
                    "notifyPayments" to true,
                    "twoFactorPrompt" to false,
                    "loginAlerts" to true,
                    "biometricLock" to false,
                    "profileDiscoverable" to true,
                    "allowDmsFrom" to "everyone",
                    "privacyPhoneLookup" to true,
                    "pinHash" to pinHash,
                    "pinSet" to true,
                    "pinUpdatedAt" to pinUpdatedAt,
                    "biometricCredentialId" to "",
                    "biometricPublicKey" to "",
                    "biometricType" to "",
                    "biometricLabel" to "",
                    "biometricEnrolledAt" to "",
                    "createdAt" to now,
                    "updatedAt" to now
                )
            ).await()
        }
        sessionWalletPin = newPin
    }

    private suspend fun verifyLocalPinWithLockout(pin: String, pinHash: String): Boolean {
        val now = System.currentTimeMillis()
        if (localPinLockUntilMs > now) {
            val minsLeft = ceil((localPinLockUntilMs - now) / 60000.0).toInt().coerceAtLeast(1)
            throw IllegalStateException("Too many incorrect Wallet PIN attempts. Try again in $minsLeft minute(s).")
        }
        if (!ScryptPin.isValidStoredHash(pinHash)) {
            throw IllegalStateException("Wallet PIN is not configured yet. Set up your 4-digit PIN in Wallet PIN Settings first.")
        }
        if (!Validation.PIN_REGEX.matches(pin)) {
            throw IllegalArgumentException("Enter your 4-digit Wallet PIN.")
        }
        val valid = withContext(Dispatchers.Default) { ScryptPin.verify(pin, pinHash) }
        if (!valid) {
            val nextFails = (if (localPinLockUntilMs <= now) localPinFailCount else 0) + 1
            if (nextFails >= 5) {
                localPinFailCount = 0
                localPinLockUntilMs = now + 5 * 60 * 1000L
                throw IllegalStateException("Incorrect Wallet PIN 5 times. PIN entry locked for 5 minutes.")
            } else {
                localPinFailCount = nextFails
                throw IllegalStateException("Incorrect Wallet PIN (${5 - nextFails} attempt(s) remaining).")
            }
        }
        localPinFailCount = 0
        localPinLockUntilMs = 0L
        return true
    }

    suspend fun verifyWalletPin(pin: String, pinHash: String): Boolean {
        val cleanPin = pin.filter(Char::isDigit).take(4)
        if (!Validation.PIN_REGEX.matches(cleanPin)) {
            throw IllegalArgumentException("Enter your 4-digit Wallet PIN.")
        }
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        val valid = try {
            api.verifyWalletPin(idToken, cleanPin, pinHash)
        } catch (_: BackendUnavailableException) {
            val resolvedHash = if (ScryptPin.isValidStoredHash(pinHash)) {
                pinHash
            } else {
                db.collection("userSettings").document(user.uid).get().await()
                    .getString("pinHash").orEmpty()
            }
            verifyLocalPinWithLockout(cleanPin, resolvedHash)
        }
        if (!valid) {
            throw IllegalStateException("Incorrect 4-digit Wallet PIN.")
        }
        sessionWalletPin = cleanPin
        return true
    }

    suspend fun recoverWalletPin(
        newPinRaw: String,
        reauthPassword: String? = null
    ) {
        val newPin = newPinRaw.filter(Char::isDigit).take(4)
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val pwCandidate = reauthPassword?.takeIf { it.isNotBlank() } ?: sessionLoginPassword.ifBlank { null }
        Validation.validatePinDistinctFromPassword(newPin, pwCandidate)?.let {
            throw IllegalArgumentException(it)
        }

        val hasPassword = user.providerData.any { it.providerId == EmailAuthProvider.PROVIDER_ID } &&
            !user.email.isNullOrBlank()
        var freshlyReauthed = false
        if (!reauthPassword.isNullOrBlank()) {
            if (!hasPassword) {
                throw IllegalStateException("Password verification is only available for email/password accounts.")
            }
            try {
                val cred = EmailAuthProvider.getCredential(user.email!!, reauthPassword)
                user.reauthenticate(cred).await()
                sessionLoginPassword = reauthPassword
                freshlyReauthed = true
            } catch (_: Exception) {
                throw IllegalStateException("Incorrect login password. Enter your current login password to reset your Wallet PIN.")
            }
        }

        val tokenResult = user.getIdToken(true).await()
        val idToken = tokenResult.token ?: throw IllegalStateException("Session expired. Sign out and sign back in to reset your PIN.")

        val (pinHash, pinUpdatedAt) = try {
            api.recoverWalletPin(idToken, newPin)
        } catch (err: Exception) {
            if (err is BackendUnavailableException) {
                if (!freshlyReauthed) {
                    val claims = tokenResult.claims
                    val authTimeSec = (claims["auth_time"] as? Number)?.toLong() ?: 0L
                    val nowSec = System.currentTimeMillis() / 1000L
                    if (authTimeSec <= 0L || nowSec - authTimeSec > 300L) {
                        throw IllegalStateException("For your security, verify your login password or sign in again before resetting your Wallet PIN.")
                    }
                }
                val generatedHash = withContext(Dispatchers.Default) { ScryptPin.hash(newPin) }
                val isoNow = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }.format(Date())
                generatedHash to isoNow
            } else {
                throw err
            }
        }

        val settingsRef = db.collection("userSettings").document(user.uid)
        val now = FieldValue.serverTimestamp()
        if (settingsRef.get().await().exists()) {
            settingsRef.update(
                mapOf(
                    "pinHash" to pinHash,
                    "pinSet" to true,
                    "pinUpdatedAt" to pinUpdatedAt,
                    "updatedAt" to now
                )
            ).await()
        } else {
            settingsRef.set(
                mapOf(
                    "uid" to user.uid,
                    "notifyLikes" to true,
                    "notifyComments" to true,
                    "notifyMessages" to true,
                    "notifyPayments" to true,
                    "twoFactorPrompt" to false,
                    "loginAlerts" to true,
                    "biometricLock" to false,
                    "profileDiscoverable" to true,
                    "allowDmsFrom" to "everyone",
                    "privacyPhoneLookup" to true,
                    "pinHash" to pinHash,
                    "pinSet" to true,
                    "pinUpdatedAt" to pinUpdatedAt,
                    "biometricCredentialId" to "",
                    "biometricPublicKey" to "",
                    "biometricType" to "",
                    "biometricLabel" to "",
                    "biometricEnrolledAt" to "",
                    "createdAt" to now,
                    "updatedAt" to now
                )
            ).await()
        }
        localPinFailCount = 0
        localPinLockUntilMs = 0L
        sessionWalletPin = newPin
    }

    suspend fun changeOrCreatePassword(
        currentPassword: String,
        newPassword: String,
        currentPinCheck: String? = null,
        pinSet: Boolean = false,
        existingPinHash: String = ""
    ): String {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val email = user.email ?: throw IllegalStateException("No email address associated with this account.")
        val pinCandidate = currentPinCheck?.takeIf { it.isNotBlank() } ?: sessionWalletPin.ifBlank { null }
        Validation.validatePasswordDistinctFromPin(newPassword, pinCandidate)?.let {
            throw IllegalArgumentException(it)
        }
        val hasPassword = user.providerData.any { it.providerId == EmailAuthProvider.PROVIDER_ID }
        if (hasPassword && currentPassword == newPassword) {
            throw IllegalArgumentException("New password must be different from your current login password.")
        }
        if (pinSet && !currentPinCheck.isNullOrBlank()) {
            if (!Validation.PIN_REGEX.matches(currentPinCheck)) {
                throw IllegalArgumentException("Enter your 4-digit Wallet PIN to verify Password ≠ PIN.")
            }
            val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
            val valid = try {
                api.verifyWalletPin(idToken, currentPinCheck, existingPinHash)
            } catch (_: BackendUnavailableException) {
                val resolvedHash = if (ScryptPin.isValidStoredHash(existingPinHash)) {
                    existingPinHash
                } else {
                    db.collection("userSettings").document(user.uid).get().await()
                        .getString("pinHash").orEmpty()
                }
                verifyLocalPinWithLockout(currentPinCheck, resolvedHash)
            }
            if (!valid) {
                throw IllegalStateException("Your 4-digit Wallet PIN did not match.")
            }
            sessionWalletPin = currentPinCheck
        }

        return if (hasPassword) {
            val cred = EmailAuthProvider.getCredential(email, currentPassword)
            user.reauthenticate(cred).await()
            user.updatePassword(newPassword).await()
            sessionLoginPassword = newPassword
            "Account login password updated (separate from your Wallet Transfer PIN)."
        } else {
            val cred = EmailAuthProvider.getCredential(email, newPassword)
            user.linkWithCredential(cred).await()
            sessionLoginPassword = newPassword
            "Email/password sign-in linked to your account (separate from your Wallet Transfer PIN)."
        }
    }

    suspend fun blockUser(meUid: String, target: PublicProfile) {
        if (meUid == target.uid) return
        val blockId = "${meUid}_${target.uid}"
        val (safeName, safeHandle, safeAvatar) = sanitizeProfileFields(target)
        db.collection("blocks").document(blockId).set(
            mapOf(
                "id" to blockId,
                "blockerUid" to meUid,
                "blockedUid" to target.uid,
                "blockedName" to safeName,
                "blockedHandle" to safeHandle,
                "blockedAvatar" to safeAvatar,
                "createdAt" to FieldValue.serverTimestamp()
            )
        ).await()
    }

    suspend fun unblockUser(meUid: String, blockedUid: String) {
        db.collection("blocks").document("${meUid}_$blockedUid").delete().await()
    }

    suspend fun submitSupportTicket(uid: String, category: String, subject: String, message: String) {
        val id = "sup_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
        db.collection("supportTickets").document(id).set(
            mapOf(
                "id" to id,
                "uid" to uid,
                "category" to category,
                "subject" to subject.trim().take(100),
                "message" to message.trim().take(1000),
                "status" to "submitted",
                "createdAt" to FieldValue.serverTimestamp()
            )
        ).await()
    }

    suspend fun lookupPaymentRecipient(
        meUid: String,
        rawIdentifier: String,
        cachedProfiles: List<PublicProfile>
    ): PublicProfile? {
        val clean = rawIdentifier.trim()
        if (clean.isBlank()) return null

        val keysToTry = mutableListOf<String>()
        val handleKey = "h_${Validation.sanitizeHandle(clean.removePrefix("@"))}"
        if (handleKey.length >= 5) keysToTry.add(handleKey)

        val digitsOnly = clean.replace(Regex("\\D"), "")
        if (digitsOnly.length == 10) {
            keysToTry.add("a_$digitsOnly")
        }
        Validation.hashPhoneLookupKey(clean)?.let { keysToTry.add(it) }

        for (key in keysToTry) {
            val snap = runCatching { db.collection("paymentDirectory").document(key).get().await() }.getOrNull()
            if (snap != null && snap.exists()) {
                val targetUid = snap.getString("uid") ?: continue
                if (targetUid == meUid) {
                    throw IllegalStateException("You cannot send money to your own wallet.")
                }
                val prof = runCatching { db.collection("publicProfiles").document(targetUid).get().await() }.getOrNull()
                if (prof != null && prof.exists()) {
                    PublicProfile.fromDoc(prof)?.let { return it }
                }
                return PublicProfile(
                    uid = targetUid,
                    handle = snap.getString("handle") ?: "",
                    displayName = snap.getString("displayName") ?: "",
                    avatarUrl = snap.getString("avatarUrl") ?: "",
                    accountNumber = snap.getString("accountNumber") ?: ""
                )
            }
        }

        val lower = clean.removePrefix("@").lowercase()
        return cachedProfiles.firstOrNull {
            it.uid != meUid && (
                it.handle.lowercase() == lower ||
                    it.uid.lowercase() == lower ||
                    it.accountNumber.ifBlank { Validation.deriveAccountNumber(it.uid) } == digitsOnly
                )
        }
    }

    // Ensures unverified USD or untouched init-bonus demo wallets are safely reset to ₦0.00
    suspend fun resetUnverifiedLegacyWalletIfNeeded(
        uid: String,
        wallet: Wallet,
        transactions: List<WalletTransaction>
    ) {
        val hasVerifiedCredit = transactions.any { tx ->
            tx.status == "completed" &&
                !tx.sandboxMode &&
                ((tx.type == "topup" && tx.paystackReference.trim().length >= 6) ||
                    (tx.type == "transfer" && tx.recipientUid == uid))
        }
        val needsReset = wallet.currency == "USD" ||
            (wallet.balance > 0.0 && (wallet.lastTxId == "init" || !hasVerifiedCredit))
        if (!needsReset) return

        runCatching {
            db.collection("wallets").document(uid).update(
                mapOf(
                    "currency" to "NGN",
                    "balance" to 0.0,
                    "totalSent" to 0.0,
                    "totalReceived" to 0.0,
                    "lastTxId" to "init",
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    private suspend fun logNonCompletedTx(
        uid: String,
        docId: String,
        type: String,
        amount: Double,
        status: String,
        title: String,
        note: String,
        counterpartyName: String,
        counterpartyHandle: String,
        reference: String = "",
        paystackReference: String = "",
        gatewayStatus: String = status,
        provider: String = "JN Wallet",
        targetIdentifier: String = "",
        packageName: String = ""
    ) {
        val safeId = Validation.sanitizeTxId(docId)
        if (safeId.isBlank()) return
        val txRef = db.collection("walletTransactions").document(safeId)
        runCatching {
            if (txRef.get().await().exists()) return
            val safeAmount = amount.coerceIn(1.0, Validation.TX_AMOUNT_MAX)
            txRef.set(
                mapOf(
                    "id" to safeId,
                    "senderUid" to uid,
                    "recipientUid" to "",
                    "participantUids" to listOf(uid),
                    "type" to type,
                    "amount" to safeAmount,
                    "currency" to "NGN",
                    "title" to title.take(Validation.TX_TITLE_MAX),
                    "note" to note.take(Validation.TX_NOTE_MAX),
                    "counterpartyName" to counterpartyName.take(80),
                    "counterpartyHandle" to counterpartyHandle.take(30),
                    "status" to status,
                    "reference" to reference.take(64),
                    "paystackReference" to paystackReference.take(100),
                    "gatewayStatus" to gatewayStatus.take(40),
                    "provider" to provider.take(80),
                    "targetIdentifier" to targetIdentifier.take(80),
                    "packageName" to packageName.take(100),
                    "tokenCode" to "",
                    "sandboxMode" to false,
                    "idempotencyKey" to safeId,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    suspend fun getNigerianBanks(): List<BankOption> =
        runCatching { api.getNigerianBanks() }
            .getOrElse { NigeriaBills.NIGERIAN_BANK_OPTIONS.map { BankOption(it.name, it.code) } }

    suspend fun resolveBankAccount(
        accountNumber: String,
        bankCode: String,
        bankName: String
    ): BankResolveResult {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        return api.resolveBankAccount(idToken, accountNumber, bankCode, bankName)
    }

    suspend fun getBankReceiveAccount(): BankReceiveAccountResult {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        return api.getBankReceiveAccount(idToken)
    }

    suspend fun checkBankReceiveDeposits(): List<BankTransferCheckRef> {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        return api.checkBankReceiveDeposits(idToken)
    }

    suspend fun initializePaystackDeposit(
        uid: String,
        wallet: Wallet,
        amount: Double,
        idempotencyKey: String,
        channels: List<String>? = null
    ): PaystackInitResult {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        if (amount < 100.0 || amount > Validation.TX_AMOUNT_MAX) {
            throw IllegalArgumentException("Paystack deposit amount must be between ₦100.00 and ₦1,000,000.00.")
        }
        if (wallet.balance + amount > Validation.WALLET_BALANCE_MAX) {
            throw IllegalArgumentException("Deposit exceeds maximum wallet limit.")
        }
        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")

        return try {
            val res = api.initializePaystackDeposit(idToken, amount, idempotencyKey, channels)
            logNonCompletedTx(
                uid = uid,
                docId = "pend_${res.reference}",
                type = "topup",
                amount = res.amount,
                status = "pending",
                title = "Paystack Deposit · Pending",
                note = "Awaiting Paystack confirmation. Balance does not change until verified.",
                counterpartyName = "Paystack Checkout",
                counterpartyHandle = "paystack_ng",
                reference = res.reference,
                paystackReference = res.reference,
                gatewayStatus = "pending",
                provider = "Paystack Checkout",
                targetIdentifier = res.reference,
                packageName = "NGN Wallet Deposit"
            )
            res
        } catch (err: Exception) {
            logNonCompletedTx(
                uid = uid,
                docId = "fail_$idempotencyKey",
                type = "topup",
                amount = amount,
                status = "failed",
                title = "Paystack Deposit (Not Started)",
                note = err.message ?: "Unable to initialize Paystack checkout.",
                counterpartyName = "Paystack Checkout",
                counterpartyHandle = "paystack_ng",
                provider = "Paystack",
                gatewayStatus = "failed"
            )
            throw err
        }
    }

    suspend fun verifyPaystackDeposit(
        uid: String,
        wallet: Wallet,
        rawReference: String
    ): PaystackVerifyResult {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val ref = rawReference.trim()
        if (ref.isBlank()) throw IllegalArgumentException("Missing Paystack reference.")

        val verifiedTxId = "ps_${Validation.sanitizeTxId(ref)}"
        val existingSnap = db.collection("walletTransactions").document(verifiedTxId).get().await()
        if (existingSnap.exists()) {
            throw IllegalStateException("Duplicate deposit blocked: this Paystack reference has already been credited.")
        }

        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        val result = api.verifyPaystackDeposit(idToken, ref)
        if (!result.verified || result.gatewayStatus != "success") {
            if (result.gatewayStatus != "pending" && result.gatewayStatus != "duplicate") {
                val status = if (result.gatewayStatus == "cancelled") "cancelled" else "failed"
                logNonCompletedTx(
                    uid = uid,
                    docId = "${status}_${ref}_${System.currentTimeMillis().toString(36)}",
                    type = "topup",
                    amount = if (result.amount > 0) result.amount else 100.0,
                    status = status,
                    title = "Paystack Deposit · ${status.replaceFirstChar { it.uppercase() }}",
                    note = result.message,
                    counterpartyName = "Paystack Checkout",
                    counterpartyHandle = "paystack_ng",
                    reference = ref,
                    paystackReference = ref,
                    gatewayStatus = status,
                    provider = "Paystack Checkout",
                    targetIdentifier = ref
                )
            }
            return result
        }

        val verifiedAmount = result.amount
        if (verifiedAmount <= 0.0 || wallet.balance + verifiedAmount > Validation.WALLET_BALANCE_MAX) {
            throw IllegalStateException("Verified deposit amount is out of range.")
        }

        val now = FieldValue.serverTimestamp()
        val title = "Paystack Deposit".take(Validation.TX_TITLE_MAX)
        val note = "Verified Paystack deposit (${result.reference})".take(Validation.TX_NOTE_MAX)
        val batch = db.batch()
        batch.set(
            db.collection("walletTransactions").document(verifiedTxId),
            mapOf(
                "id" to verifiedTxId,
                "senderUid" to uid,
                "recipientUid" to uid,
                "participantUids" to listOf(uid),
                "type" to "topup",
                "amount" to verifiedAmount,
                "currency" to "NGN",
                "title" to title,
                "note" to note,
                "counterpartyName" to "Paystack Checkout",
                "counterpartyHandle" to "paystack_ng",
                "status" to "completed",
                "reference" to result.reference.take(64),
                "paystackReference" to result.reference.take(100),
                "gatewayStatus" to "success",
                "provider" to "Paystack",
                "targetIdentifier" to result.reference.take(80),
                "packageName" to "Verified NGN Funding",
                "tokenCode" to "",
                "sandboxMode" to false,
                "idempotencyKey" to verifiedTxId,
                "createdAt" to now
            )
        )
        batch.update(
            db.collection("wallets").document(uid),
            mapOf(
                "balance" to FieldValue.increment(verifiedAmount),
                "totalReceived" to FieldValue.increment(verifiedAmount),
                "lastTxId" to verifiedTxId,
                "updatedAt" to now
            )
        )
        batch.commit().await()

        return result.copy(
            receipt = WalletTransaction(
                id = verifiedTxId,
                senderUid = uid,
                recipientUid = uid,
                participantUids = listOf(uid),
                type = "topup",
                amount = verifiedAmount,
                currency = "NGN",
                title = title,
                note = note,
                counterpartyName = "Paystack Checkout",
                counterpartyHandle = "paystack_ng",
                status = "completed",
                reference = result.reference,
                paystackReference = result.reference,
                gatewayStatus = "success",
                provider = "Paystack",
                targetIdentifier = result.reference,
                packageName = "Verified NGN Funding"
            )
        )
    }

    suspend fun executeWalletTransaction(
        me: PublicProfile,
        wallet: Wallet,
        settings: UserSettings,
        idempotencyKey: String,
        type: String,
        amount: Double,
        pin: String,
        biometricToken: String = "",
        note: String = "",
        recipient: PublicProfile? = null,
        notifyInChat: Boolean = true,
        bankName: String = "",
        bankCode: String = "",
        accountNumber: String = "",
        resolvedAccountName: String = "",
        network: String = "",
        phoneNumber: String = "",
        planId: String = "",
        disco: String = "",
        meterNumber: String = "",
        meterType: String = "prepaid",
        cableProvider: String = "",
        smartcardNumber: String = "",
        packageId: String = ""
    ): WalletTransaction {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        Validation.validateAmount(amount, wallet.balance)?.let { throw IllegalArgumentException(it) }
        val usingBiometric = biometricToken.isNotBlank()
        if (!usingBiometric) {
            if (!settings.pinSet) {
                throw IllegalStateException("Set up your 4-digit Wallet PIN or Fingerprint / Face Unlock in Settings first.")
            }
            Validation.validatePinDistinctFromPassword(pin, sessionLoginPassword.ifBlank { null })?.let {
                throw IllegalArgumentException(it)
            }
        }

        val txRef = db.collection("walletTransactions").document(idempotencyKey)
        if (txRef.get().await().exists()) {
            throw IllegalStateException("Duplicate transaction prevented. Start a fresh payment.")
        }

        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        val payload = JSONObject().apply {
            put("idempotencyKey", idempotencyKey)
            put("type", type)
            put("amount", amount)
            put("availableBalance", wallet.balance)
            if (usingBiometric) {
                put("biometricToken", biometricToken)
            } else {
                put("pin", pin)
                put("pinHash", settings.pinHash)
            }
            put("note", note)
            put("accountHolderName", resolvedAccountName.ifBlank { me.displayName })
            if (recipient != null) {
                put("recipientUid", recipient.uid)
                put("recipientName", recipient.displayName)
                put("recipientHandle", recipient.handle)
            }
            if (bankName.isNotBlank()) put("bankName", bankName)
            if (bankCode.isNotBlank()) put("bankCode", bankCode)
            if (accountNumber.isNotBlank()) put("accountNumber", accountNumber)
            if (network.isNotBlank()) put("network", network)
            if (phoneNumber.isNotBlank()) put("phoneNumber", phoneNumber)
            if (planId.isNotBlank()) put("planId", planId)
            if (disco.isNotBlank()) put("disco", disco)
            if (meterNumber.isNotBlank()) put("meterNumber", meterNumber)
            if (meterType.isNotBlank()) put("meterType", meterType)
            if (cableProvider.isNotBlank()) put("cableProvider", cableProvider)
            if (smartcardNumber.isNotBlank()) put("smartcardNumber", smartcardNumber)
            if (packageId.isNotBlank()) put("packageId", packageId)
        }

        val serverRes = try {
            api.processWalletTransaction(idToken, payload)
        } catch (unavailable: BackendUnavailableException) {
            if (!usingBiometric && type == "transfer" && recipient != null) {
                val resolvedHash = if (ScryptPin.isValidStoredHash(settings.pinHash)) {
                    settings.pinHash
                } else {
                    db.collection("userSettings").document(me.uid).get().await()
                        .getString("pinHash").orEmpty()
                }
                verifyLocalPinWithLockout(pin, resolvedHash)
                val cleanNote = note.trim().take(Validation.TX_NOTE_MAX)
                val safeAmt = kotlin.math.round(amount * 100.0) / 100.0
                com.jnconnect.app.data.ServerProcessResult(
                    ok = true,
                    gatewayStatus = "success",
                    reference = "JN_${idempotencyKey.take(18)}",
                    provider = "JN Wallet Ledger",
                    title = "Transfer to ${recipient.displayName}",
                    counterpartyName = recipient.displayName,
                    counterpartyHandle = "@${recipient.handle}",
                    targetIdentifier = recipient.accountNumber.ifBlank { Validation.deriveAccountNumber(recipient.uid) },
                    packageName = "Instant P2P Transfer",
                    tokenCode = "",
                    note = cleanNote,
                    amount = safeAmt,
                    httpStatus = 200
                )
            } else {
                logNonCompletedTx(
                    uid = me.uid,
                    docId = "fail_$idempotencyKey",
                    type = type,
                    amount = amount,
                    status = "failed",
                    title = "$type · unavailable",
                    note = unavailable.message ?: "Live server unavailable.",
                    counterpartyName = bankName.ifBlank { network.ifBlank { disco.ifBlank { cableProvider.ifBlank { "JN Wallet" } } } },
                    counterpartyHandle = type,
                    gatewayStatus = "failed",
                    targetIdentifier = phoneNumber.ifBlank { meterNumber.ifBlank { smartcardNumber.ifBlank { accountNumber } } }
                )
                throw unavailable
            }
        }
        if (!serverRes.ok) {
            if (serverRes.httpStatus != 409) {
                val logStatus = if (serverRes.gatewayStatus == "pending") "pending" else "failed"
                logNonCompletedTx(
                    uid = me.uid,
                    docId = "fail_$idempotencyKey",
                    type = type,
                    amount = amount,
                    status = logStatus,
                    title = "${recipient?.displayName?.let { "Transfer to $it" } ?: type} · $logStatus",
                    note = serverRes.error ?: "Transaction failed.",
                    counterpartyName = recipient?.displayName ?: bankName.ifBlank { network.ifBlank { disco.ifBlank { cableProvider.ifBlank { "JN Wallet" } } } },
                    counterpartyHandle = recipient?.handle ?: type,
                    gatewayStatus = logStatus,
                    targetIdentifier = phoneNumber.ifBlank { meterNumber.ifBlank { smartcardNumber.ifBlank { accountNumber } } }
                )
            }
            throw IllegalStateException(serverRes.error ?: "Transaction could not be processed.")
        }

        val finalAmount = if (serverRes.amount > 0) serverRes.amount else amount
        if (pin.isNotBlank()) {
            sessionWalletPin = pin
        }
        if (finalAmount > wallet.balance) {
            throw IllegalStateException("Insufficient wallet balance for this transaction.")
        }

        val now = FieldValue.serverTimestamp()
        val isTransfer = type == "transfer" && recipient != null
        val txGatewayStatus = if (serverRes.gatewayStatus == "pending") "pending" else "success"
        val batch = db.batch()
        batch.set(
            txRef,
            mapOf(
                "id" to idempotencyKey,
                "senderUid" to me.uid,
                "recipientUid" to (if (isTransfer) recipient!!.uid else ""),
                "participantUids" to (if (isTransfer) listOf(me.uid, recipient!!.uid) else listOf(me.uid)),
                "type" to type,
                "amount" to finalAmount,
                "currency" to "NGN",
                "title" to serverRes.title.ifBlank { type }.take(Validation.TX_TITLE_MAX),
                "note" to serverRes.note.take(Validation.TX_NOTE_MAX),
                "counterpartyName" to serverRes.counterpartyName.take(80),
                "counterpartyHandle" to serverRes.counterpartyHandle.take(30),
                "status" to "completed",
                "reference" to serverRes.reference.take(64),
                "gatewayStatus" to txGatewayStatus,
                "provider" to serverRes.provider.take(80),
                "targetIdentifier" to serverRes.targetIdentifier.take(80),
                "packageName" to serverRes.packageName.take(100),
                "tokenCode" to serverRes.tokenCode.take(64),
                "sandboxMode" to false,
                "idempotencyKey" to idempotencyKey,
                "createdAt" to now
            )
        )
        batch.update(
            db.collection("wallets").document(me.uid),
            mapOf(
                "balance" to FieldValue.increment(-finalAmount),
                "totalSent" to FieldValue.increment(finalAmount),
                "lastTxId" to idempotencyKey,
                "updatedAt" to now
            )
        )
        if (isTransfer && recipient != null) {
            batch.update(
                db.collection("wallets").document(recipient.uid),
                mapOf(
                    "balance" to FieldValue.increment(finalAmount),
                    "totalReceived" to FieldValue.increment(finalAmount),
                    "lastTxId" to idempotencyKey,
                    "updatedAt" to now
                )
            )
        }
        batch.commit().await()

        if (isTransfer && recipient != null) {
            sendBackgroundPush(
                targetUid = recipient.uid,
                type = "payment",
                title = "Payment Received",
                bodyText = "${me.displayName.ifBlank { "A friend" }} sent you ${Validation.formatCurrency(finalAmount)}",
                url = "/?tab=wallet",
                tag = "jn-pay-${idempotencyKey.take(32)}"
            )
        }

        if (isTransfer && recipient != null && notifyInChat) {
            runCatching {
                sendDirectMessage(
                    me = me,
                    target = recipient,
                    textRaw = "Sent ${Validation.formatCurrency(finalAmount)} via JN Wallet${if (serverRes.note.isNotBlank()) " — ${serverRes.note}" else ""}",
                    messageType = "payment",
                    paymentAmount = finalAmount
                )
            }
        }

        return WalletTransaction(
            id = idempotencyKey,
            senderUid = me.uid,
            recipientUid = if (isTransfer) recipient!!.uid else "",
            type = type,
            amount = finalAmount,
            currency = "NGN",
            title = serverRes.title,
            note = serverRes.note,
            counterpartyName = serverRes.counterpartyName,
            counterpartyHandle = serverRes.counterpartyHandle,
            status = "completed",
            reference = serverRes.reference,
            gatewayStatus = txGatewayStatus,
            provider = serverRes.provider,
            targetIdentifier = serverRes.targetIdentifier,
            packageName = serverRes.packageName,
            tokenCode = serverRes.tokenCode
        )
    }

    suspend fun getProviderStatus(): ProviderStatus =
        runCatching { api.getProviderStatus() }.getOrElse { ProviderStatus() }

    fun observeLiveStreams(): Flow<List<LiveStream>> = callbackFlow {
        val reg = db.collection("liveStreams")
            .whereIn("status", listOf("live", "ended"))
            .limit(40)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val items = snap.documents.mapNotNull { LiveStream.fromDoc(it) }
                        .sortedWith(
                            compareBy<LiveStream> { if (it.status == "live") 0 else 1 }
                                .thenByDescending { it.startedAt?.toDate()?.time ?: 0L }
                        )
                    trySend(items)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeLiveComments(streamId: String): Flow<List<LiveComment>> = callbackFlow {
        val reg = db.collection("liveStreams").document(streamId)
            .collection("comments")
            .whereEqualTo("streamId", streamId)
            .limit(100)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val items = snap.documents.mapNotNull { LiveComment.fromDoc(it) }
                        .sortedBy { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(items)
                }
            }
        awaitClose { reg.remove() }
    }

    suspend fun startLiveStream(
        me: PublicProfile,
        rawTitle: String,
        topic: String,
        layoutMode: String = "solo",
        broadcastSource: String = "camera",
        gameTitle: String = ""
    ): String {
        val user = currentUser()
        val eligibility = Validation.getLiveEligibility(
            me.followersCount,
            me.createdAt,
            user?.email,
            user?.isEmailVerified == true
        )
        if (!eligibility.isEligible) {
            throw IllegalStateException("Going Live requires at least 2,000 followers or an account at least 7 months (210 days) old.")
        }
        val cleanTitle = rawTitle.trim().take(Validation.LIVE_TITLE_MAX)
        if (cleanTitle.length < Validation.LIVE_TITLE_MIN) {
            throw IllegalArgumentException("Enter a live title (${Validation.LIVE_TITLE_MIN}–${Validation.LIVE_TITLE_MAX} characters).")
        }
        val cleanTopic = if (topic in Validation.LIVE_TOPICS) topic else "General"
        val cleanLayout = if (layoutMode in setOf("solo", "split", "game_pip", "multi_grid")) layoutMode else "solo"
        val cleanSource = if (broadcastSource in setOf("camera", "game_screen", "camera_plus_game")) broadcastSource else "camera"
        val cleanGameTitle = gameTitle.trim().take(Validation.LIVE_GAME_TITLE_MAX)
        val streamId = "live_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val now = FieldValue.serverTimestamp()
        val (safeName, safeHandle, safeAvatar) = sanitizeProfileFields(me)
        db.collection("liveStreams").document(streamId).set(
            mapOf(
                "id" to streamId,
                "hostUid" to me.uid,
                "hostName" to safeName,
                "hostHandle" to safeHandle,
                "hostAvatar" to safeAvatar,
                "hostFollowersCount" to me.followersCount,
                "title" to cleanTitle,
                "topic" to cleanTopic,
                "status" to "live",
                "viewerCount" to 0L,
                "likesCount" to 0L,
                "layoutMode" to cleanLayout,
                "broadcastSource" to cleanSource,
                "gameTitle" to cleanGameTitle,
                "startedAt" to now,
                "updatedAt" to now
            )
        ).await()
        return streamId
    }

    suspend fun updateLiveLayout(
        streamId: String,
        layoutMode: String,
        broadcastSource: String,
        gameTitle: String
    ) {
        val cleanLayout = if (layoutMode in setOf("solo", "split", "game_pip", "multi_grid")) layoutMode else "solo"
        val cleanSource = if (broadcastSource in setOf("camera", "game_screen", "camera_plus_game")) broadcastSource else "camera"
        val cleanGameTitle = gameTitle.trim().take(Validation.LIVE_GAME_TITLE_MAX)
        runCatching {
            db.collection("liveStreams").document(streamId).update(
                mapOf(
                    "layoutMode" to cleanLayout,
                    "broadcastSource" to cleanSource,
                    "gameTitle" to cleanGameTitle,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    suspend fun endLiveStream(streamId: String) {
        db.collection("liveStreams").document(streamId).update(
            mapOf(
                "status" to "ended",
                "viewerCount" to 0L,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
    }

    suspend fun joinLiveViewer(streamId: String, me: PublicProfile) {
        val viewerRef = db.collection("liveStreams").document(streamId)
            .collection("viewers").document(me.uid)
        val streamRef = db.collection("liveStreams").document(streamId)
        runCatching {
            if (viewerRef.get().await().exists()) return
            val now = FieldValue.serverTimestamp()
            val (safeName, safeHandle, safeAvatar) = sanitizeProfileFields(me)
            val batch = db.batch()
            batch.set(
                viewerRef,
                mapOf(
                    "uid" to me.uid,
                    "streamId" to streamId,
                    "displayName" to safeName,
                    "handle" to safeHandle,
                    "avatarUrl" to safeAvatar,
                    "joinedAt" to now
                )
            )
            batch.update(
                streamRef,
                mapOf(
                    "viewerCount" to FieldValue.increment(1),
                    "updatedAt" to now
                )
            )
            batch.commit().await()
        }
    }

    suspend fun leaveLiveViewer(streamId: String, uid: String) {
        val viewerRef = db.collection("liveStreams").document(streamId)
            .collection("viewers").document(uid)
        val streamRef = db.collection("liveStreams").document(streamId)
        runCatching {
            if (!viewerRef.get().await().exists()) return
            val streamSnap = streamRef.get().await()
            val batch = db.batch()
            batch.delete(viewerRef)
            if (streamSnap.exists() && streamSnap.getString("status") == "live" && (streamSnap.getLong("viewerCount") ?: 0L) > 0L) {
                batch.update(
                    streamRef,
                    mapOf(
                        "viewerCount" to FieldValue.increment(-1),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }
            batch.commit().await()
        }
    }

    suspend fun likeLiveStream(streamId: String) {
        runCatching {
            db.collection("liveStreams").document(streamId).update(
                mapOf(
                    "likesCount" to FieldValue.increment(1),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    suspend fun sendLiveComment(
        streamId: String,
        me: PublicProfile,
        rawText: String,
        kind: String = "chat",
        tipAmount: Double = 0.0
    ) {
        val text = rawText.trim().take(Validation.LIVE_COMMENT_MAX)
        if (text.isBlank()) return
        val commentId = "lc_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val (safeName, safeHandle, safeAvatar) = sanitizeProfileFields(me)
        db.collection("liveStreams").document(streamId)
            .collection("comments").document(commentId)
            .set(
                mapOf(
                    "id" to commentId,
                    "streamId" to streamId,
                    "authorUid" to me.uid,
                    "authorName" to safeName,
                    "authorHandle" to safeHandle,
                    "authorAvatar" to safeAvatar,
                    "text" to text,
                    "kind" to (if (kind == "tip") "tip" else "chat"),
                    "tipAmount" to tipAmount.coerceAtLeast(0.0),
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
    }

    // --- Public Pages & Page Following ---

    fun observePages(): Flow<List<Page>> = callbackFlow {
        val reg = db.collection("pages")
            .whereEqualTo("isPublic", true)
            .limit(60)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val items = snap.documents.mapNotNull { Page.fromDoc(it) }
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(items)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeFollowingPageIds(uid: String): Flow<Set<String>> = callbackFlow {
        val reg = db.collection("pageFollows")
            .whereEqualTo("followerUid", uid)
            .limit(200)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val ids = snap.documents.mapNotNull { it.getString("pageId") }.toSet()
                    trySend(ids)
                }
            }
        awaitClose { reg.remove() }
    }

    suspend fun checkPageHandleAvailable(rawHandle: String, currentHandle: String? = null): Boolean {
        val clean = Validation.sanitizeHandle(rawHandle)
        if (Validation.validateHandle(clean) != null) return false
        if (clean == currentHandle) return true
        val snap = db.collection("pageHandles").document(clean).get().await()
        return !snap.exists()
    }

    suspend fun createPage(
        me: PublicProfile,
        nameRaw: String,
        handleRaw: String,
        categoryRaw: String,
        bioRaw: String = "",
        locationRaw: String = "",
        websiteRaw: String = "",
        avatarUrl: String = "",
        coverUrl: String = ""
    ): Page {
        val name = nameRaw.trim().take(Validation.PAGE_NAME_MAX)
        Validation.validatePageName(name)?.let { throw IllegalArgumentException(it) }

        val handle = Validation.sanitizeHandle(handleRaw)
        Validation.validateHandle(handle)?.let { throw IllegalArgumentException(it) }

        Validation.validateWebsite(websiteRaw)?.let { throw IllegalArgumentException(it) }
        val normalizedWebsite = websiteRaw.trim().let {
            if (it.isEmpty()) ""
            else if (it.startsWith("http://", ignoreCase = true) || it.startsWith("https://", ignoreCase = true)) it
            else "https://$it"
        }.take(Validation.PAGE_WEBSITE_MAX)

        val category = if (categoryRaw in Validation.PAGE_CATEGORIES) categoryRaw else "Community"
        val bio = bioRaw.trim().take(Validation.BIO_MAX)
        val location = locationRaw.trim().take(Validation.LOCATION_MAX)
        val safeAvatar = avatarUrl.take(400_000)
        val safeCover = coverUrl.take(480_000)

        val handleRef = db.collection("pageHandles").document(handle)
        val preCheckExists = try {
            handleRef.get().await().exists()
        } catch (err: Exception) {
            if (isQuotaException(err)) {
                throw IllegalStateException("Database daily limit reached. Please try again after quota resets.")
            }
            false
        }
        if (preCheckExists) {
            throw IllegalArgumentException("Page @handle is already taken.")
        }

        val pageId = "pg_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        batch.set(
            handleRef,
            mapOf(
                "handle" to handle,
                "pageId" to pageId,
                "ownerUid" to me.uid,
                "createdAt" to now
            )
        )
        batch.set(
            db.collection("pages").document(pageId),
            mapOf(
                "id" to pageId,
                "ownerUid" to me.uid,
                "name" to name,
                "handle" to handle,
                "category" to category,
                "bio" to bio,
                "avatarUrl" to safeAvatar,
                "coverUrl" to safeCover,
                "location" to location,
                "website" to normalizedWebsite,
                "isPublic" to true,
                "followersCount" to 0L,
                "postsCount" to 0L,
                "createdAt" to now,
                "updatedAt" to now
            )
        )
        batch.commit().await()

        return Page(
            id = pageId,
            ownerUid = me.uid,
            name = name,
            handle = handle,
            category = category,
            bio = bio,
            avatarUrl = safeAvatar,
            coverUrl = safeCover,
            location = location,
            website = normalizedWebsite,
            isPublic = true,
            followersCount = 0L,
            postsCount = 0L
        )
    }

    suspend fun updatePage(
        meUid: String,
        page: Page,
        nameRaw: String,
        handleRaw: String,
        categoryRaw: String,
        bioRaw: String,
        locationRaw: String,
        websiteRaw: String,
        avatarUrl: String,
        coverUrl: String
    ) {
        if (page.ownerUid != meUid) throw IllegalStateException("Only the Page owner can edit this Page.")
        val name = nameRaw.trim().take(Validation.PAGE_NAME_MAX)
        Validation.validatePageName(name)?.let { throw IllegalArgumentException(it) }

        val handle = Validation.sanitizeHandle(handleRaw)
        Validation.validateHandle(handle)?.let { throw IllegalArgumentException(it) }

        Validation.validateWebsite(websiteRaw)?.let { throw IllegalArgumentException(it) }
        val normalizedWebsite = websiteRaw.trim().let {
            if (it.isEmpty()) ""
            else if (it.startsWith("http://", ignoreCase = true) || it.startsWith("https://", ignoreCase = true)) it
            else "https://$it"
        }.take(Validation.PAGE_WEBSITE_MAX)

        val category = if (categoryRaw in Validation.PAGE_CATEGORIES) categoryRaw else page.category
        val bio = bioRaw.trim().take(Validation.BIO_MAX)
        val location = locationRaw.trim().take(Validation.LOCATION_MAX)
        val safeAvatar = avatarUrl.take(400_000)
        val safeCover = coverUrl.take(480_000)

        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        if (handle != page.handle) {
            val newHandleRef = db.collection("pageHandles").document(handle)
            if (newHandleRef.get().await().exists()) {
                throw IllegalArgumentException("Page @handle is already taken.")
            }
            batch.set(
                newHandleRef,
                mapOf(
                    "handle" to handle,
                    "pageId" to page.id,
                    "ownerUid" to meUid,
                    "createdAt" to now
                )
            )
            batch.delete(db.collection("pageHandles").document(page.handle))
        }

        batch.update(
            db.collection("pages").document(page.id),
            mapOf(
                "name" to name,
                "handle" to handle,
                "category" to category,
                "bio" to bio,
                "avatarUrl" to safeAvatar,
                "coverUrl" to safeCover,
                "location" to location,
                "website" to normalizedWebsite,
                "updatedAt" to now
            )
        )
        batch.commit().await()
    }

    suspend fun deletePage(meUid: String, page: Page) {
        if (page.ownerUid != meUid) throw IllegalStateException("Only the Page owner can delete this Page.")
        val batch = db.batch()
        batch.delete(db.collection("pages").document(page.id))
        batch.delete(db.collection("pageHandles").document(page.handle))
        batch.commit().await()
    }

    suspend fun toggleFollowPage(meUid: String, page: Page, isFollowing: Boolean) {
        val followId = "${meUid}_${page.id}"
        val followRef = db.collection("pageFollows").document(followId)
        val pageRef = db.collection("pages").document(page.id)
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        if (isFollowing) {
            batch.delete(followRef)
            batch.update(pageRef, mapOf("followersCount" to FieldValue.increment(-1), "updatedAt" to now))
        } else {
            batch.set(
                followRef,
                mapOf(
                    "id" to followId,
                    "followerUid" to meUid,
                    "pageId" to page.id,
                    "createdAt" to now
                )
            )
            batch.update(pageRef, mapOf("followersCount" to FieldValue.increment(1), "updatedAt" to now))
        }
        batch.commit().await()
    }

    // --- 24-Hour Facebook-style Stories ---

    fun observeStories(): Flow<List<Story>> = callbackFlow {
        val reg = db.collection("stories")
            .whereEqualTo("visibility", "public")
            .limit(80)
            .addSnapshotListener { snap, err ->
                if (err == null && snap != null) {
                    val nowMs = System.currentTimeMillis()
                    val items = snap.documents.mapNotNull { Story.fromDoc(it) }
                        .filter { (it.expiresAt?.toDate()?.time ?: 0L) > nowMs }
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(items)
                }
            }
        awaitClose { reg.remove() }
    }

    suspend fun hasViewedStory(storyId: String, uid: String): Boolean {
        val snap = db.collection("stories").document(storyId)
            .collection("views").document(uid).get().await()
        return snap.exists()
    }

    suspend fun createStory(
        context: Context,
        me: PublicProfile,
        mediaType: String,
        mediaUri: Uri?,
        textRaw: String,
        bgGradientRaw: String,
        onProgress: (Float) -> Unit,
        musicUri: Uri? = null,
        musicTitle: String = "",
        musicArtist: String = "",
        musicUrl: String = "",
        musicSource: String = ""
    ) {
        val text = textRaw.trim().take(Validation.STORY_TEXT_MAX)
        val bgGradient = if (bgGradientRaw in Validation.STORY_GRADIENTS) bgGradientRaw else "emerald"

        if (mediaType == "text" && text.isBlank()) {
            throw IllegalArgumentException("Write some text for your Story card.")
        }
        if ((mediaType == "photo" || mediaType == "video") && mediaUri == null) {
            throw IllegalArgumentException("Choose a photo or video for your Story.")
        }

        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val tokenProvider: suspend (Boolean) -> String = { forceRefresh ->
            user.getIdToken(forceRefresh).await().token
                ?: throw IllegalStateException("Unable to authenticate Story upload. Please sign in again.")
        }

        val hasMusic = musicUri != null || musicUrl.isNotBlank()
        val finalMediaUrl = when {
            mediaType == "text" || mediaUri == null -> ""
            mediaType == "photo" -> {
                onProgress(0.2f)
                val compressed = runCatching {
                    api.compressImageUriToDataUrl(context, mediaUri, 1080, 420_000)
                }.getOrNull()
                if (!compressed.isNullOrBlank()) {
                    if (!hasMusic) onProgress(1f) else onProgress(0.45f)
                    compressed
                } else {
                    uploadMediaWithFirestoreFallback(
                        context, user, tokenProvider, mediaUri, mediaKind = "photo"
                    ) { p -> onProgress(if (hasMusic) p * 0.5f else p) }
                }
            }
            else -> uploadMediaWithFirestoreFallback(
                context, user, tokenProvider, mediaUri, mediaKind = "video"
            ) { p -> onProgress(if (hasMusic) p * 0.5f else p) }
        }

        val musicFields = if (hasMusic) {
            resolveMusicAttachment(
                context = context,
                user = user,
                tokenProvider = tokenProvider,
                musicUri = musicUri,
                musicTitleRaw = musicTitle,
                musicArtistRaw = musicArtist,
                musicUrlRaw = musicUrl,
                musicSourceRaw = musicSource
            ) { audioProgress ->
                onProgress((0.5f + audioProgress * 0.5f).coerceIn(0.5f, 1f))
            }
        } else {
            emptyMap()
        }

        val safeName = me.displayName.trim().let { if (it.length >= 2) it.take(60) else "JN Member" }
        val safeHandle = Validation.sanitizeHandle(me.handle.ifBlank { "member" })
            .let { if (it.length >= 3) it.take(24) else "jn_member" }
        val safeAvatar = me.avatarUrl.take(400_000)

        val storyId = "st_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val now = FieldValue.serverTimestamp()
        val expiresAt = Timestamp(Date(System.currentTimeMillis() + Validation.STORY_DURATION_MS))

        val storyPayload = mutableMapOf<String, Any>(
            "id" to storyId,
            "authorUid" to me.uid,
            "authorName" to safeName,
            "authorHandle" to safeHandle,
            "authorAvatar" to safeAvatar,
            "visibility" to "public",
            "mediaType" to mediaType,
            "mediaUrl" to finalMediaUrl,
            "text" to text,
            "bgGradient" to bgGradient,
            "viewsCount" to 0L,
            "expiresAt" to expiresAt,
            "createdAt" to now
        )
        storyPayload.putAll(musicFields)

        db.collection("stories").document(storyId).set(storyPayload).await()
    }

    suspend fun deleteStory(story: Story, uid: String) {
        if (story.authorUid != uid) return
        val idToken = if (story.mediaUrl.startsWith("/api/media/") || story.musicUrl.startsWith("/api/media/")) {
            runCatching { currentUser()?.getIdToken(false)?.await()?.token }.getOrNull()
        } else null
        if (story.mediaUrl.startsWith("/api/media/")) {
            if (!idToken.isNullOrBlank()) {
                api.deleteUploadedMedia(idToken, story.mediaUrl, story.id, ownerParam = "storyId")
            }
            deleteFirestoreMediaIfOwned(story.mediaUrl, uid)
        }
        if (story.musicUrl.startsWith("/api/media/")) {
            if (!idToken.isNullOrBlank()) {
                api.deleteUploadedMedia(idToken, story.musicUrl, story.id, ownerParam = "storyId")
            }
            deleteFirestoreMediaIfOwned(story.musicUrl, uid)
        }
        db.collection("stories").document(story.id).delete().await()
    }

    suspend fun markStoryViewed(storyId: String, me: PublicProfile, reaction: String? = null) {
        val safeReaction = if (reaction != null && reaction in Validation.STORY_REACTIONS) reaction else ""
        val safeName = me.displayName.trim().let { if (it.length >= 2) it.take(60) else "JN Member" }
        val safeHandle = Validation.sanitizeHandle(me.handle.ifBlank { "member" })
            .let { if (it.length >= 3) it.take(24) else "jn_member" }
        val safeAvatar = me.avatarUrl.take(400_000)
        val storyRef = db.collection("stories").document(storyId)
        val viewRef = storyRef.collection("views").document(me.uid)
        val existingSnap = runCatching { viewRef.get().await() }.getOrNull()

        if (existingSnap == null || !existingSnap.exists()) {
            val batch = db.batch()
            batch.set(
                viewRef,
                mapOf(
                    "uid" to me.uid,
                    "storyId" to storyId,
                    "viewerName" to safeName,
                    "viewerHandle" to safeHandle,
                    "viewerAvatar" to safeAvatar,
                    "reaction" to safeReaction,
                    "viewedAt" to FieldValue.serverTimestamp()
                )
            )
            batch.update(storyRef, mapOf("viewsCount" to FieldValue.increment(1)))
            runCatching { batch.commit().await() }
        } else if (reaction != null) {
            runCatching {
                viewRef.update(mapOf("reaction" to safeReaction)).await()
            }
        }
    }

    suspend fun loadStoryViewers(storyId: String): List<StoryView> {
        return runCatching {
            val snap = db.collection("stories").document(storyId)
                .collection("views")
                .whereEqualTo("storyId", storyId)
                .limit(100)
                .get()
                .await()
            snap.documents.mapNotNull { StoryView.fromDoc(it) }
                .sortedByDescending { it.viewedAt?.toDate()?.time ?: 0L }
        }.getOrElse { emptyList() }
    }

    suspend fun fetchMusicCatalog(): List<MusicCatalogTrack> {
        val remote = runCatching { api.fetchMusicCatalog() }.getOrElse { emptyList() }
        return remote.ifEmpty { BUILTIN_MUSIC_FALLBACK }
    }

    suspend fun fetchChatStickers(): List<com.jnconnect.app.model.ChatMediaItem> =
        runCatching { api.fetchChatMediaCatalog("sticker") }.getOrElse { emptyList() }

    suspend fun fetchChatGifs(): List<com.jnconnect.app.model.ChatMediaItem> =
        runCatching { api.fetchChatMediaCatalog("gif") }.getOrElse { emptyList() }

    suspend fun requestBiometricChallenge(): String {
        val token = freshIdToken(false)
        return api.requestBiometricChallenge(token)
    }

    suspend fun enrollAndroidBiometric(
        credentialId: String,
        publicKeyBase64: String,
        biometricLabel: String,
        pin: String? = null
    ): com.jnconnect.app.model.BiometricEnrollPayload {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val token = freshIdToken(false)
        val registered = api.registerBiometricCredential(
            idToken = token,
            credentialId = credentialId,
            publicKeyBase64 = publicKeyBase64,
            biometricLabel = biometricLabel,
            pin = pin
        )
        val settingsRef = db.collection("userSettings").document(user.uid)
        val now = FieldValue.serverTimestamp()
        val bioUpdates = mapOf(
            "biometricLock" to true,
            "biometricCredentialId" to registered.biometricCredentialId,
            "biometricPublicKey" to registered.biometricPublicKey,
            "biometricType" to registered.biometricType,
            "biometricLabel" to registered.biometricLabel,
            "biometricEnrolledAt" to registered.biometricEnrolledAt,
            "updatedAt" to now
        )
        if (settingsRef.get().await().exists()) {
            settingsRef.update(bioUpdates).await()
        } else {
            settingsRef.set(
                mapOf(
                    "uid" to user.uid,
                    "notifyLikes" to true,
                    "notifyComments" to true,
                    "notifyMessages" to true,
                    "notifyPayments" to true,
                    "twoFactorPrompt" to false,
                    "loginAlerts" to true,
                    "profileDiscoverable" to true,
                    "allowDmsFrom" to "everyone",
                    "privacyPhoneLookup" to true,
                    "pinHash" to "",
                    "pinSet" to false,
                    "pinUpdatedAt" to "",
                    "createdAt" to now
                ) + bioUpdates
            ).await()
        }
        return registered
    }

    suspend fun verifyAndroidBiometricSignature(
        credentialId: String,
        signatureBase64: String
    ): String {
        val token = freshIdToken(false)
        return api.verifyBiometricSignature(token, credentialId, signatureBase64)
    }

    suspend fun removeAndroidBiometric() {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val settingsRef = db.collection("userSettings").document(user.uid)
        if (settingsRef.get().await().exists()) {
            settingsRef.update(
                mapOf(
                    "biometricLock" to false,
                    "biometricCredentialId" to "",
                    "biometricPublicKey" to "",
                    "biometricType" to "",
                    "biometricLabel" to "",
                    "biometricEnrolledAt" to "",
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    suspend fun registerAndroidPush(
        context: Context,
        settings: UserSettings
    ): Boolean {
        val idToken = freshIdToken()
        val deviceId = com.jnconnect.app.util.NotificationHelper.getOrCreateDeviceId(context)
        val pollToken = api.registerAndroidPush(
            idToken = idToken,
            deviceId = deviceId,
            notifyLikes = settings.notifyLikes,
            notifyComments = settings.notifyComments,
            notifyMessages = settings.notifyMessages,
            notifyPayments = settings.notifyPayments
        )
        com.jnconnect.app.util.NotificationHelper.savePollToken(context, pollToken)
        com.jnconnect.app.util.NotificationHelper.scheduleBackgroundWorker(context)
        return true
    }

    suspend fun unregisterAndroidPush(context: Context) {
        runCatching {
            val idToken = freshIdToken()
            api.unregisterAndroidPush(idToken)
        }
        com.jnconnect.app.util.NotificationHelper.clearSession(context)
    }

    suspend fun syncPushPreferences(
        notifyLikes: Boolean,
        notifyComments: Boolean,
        notifyMessages: Boolean,
        notifyPayments: Boolean
    ) {
        runCatching {
            val idToken = freshIdToken()
            api.updatePushPreferences(
                idToken = idToken,
                notifyLikes = notifyLikes,
                notifyComments = notifyComments,
                notifyMessages = notifyMessages,
                notifyPayments = notifyPayments
            )
        }
    }

    suspend fun sendTestPush(): Pair<Int, Boolean> {
        val idToken = freshIdToken()
        return api.sendTestPush(idToken)
    }

    suspend fun sendBackgroundPush(
        targetUid: String,
        type: String,
        title: String,
        bodyText: String,
        url: String,
        tag: String = ""
    ) {
        val current = currentUser() ?: return
        if (targetUid.isBlank() || targetUid == current.uid) return
        runCatching {
            val idToken = freshIdToken()
            api.sendBackgroundPush(idToken, targetUid, type, title, bodyText, url, tag)
        }
    }

    suspend fun testServerHealth(customUrl: String? = null): Pair<Boolean, String> =
        api.testHealth(customUrl)

    suspend fun freshIdToken(forceRefresh: Boolean = false): String {
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        return user.getIdToken(forceRefresh).await().token
            ?: throw IllegalStateException("Session expired. Sign in again.")
    }

    suspend fun downloadProjectZip(context: Context): Pair<Boolean, String> {
        return api.downloadProjectZip(context) { forceRefresh ->
            freshIdToken(forceRefresh)
        }
    }

    suspend fun downloadMediaToGallery(
        context: Context,
        mediaUrl: String,
        filenameBase: String,
        isVideo: Boolean
    ): Pair<Boolean, String> {
        return api.downloadMediaToGallery(context, mediaUrl, filenameBase, isVideo)
    }

    suspend fun reloadCurrentUser(): Boolean {
        val user = currentUser() ?: return false
        user.reload().await()
        return currentUser()?.isEmailVerified == true
    }

    companion object {
        private val BUILTIN_MUSIC_FALLBACK = listOf(
            MusicCatalogTrack("afrobeat_groove", "Lagos Groove", "JN Studio", 12, "/api/music/stream/afrobeat_groove", "Afrobeats"),
            MusicCatalogTrack("lagos_lofi", "Island Sunset Lo-Fi", "JN Beats", 12, "/api/music/stream/lagos_lofi", "Chill Lo-Fi"),
            MusicCatalogTrack("warm_acoustic", "Golden Hour Acoustic", "Abuja Strings", 12, "/api/music/stream/warm_acoustic", "Acoustic"),
            MusicCatalogTrack("midnight_chill", "Midnight Neon", "Naija Synth", 12, "/api/music/stream/midnight_chill", "Ambient"),
            MusicCatalogTrack("gospel_praise", "Morning Grace", "Joy Choir", 12, "/api/music/stream/gospel_praise", "Uplifting"),
            MusicCatalogTrack("celebrate_brass", "Naija Celebration", "Eko Brass", 12, "/api/music/stream/celebrate_brass", "Party")
        )
    }

    // Non-sensitive remembered account hints ONLY (never stores passwords, PINs, or tokens)
    fun loadRememberedAccounts(context: Context): List<RememberedAccount> {
        return runCatching {
            val prefs = context.getSharedPreferences("jn_remembered_accounts_v1", Context.MODE_PRIVATE)
            val raw = prefs.getString("accounts", "[]") ?: "[]"
            val arr = JSONArray(raw)
            val list = mutableListOf<RememberedAccount>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val uid = obj.optString("uid", "").trim()
                if (uid.isBlank()) continue
                list.add(
                    RememberedAccount(
                        uid = uid,
                        displayName = obj.optString("displayName", "JN Member"),
                        handle = obj.optString("handle", ""),
                        avatarUrl = obj.optString("avatarUrl", ""),
                        email = obj.optString("email", ""),
                        phone = obj.optString("phone", ""),
                        providerId = obj.optString("providerId", "password"),
                        lastSignedInAt = obj.optLong("lastSignedInAt", 0L)
                    )
                )
            }
            list.sortedByDescending { it.lastSignedInAt }.take(5)
        }.getOrElse { emptyList() }
    }

    fun saveRememberedAccount(context: Context, profile: PublicProfile, user: FirebaseUser): List<RememberedAccount> {
        val providerId = when {
            user.providerData.any { it.providerId == GoogleAuthProvider.PROVIDER_ID } -> "google.com"
            user.providerData.any { it.providerId == PhoneAuthProvider.PROVIDER_ID } || !user.phoneNumber.isNullOrBlank() -> "phone"
            else -> "password"
        }
        val compactAvatar = if (profile.avatarUrl.length <= 160_000) profile.avatarUrl else ""
        val entry = RememberedAccount(
            uid = profile.uid,
            displayName = profile.displayName.ifBlank { user.displayName ?: "JN Member" }.take(60),
            handle = profile.handle.take(24),
            avatarUrl = compactAvatar,
            email = (user.email ?: "").take(160),
            phone = (user.phoneNumber ?: "").take(32),
            providerId = providerId,
            lastSignedInAt = System.currentTimeMillis()
        )
        val merged = (listOf(entry) + loadRememberedAccounts(context).filter { it.uid != entry.uid })
            .sortedByDescending { it.lastSignedInAt }
            .take(5)
        persistRememberedAccounts(context, merged)
        return merged
    }

    fun forgetRememberedAccount(context: Context, uid: String): List<RememberedAccount> {
        val next = loadRememberedAccounts(context).filter { it.uid != uid }
        persistRememberedAccounts(context, next)
        return next
    }

    private fun persistRememberedAccounts(context: Context, list: List<RememberedAccount>) {
        val arr = JSONArray()
        list.forEach { acc ->
            arr.put(
                JSONObject().apply {
                    put("uid", acc.uid)
                    put("displayName", acc.displayName)
                    put("handle", acc.handle)
                    put("avatarUrl", acc.avatarUrl)
                    put("email", acc.email)
                    put("phone", acc.phone)
                    put("providerId", acc.providerId)
                    put("lastSignedInAt", acc.lastSignedInAt)
                }
            )
        }
        context.getSharedPreferences("jn_remembered_accounts_v1", Context.MODE_PRIVATE)
            .edit()
            .putString("accounts", arr.toString())
            .apply()
    }

    // --- Live Coins, Recharge & Virtual Gifts ---

    suspend fun getLiveGiftCatalog(): LiveGiftCatalog = api.getLiveGiftCatalog()

    suspend fun getLiveCoinBalance(): LiveCoinBalanceResult {
        val token = freshIdToken(false)
        return api.getLiveCoinBalance(token)
    }

    suspend fun initializeCoinRecharge(packId: String): CoinRechargeInitResult {
        val token = freshIdToken(false)
        return api.initializeCoinRecharge(token, packId)
    }

    suspend fun verifyCoinRecharge(reference: String): CoinRechargeVerifyResult {
        val token = freshIdToken(false)
        return api.verifyCoinRecharge(token, reference)
    }

    suspend fun getLiveStreamGiftSummary(streamId: String): LiveStreamGiftSummary {
        return api.getLiveStreamGiftSummary(streamId)
    }

    suspend fun sendLiveGift(
        streamId: String,
        hostUid: String,
        hostName: String,
        giftId: String,
        quantity: Int,
        sender: PublicProfile
    ): SendLiveGiftResult {
        val token = freshIdToken(false)
        return api.sendLiveGift(token, streamId, hostUid, hostName, giftId, quantity, sender)
    }

    suspend fun getLiveGiftLeaderboard(range: String = "week"): LiveGiftLeaderboard {
        return api.getLiveGiftLeaderboard(range)
    }

    suspend fun convertGiftEarningsToCoins(amountNgn: Int): GiftConvertResult {
        val token = freshIdToken(false)
        return api.convertGiftEarningsToCoins(token, amountNgn)
    }

    suspend fun withdrawGiftEarningsToBank(
        amountNgn: Int,
        bankCode: String,
        bankName: String,
        accountNumber: String,
        accountName: String
    ): GiftWithdrawResult {
        val token = freshIdToken(false)
        return api.withdrawGiftEarningsToBank(token, amountNgn, bankCode, bankName, accountNumber, accountName)
    }

    // --- Group Chats (1 to 10,000 members, client-side sorting for zero composite-index blockers) ---

    private fun isQuotaException(err: Throwable?): Boolean {
        val msg = err?.message?.lowercase(Locale.US).orEmpty()
        return msg.contains("resource_exhausted") ||
            msg.contains("quota exceeded") ||
            msg.contains("free daily read units") ||
            msg.contains("free daily write units")
    }

    fun observeGroupChats(uid: String, onError: ((String) -> Unit)? = null): Flow<List<GroupChat>> = callbackFlow {
        val reg = db.collection("groupChats")
            .whereArrayContains("memberUids", uid)
            .limit(100)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    val friendly = if (isQuotaException(err)) {
                        "Database daily limit reached. Please try again after quota resets."
                    } else {
                        err.localizedMessage ?: "Unable to load group chats."
                    }
                    onError?.invoke(friendly)
                } else if (snap != null) {
                    onError?.invoke("")
                    val list = snap.documents.mapNotNull { GroupChat.fromDoc(it) }
                        .sortedByDescending { it.updatedAt?.toDate()?.time ?: 0L }
                    trySend(list)
                }
            }
        awaitClose { reg.remove() }
    }

    fun observeGroupMessages(
        groupId: String,
        uid: String,
        onError: ((String) -> Unit)? = null
    ): Flow<List<GroupMessage>> = callbackFlow {
        val reg = db.collection("groupChats").document(groupId)
            .collection("messages")
            .whereArrayContains("memberUids", uid)
            .limit(100)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    val friendly = if (isQuotaException(err)) {
                        "Database daily limit reached. Please try again after quota resets."
                    } else {
                        err.localizedMessage ?: "Unable to load group messages."
                    }
                    onError?.invoke(friendly)
                } else if (snap != null) {
                    onError?.invoke("")
                    val list = snap.documents.mapNotNull { GroupMessage.fromDoc(it) }
                        .sortedBy { it.createdAt?.toDate()?.time ?: 0L }
                    trySend(list)
                }
            }
        awaitClose { reg.remove() }
    }

    suspend fun createGroupChat(
        me: PublicProfile,
        nameRaw: String,
        descriptionRaw: String,
        memberUids: List<String>
    ): String {
        val cleanName = nameRaw.trim().take(60)
        if (cleanName.length < 2) {
            throw IllegalArgumentException("Enter a group name (at least 2 characters).")
        }
        val groupId = "grp_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val uniqueMembers = (listOf(me.uid) + memberUids.filter { it.isNotBlank() }).distinct().take(10_000)
        val createdMsg = "${me.displayName} created this group".take(400)
        val payload = mapOf(
            "id" to groupId,
            "name" to cleanName,
            "description" to descriptionRaw.trim().take(200),
            "avatarUrl" to "",
            "creatorUid" to me.uid,
            "memberUids" to uniqueMembers,
            "lastMessage" to createdMsg,
            "lastSenderUid" to me.uid,
            "lastSenderName" to me.displayName.take(60).ifBlank { "Member" },
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        try {
            db.collection("groupChats").document(groupId).set(payload).await()
        } catch (err: Exception) {
            if (isQuotaException(err)) {
                throw IllegalStateException("Database daily limit reached. Please try again after quota resets.")
            }
            throw IllegalStateException(err.message ?: "Could not create group.")
        }
        return groupId
    }

    suspend fun sendGroupMessage(
        me: PublicProfile,
        group: GroupChat,
        textRaw: String
    ) {
        val cleanText = textRaw.trim().take(1000)
        if (cleanText.isEmpty()) return
        val msgId = "gmsg_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val safeAvatar = if (me.avatarUrl.startsWith("data:")) "" else me.avatarUrl.take(400_000)
        val payload = mapOf(
            "id" to msgId,
            "groupId" to group.id,
            "memberUids" to group.memberUids,
            "senderUid" to me.uid,
            "senderName" to me.displayName.take(60).ifBlank { "Member" },
            "senderHandle" to me.handle.take(24),
            "senderAvatar" to safeAvatar,
            "messageType" to "text",
            "text" to cleanText,
            "createdAt" to FieldValue.serverTimestamp()
        )
        try {
            db.collection("groupChats").document(group.id)
                .collection("messages").document(msgId)
                .set(payload).await()
        } catch (err: Exception) {
            if (isQuotaException(err)) {
                throw IllegalStateException("Database daily limit reached. Try again after quota resets.")
            }
            throw IllegalStateException(err.message ?: "Could not send group message.")
        }
        runCatching {
            db.collection("groupChats").document(group.id).update(
                mapOf(
                    "lastMessage" to cleanText.take(400),
                    "lastSenderUid" to me.uid,
                    "lastSenderName" to me.displayName.take(60).ifBlank { "Member" },
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    suspend fun addGroupMember(
        me: PublicProfile,
        group: GroupChat,
        memberUid: String
    ) {
        if (memberUid.isBlank() || me.uid !in group.memberUids) return
        val next = (group.memberUids + memberUid).distinct().take(10_000)
        try {
            db.collection("groupChats").document(group.id).update(
                mapOf(
                    "memberUids" to next,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } catch (err: Exception) {
            if (isQuotaException(err)) {
                throw IllegalStateException("Database daily limit reached. Try again after quota resets.")
            }
            throw IllegalStateException(err.message ?: "Could not add member.")
        }
    }

    suspend fun createGroupPoll(
        me: PublicProfile,
        group: GroupChat,
        questionRaw: String,
        optionsRaw: List<String>
    ) {
        val question = questionRaw.trim().take(180)
        val cleanOpts = optionsRaw.map { it.trim().take(100) }.filter { it.isNotEmpty() }.take(6)
        if (question.isEmpty() || cleanOpts.size < 2) {
            throw IllegalArgumentException("Enter a poll question and at least 2 options.")
        }
        val msgId = "gpoll_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val safeAvatar = if (me.avatarUrl.startsWith("data:")) "" else me.avatarUrl.take(400_000)
        val payload = mapOf(
            "id" to msgId,
            "groupId" to group.id,
            "memberUids" to group.memberUids,
            "senderUid" to me.uid,
            "senderName" to me.displayName.take(60).ifBlank { "Member" },
            "senderHandle" to me.handle.take(24),
            "senderAvatar" to safeAvatar,
            "messageType" to "poll",
            "text" to "Poll: ${question.take(160)}",
            "pollQuestion" to question,
            "pollOptions" to cleanOpts,
            "pollVotes" to emptyMap<String, Int>(),
            "createdAt" to FieldValue.serverTimestamp()
        )
        try {
            db.collection("groupChats").document(group.id)
                .collection("messages").document(msgId)
                .set(payload).await()
        } catch (err: Exception) {
            if (isQuotaException(err)) {
                throw IllegalStateException("Database daily limit reached. Try again after quota resets.")
            }
            throw IllegalStateException(err.message ?: "Could not create poll.")
        }
        runCatching {
            db.collection("groupChats").document(group.id).update(
                mapOf(
                    "lastMessage" to "Poll: ${question.take(120)}",
                    "lastSenderUid" to me.uid,
                    "lastSenderName" to me.displayName.take(60).ifBlank { "Member" },
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    suspend fun voteOnGroupPoll(
        uid: String,
        groupId: String,
        message: GroupMessage,
        optionIndex: Int
    ) {
        if (uid.isBlank()) return
        runCatching {
            db.collection("groupChats").document(groupId)
                .collection("messages").document(message.id)
                .update("pollVotes.$uid", optionIndex)
                .await()
        }
    }

    // --- Page Messaging (/api/community/pages/...) ---

    suspend fun getPageThreads(pageId: String): List<PageMessageThread> {
        val token = freshIdToken(false)
        return try {
            api.getPageThreads(token, pageId)
        } catch (err: Exception) {
            val fresh = freshIdToken(true)
            api.getPageThreads(fresh, pageId)
        }
    }

    suspend fun sendPageMessage(
        page: Page,
        me: PublicProfile,
        text: String,
        senderRole: String,
        threadId: String? = null
    ): PageMessageThread {
        val token = freshIdToken(false)
        return api.sendPageMessage(
            idToken = token,
            pageId = page.id,
            text = text,
            senderRole = senderRole,
            threadId = threadId,
            pageName = page.name,
            pageHandle = page.handle,
            pageAvatar = page.avatarUrl,
            pageOwnerUid = page.ownerUid,
            senderName = me.displayName,
            senderHandle = me.handle,
            senderAvatar = me.avatarUrl
        )
    }

    suspend fun markPageThreadRead(pageId: String, threadId: String) {
        runCatching {
            val token = freshIdToken(false)
            api.markPageThreadRead(token, pageId, threadId)
        }
    }

    // --- JN AI Assistant (/api/ai/assistant) ---

    suspend fun streamJnAiAssistant(
        message: String,
        history: List<JnAiMessage>,
        imageDataUrl: String? = null,
        mediaUrl: String? = null,
        mediaType: String? = null,
        secondaryImageDataUrl: String? = null,
        documentText: String? = null,
        documentDataUrl: String? = null,
        fileName: String? = null,
        mimeType: String? = null,
        editMode: Boolean = false,
        userName: String = "",
        style: String = "concise",
        language: String = "english",
        onDelta: (String) -> Unit
    ): com.jnconnect.app.data.ApiClient.JnAiAssistantResult {
        val token = freshIdToken(false)
        return api.streamJnAiAssistant(
            idToken = token,
            message = message,
            history = history,
            imageDataUrl = imageDataUrl,
            mediaUrl = mediaUrl,
            mediaType = mediaType,
            secondaryImageDataUrl = secondaryImageDataUrl,
            documentText = documentText,
            documentDataUrl = documentDataUrl,
            fileName = fileName,
            mimeType = mimeType,
            editMode = editMode,
            userName = userName,
            style = style,
            language = language,
            onDelta = onDelta
        )
    }
}
