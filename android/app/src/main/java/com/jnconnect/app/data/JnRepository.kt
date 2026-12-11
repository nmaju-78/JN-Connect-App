package com.jnconnect.app.data

import android.app.Activity
import android.content.Context
import android.net.Uri
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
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
import com.google.firebase.Timestamp
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.ListenerRegistration
import java.util.Date
import java.util.concurrent.TimeUnit
import com.jnconnect.app.model.BankOption
import com.jnconnect.app.model.BankReceiveAccountResult
import com.jnconnect.app.model.BankResolveResult
import com.jnconnect.app.model.BankTransferCheckRef
import com.jnconnect.app.model.BlockedUser
import com.jnconnect.app.model.Conversation
import com.jnconnect.app.model.DirectMessage
import com.jnconnect.app.model.LiveComment
import com.jnconnect.app.model.LiveStream
import com.jnconnect.app.model.Page
import com.jnconnect.app.model.PaystackInitResult
import com.jnconnect.app.model.PaystackVerifyResult
import com.jnconnect.app.model.Post
import com.jnconnect.app.model.PostComment
import com.jnconnect.app.model.PrivacyLevel
import com.jnconnect.app.model.ProviderStatus
import com.jnconnect.app.model.PublicProfile
import com.jnconnect.app.model.Story
import com.jnconnect.app.model.StoryView
import com.jnconnect.app.model.UserAccount
import com.jnconnect.app.model.UserSettings
import com.jnconnect.app.model.Wallet
import com.jnconnect.app.model.WalletTransaction
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.util.UUID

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

    fun currentUser(): FirebaseUser? = auth.currentUser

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

    suspend fun hasLikedPost(postId: String, uid: String): Boolean {
        val snap = db.collection("posts").document(postId).collection("likes").document(uid).get().await()
        return snap.exists()
    }

    suspend fun toggleLike(post: Post, uid: String, currentlyLiked: Boolean) {
        val postRef = db.collection("posts").document(post.id)
        val likeRef = postRef.collection("likes").document(uid)
        val batch = db.batch()
        if (currentlyLiked) {
            batch.delete(likeRef)
            batch.update(postRef, mapOf("likesCount" to FieldValue.increment(-1), "updatedAt" to FieldValue.serverTimestamp()))
        } else {
            batch.set(likeRef, mapOf("uid" to uid, "postId" to post.id, "createdAt" to FieldValue.serverTimestamp()))
            batch.update(postRef, mapOf("likesCount" to FieldValue.increment(1), "updatedAt" to FieldValue.serverTimestamp()))
        }
        batch.commit().await()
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
    }

    suspend fun publishPost(
        context: Context,
        me: PublicProfile,
        captionRaw: String,
        mediaType: String,
        mediaUri: Uri?,
        category: String,
        onProgress: (Float) -> Unit,
        targetPage: Page? = null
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

        val finalMediaUrl = when {
            mediaType == "text" || mediaUri == null -> ""
            mediaType == "photo" -> {
                onProgress(0.25f)
                val compressed = runCatching {
                    api.compressImageUriToDataUrl(context, mediaUri, 1080, 420_000)
                }.getOrNull()
                if (!compressed.isNullOrBlank()) {
                    onProgress(1f)
                    compressed
                } else {
                    api.uploadMediaChunked(context, tokenProvider, mediaUri, isVideo = false, onProgress = onProgress)
                }
            }
            else -> api.uploadMediaChunked(context, tokenProvider, mediaUri, isVideo = true, onProgress = onProgress)
        }

        val postId = "p_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        val postData = mutableMapOf<String, Any>(
            "id" to postId,
            "authorUid" to me.uid,
            "authorName" to me.displayName,
            "authorHandle" to me.handle,
            "authorAvatar" to me.avatarUrl,
            "visibility" to "public",
            "mediaType" to mediaType,
            "mediaUrl" to finalMediaUrl,
            "caption" to caption,
            "category" to category,
            "likesCount" to 0L,
            "commentsCount" to 0L,
            "createdAt" to now,
            "updatedAt" to now
        )
        if (targetPage != null) {
            postData["pageId"] = targetPage.id
            postData["pageName"] = targetPage.name
            postData["pageHandle"] = targetPage.handle
            postData["pageAvatar"] = targetPage.avatarUrl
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

    suspend fun deletePost(post: Post, uid: String) {
        if (post.authorUid != uid) return
        if (post.mediaUrl.startsWith("/api/media/")) {
            val idToken = runCatching { currentUser()?.getIdToken(false)?.await()?.token }.getOrNull()
            if (!idToken.isNullOrBlank()) {
                api.deleteUploadedMedia(idToken, post.mediaUrl, post.id)
            }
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

    suspend fun sendDirectMessage(
        me: PublicProfile,
        target: PublicProfile,
        textRaw: String,
        messageType: String = "text",
        paymentAmount: Double = 0.0
    ) {
        val text = textRaw.trim().take(Validation.MESSAGE_MAX)
        if (text.isBlank()) return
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
        val convRef = db.collection("conversations").document(convId)
        val existingConv = convRef.get().await()
        val now = FieldValue.serverTimestamp()
        val msgId = "m_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"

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
                    "lastMessage" to text.take(500),
                    "lastSenderUid" to me.uid,
                    "createdAt" to now,
                    "updatedAt" to now
                )
            )
        } else {
            batch.update(
                convRef,
                mapOf(
                    "lastMessage" to text.take(500),
                    "lastSenderUid" to me.uid,
                    "updatedAt" to now
                )
            )
        }

        batch.set(
            convRef.collection("messages").document(msgId),
            mapOf(
                "id" to msgId,
                "conversationId" to convId,
                "participantUids" to participants,
                "senderUid" to me.uid,
                "text" to text,
                "messageType" to messageType,
                "paymentAmount" to paymentAmount,
                "createdAt" to now
            )
        )
        batch.commit().await()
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
        val (pinHash, pinUpdatedAt) = api.setWalletPin(idToken, newPin, currentPin, settings.pinHash)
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
                    "createdAt" to now,
                    "updatedAt" to now
                )
            ).await()
        }
        sessionWalletPin = newPin
    }

    suspend fun verifyWalletPin(pin: String, pinHash: String): Boolean {
        val cleanPin = pin.filter(Char::isDigit).take(4)
        if (!Validation.PIN_REGEX.matches(cleanPin)) {
            throw IllegalArgumentException("Enter your 4-digit Wallet PIN.")
        }
        val user = currentUser() ?: throw IllegalStateException("Please sign in again.")
        val idToken = user.getIdToken(false).await().token ?: throw IllegalStateException("Session expired.")
        val valid = api.verifyWalletPin(idToken, cleanPin, pinHash)
        if (!valid) {
            throw IllegalStateException("Incorrect 4-digit Wallet PIN.")
        }
        sessionWalletPin = cleanPin
        return true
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
            val valid = api.verifyWalletPin(idToken, currentPinCheck, existingPinHash)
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
        db.collection("blocks").document(blockId).set(
            mapOf(
                "id" to blockId,
                "blockerUid" to meUid,
                "blockedUid" to target.uid,
                "blockedName" to target.displayName,
                "blockedHandle" to target.handle,
                "blockedAvatar" to target.avatarUrl,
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
        if (!settings.pinSet) {
            throw IllegalStateException("Set up your 4-digit Wallet PIN in Settings first.")
        }
        Validation.validatePinDistinctFromPassword(pin, sessionLoginPassword.ifBlank { null })?.let {
            throw IllegalArgumentException(it)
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
            put("pin", pin)
            put("pinHash", settings.pinHash)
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

        val serverRes = api.processWalletTransaction(idToken, payload)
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
        sessionWalletPin = pin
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

    suspend fun startLiveStream(me: PublicProfile, rawTitle: String, topic: String): String {
        val eligibility = Validation.getLiveEligibility(me.followersCount, me.createdAt)
        if (!eligibility.isEligible) {
            throw IllegalStateException("Going Live requires at least 2,000 followers or an account at least 7 months (210 days) old.")
        }
        val cleanTitle = rawTitle.trim().take(Validation.LIVE_TITLE_MAX)
        if (cleanTitle.length < Validation.LIVE_TITLE_MIN) {
            throw IllegalArgumentException("Enter a live title (${Validation.LIVE_TITLE_MIN}–${Validation.LIVE_TITLE_MAX} characters).")
        }
        val cleanTopic = if (topic in Validation.LIVE_TOPICS) topic else "General"
        val streamId = "live_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val now = FieldValue.serverTimestamp()
        db.collection("liveStreams").document(streamId).set(
            mapOf(
                "id" to streamId,
                "hostUid" to me.uid,
                "hostName" to me.displayName,
                "hostHandle" to me.handle,
                "hostAvatar" to me.avatarUrl,
                "hostFollowersCount" to me.followersCount,
                "title" to cleanTitle,
                "topic" to cleanTopic,
                "status" to "live",
                "viewerCount" to 0L,
                "likesCount" to 0L,
                "startedAt" to now,
                "updatedAt" to now
            )
        ).await()
        return streamId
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
            val batch = db.batch()
            batch.set(
                viewerRef,
                mapOf(
                    "uid" to me.uid,
                    "streamId" to streamId,
                    "displayName" to me.displayName,
                    "handle" to me.handle,
                    "avatarUrl" to me.avatarUrl,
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
        db.collection("liveStreams").document(streamId)
            .collection("comments").document(commentId)
            .set(
                mapOf(
                    "id" to commentId,
                    "streamId" to streamId,
                    "authorUid" to me.uid,
                    "authorName" to me.displayName,
                    "authorHandle" to me.handle,
                    "authorAvatar" to me.avatarUrl,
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
        if (handleRef.get().await().exists()) {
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
        onProgress: (Float) -> Unit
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

        val finalMediaUrl = when {
            mediaType == "text" || mediaUri == null -> ""
            mediaType == "photo" -> {
                onProgress(0.25f)
                val compressed = runCatching {
                    api.compressImageUriToDataUrl(context, mediaUri, 1080, 420_000)
                }.getOrNull()
                if (!compressed.isNullOrBlank()) {
                    onProgress(1f)
                    compressed
                } else {
                    api.uploadMediaChunked(context, tokenProvider, mediaUri, isVideo = false, onProgress = onProgress)
                }
            }
            else -> api.uploadMediaChunked(context, tokenProvider, mediaUri, isVideo = true, onProgress = onProgress)
        }

        val storyId = "st_${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val now = FieldValue.serverTimestamp()
        val expiresAt = Timestamp(Date(System.currentTimeMillis() + Validation.STORY_DURATION_MS))

        db.collection("stories").document(storyId).set(
            mapOf(
                "id" to storyId,
                "authorUid" to me.uid,
                "authorName" to me.displayName,
                "authorHandle" to me.handle,
                "authorAvatar" to me.avatarUrl,
                "visibility" to "public",
                "mediaType" to mediaType,
                "mediaUrl" to finalMediaUrl,
                "text" to text,
                "bgGradient" to bgGradient,
                "viewsCount" to 0L,
                "expiresAt" to expiresAt,
                "createdAt" to now
            )
        ).await()
    }

    suspend fun deleteStory(story: Story, uid: String) {
        if (story.authorUid != uid) return
        if (story.mediaUrl.startsWith("/api/media/")) {
            val idToken = runCatching { currentUser()?.getIdToken(false)?.await()?.token }.getOrNull()
            if (!idToken.isNullOrBlank()) {
                api.deleteUploadedMedia(idToken, story.mediaUrl, story.id, ownerParam = "storyId")
            }
        }
        db.collection("stories").document(story.id).delete().await()
    }

    suspend fun markStoryViewed(storyId: String, me: PublicProfile, reaction: String? = null) {
        val safeReaction = if (reaction != null && reaction in Validation.STORY_REACTIONS) reaction else ""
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
                    "viewerName" to me.displayName,
                    "viewerHandle" to me.handle,
                    "viewerAvatar" to me.avatarUrl,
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
}

