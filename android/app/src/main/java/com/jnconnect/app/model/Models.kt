package com.jnconnect.app.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot

enum class AppTab(val label: String) {
    FEED("Feed"),
    FRIENDS("Add Friends"),
    PAGES("Pages"),
    LIVE("Live"),
    REELS("Reels"),
    WALLET("Wallet"),
    MESSAGES("Chat"),
    PROFILE("Profile"),
    SETTINGS("Settings")
}

enum class PrivacyLevel(val value: String, val label: String) {
    PUBLIC("public", "Public"),
    FOLLOWERS("followers", "Followers"),
    ONLY_ME("only_me", "Only Me");

    companion object {
        fun fromString(raw: String?): PrivacyLevel =
            entries.firstOrNull { it.value == raw } ?: PUBLIC
    }
}

data class UserAccount(
    val uid: String = "",
    val email: String = "",
    val phone: String = "",
    val handle: String = "",
    val displayName: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): UserAccount? {
            if (!doc.exists()) return null
            return UserAccount(
                uid = doc.getString("uid") ?: doc.id,
                email = doc.getString("email") ?: "",
                phone = doc.getString("phone") ?: "",
                handle = doc.getString("handle") ?: "",
                displayName = doc.getString("displayName") ?: "",
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class PublicProfile(
    val uid: String = "",
    val handle: String = "",
    val displayName: String = "",
    val bio: String = "",
    val work: String = "",
    val school: String = "",
    val relationshipStatus: String = "",
    val avatarUrl: String = "",
    val coverUrl: String = "",
    val location: String = "",
    val accountNumber: String = "",
    val privacyBio: PrivacyLevel = PrivacyLevel.PUBLIC,
    val privacyWork: PrivacyLevel = PrivacyLevel.PUBLIC,
    val privacySchool: PrivacyLevel = PrivacyLevel.PUBLIC,
    val privacyRelationship: PrivacyLevel = PrivacyLevel.FOLLOWERS,
    val privacyLocation: PrivacyLevel = PrivacyLevel.PUBLIC,
    val isPublic: Boolean = true,
    val followersCount: Long = 0,
    val followingCount: Long = 0,
    val postsCount: Long = 0,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): PublicProfile? {
            if (!doc.exists()) return null
            return PublicProfile(
                uid = doc.getString("uid") ?: doc.id,
                handle = doc.getString("handle") ?: "",
                displayName = doc.getString("displayName") ?: "",
                bio = doc.getString("bio") ?: "",
                work = doc.getString("work") ?: "",
                school = doc.getString("school") ?: "",
                relationshipStatus = doc.getString("relationshipStatus") ?: "",
                avatarUrl = doc.getString("avatarUrl") ?: "",
                coverUrl = doc.getString("coverUrl") ?: "",
                location = doc.getString("location") ?: "",
                accountNumber = doc.getString("accountNumber") ?: "",
                privacyBio = PrivacyLevel.fromString(doc.getString("privacyBio") ?: "public"),
                privacyWork = PrivacyLevel.fromString(doc.getString("privacyWork") ?: "public"),
                privacySchool = PrivacyLevel.fromString(doc.getString("privacySchool") ?: "public"),
                privacyRelationship = PrivacyLevel.fromString(doc.getString("privacyRelationship") ?: "followers"),
                privacyLocation = PrivacyLevel.fromString(doc.getString("privacyLocation") ?: "public"),
                isPublic = doc.getBoolean("isPublic") ?: true,
                followersCount = doc.getLong("followersCount") ?: 0L,
                followingCount = doc.getLong("followingCount") ?: 0L,
                postsCount = doc.getLong("postsCount") ?: 0L,
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class UserSettings(
    val uid: String = "",
    val notifyLikes: Boolean = true,
    val notifyComments: Boolean = true,
    val notifyMessages: Boolean = true,
    val notifyPayments: Boolean = true,
    val twoFactorPrompt: Boolean = false,
    val loginAlerts: Boolean = true,
    val biometricLock: Boolean = false,
    val profileDiscoverable: Boolean = true,
    val allowDmsFrom: String = "everyone",
    val privacyPhoneLookup: Boolean = true,
    val pinHash: String = "",
    val pinSet: Boolean = false,
    val pinUpdatedAt: String = "",
    val biometricCredentialId: String = "",
    val biometricPublicKey: String = "",
    val biometricType: String = "",
    val biometricLabel: String = "",
    val biometricEnrolledAt: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): UserSettings? {
            if (!doc.exists()) return null
            return UserSettings(
                uid = doc.getString("uid") ?: doc.id,
                notifyLikes = doc.getBoolean("notifyLikes") ?: true,
                notifyComments = doc.getBoolean("notifyComments") ?: true,
                notifyMessages = doc.getBoolean("notifyMessages") ?: true,
                notifyPayments = doc.getBoolean("notifyPayments") ?: true,
                twoFactorPrompt = doc.getBoolean("twoFactorPrompt") ?: false,
                loginAlerts = doc.getBoolean("loginAlerts") ?: true,
                biometricLock = doc.getBoolean("biometricLock") ?: false,
                profileDiscoverable = doc.getBoolean("profileDiscoverable") ?: true,
                allowDmsFrom = doc.getString("allowDmsFrom") ?: "everyone",
                privacyPhoneLookup = doc.getBoolean("privacyPhoneLookup") ?: true,
                pinHash = doc.getString("pinHash") ?: "",
                pinSet = doc.getBoolean("pinSet") ?: false,
                pinUpdatedAt = doc.getString("pinUpdatedAt") ?: "",
                biometricCredentialId = doc.getString("biometricCredentialId") ?: "",
                biometricPublicKey = doc.getString("biometricPublicKey") ?: "",
                biometricType = doc.getString("biometricType") ?: "",
                biometricLabel = doc.getString("biometricLabel") ?: "",
                biometricEnrolledAt = doc.getString("biometricEnrolledAt") ?: "",
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class Post(
    val id: String = "",
    val authorUid: String = "",
    val authorName: String = "",
    val authorHandle: String = "",
    val authorAvatar: String = "",
    val visibility: String = "public",
    val mediaType: String = "text",
    val mediaUrl: String = "",
    val caption: String = "",
    val category: String = "Moment",
    val pageId: String = "",
    val pageName: String = "",
    val pageHandle: String = "",
    val pageAvatar: String = "",
    val likesCount: Long = 0,
    val reactionCounts: Map<String, Long> = emptyMap(),
    val commentsCount: Long = 0,
    val musicTitle: String = "",
    val musicArtist: String = "",
    val musicUrl: String = "",
    val musicSource: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): Post? {
            if (!doc.exists()) return null
            val rawCounts = (doc.get("reactionCounts") as? Map<*, *>)
                ?.entries
                ?.mapNotNull { (k, v) ->
                    val key = k as? String ?: return@mapNotNull null
                    val count = (v as? Number)?.toLong()?.coerceAtLeast(0L) ?: return@mapNotNull null
                    if (key.isNotBlank() && count > 0L) key to count else null
                }
                ?.toMap()
                ?: emptyMap()
            return Post(
                id = doc.getString("id") ?: doc.id,
                authorUid = doc.getString("authorUid") ?: "",
                authorName = doc.getString("authorName") ?: "",
                authorHandle = doc.getString("authorHandle") ?: "",
                authorAvatar = doc.getString("authorAvatar") ?: "",
                visibility = doc.getString("visibility") ?: "public",
                mediaType = doc.getString("mediaType") ?: "text",
                mediaUrl = doc.getString("mediaUrl") ?: "",
                caption = doc.getString("caption") ?: "",
                category = doc.getString("category") ?: "Moment",
                pageId = doc.getString("pageId") ?: "",
                pageName = doc.getString("pageName") ?: "",
                pageHandle = doc.getString("pageHandle") ?: "",
                pageAvatar = doc.getString("pageAvatar") ?: "",
                likesCount = doc.getLong("likesCount") ?: 0L,
                reactionCounts = rawCounts,
                commentsCount = doc.getLong("commentsCount") ?: 0L,
                musicTitle = doc.getString("musicTitle") ?: "",
                musicArtist = doc.getString("musicArtist") ?: "",
                musicUrl = doc.getString("musicUrl") ?: "",
                musicSource = doc.getString("musicSource") ?: "",
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class PostComment(
    val id: String = "",
    val postId: String = "",
    val authorUid: String = "",
    val authorName: String = "",
    val authorHandle: String = "",
    val authorAvatar: String = "",
    val text: String = "",
    val createdAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): PostComment? {
            if (!doc.exists()) return null
            return PostComment(
                id = doc.getString("id") ?: doc.id,
                postId = doc.getString("postId") ?: "",
                authorUid = doc.getString("authorUid") ?: "",
                authorName = doc.getString("authorName") ?: "",
                authorHandle = doc.getString("authorHandle") ?: "",
                authorAvatar = doc.getString("authorAvatar") ?: "",
                text = doc.getString("text") ?: "",
                createdAt = doc.getTimestamp("createdAt")
            )
        }
    }
}

data class Conversation(
    val id: String = "",
    val participantUids: List<String> = emptyList(),
    val participantA: String = "",
    val participantB: String = "",
    val participantAName: String = "",
    val participantBName: String = "",
    val participantAHandle: String = "",
    val participantBHandle: String = "",
    val participantAAvatar: String = "",
    val participantBAvatar: String = "",
    val lastMessage: String = "",
    val lastMessageType: String = "text",
    val lastSenderUid: String = "",
    val lastReadAtA: Timestamp? = null,
    val lastReadAtB: Timestamp? = null,
    val unreadCountA: Long = 0L,
    val unreadCountB: Long = 0L,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        @Suppress("UNCHECKED_CAST")
        fun fromDoc(doc: DocumentSnapshot): Conversation? {
            if (!doc.exists()) return null
            return Conversation(
                id = doc.getString("id") ?: doc.id,
                participantUids = (doc.get("participantUids") as? List<String>) ?: emptyList(),
                participantA = doc.getString("participantA") ?: "",
                participantB = doc.getString("participantB") ?: "",
                participantAName = doc.getString("participantAName") ?: "",
                participantBName = doc.getString("participantBName") ?: "",
                participantAHandle = doc.getString("participantAHandle") ?: "",
                participantBHandle = doc.getString("participantBHandle") ?: "",
                participantAAvatar = doc.getString("participantAAvatar") ?: "",
                participantBAvatar = doc.getString("participantBAvatar") ?: "",
                lastMessage = doc.getString("lastMessage") ?: "",
                lastMessageType = doc.getString("lastMessageType") ?: "text",
                lastSenderUid = doc.getString("lastSenderUid") ?: "",
                lastReadAtA = doc.getTimestamp("lastReadAtA"),
                lastReadAtB = doc.getTimestamp("lastReadAtB"),
                unreadCountA = doc.getLong("unreadCountA") ?: 0L,
                unreadCountB = doc.getLong("unreadCountB") ?: 0L,
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class DirectMessage(
    val id: String = "",
    val conversationId: String = "",
    val participantUids: List<String> = emptyList(),
    val senderUid: String = "",
    val text: String = "",
    val messageType: String = "text",
    val paymentAmount: Double = 0.0,
    val mediaUrl: String = "",
    val mediaDurationSec: Long = 0L,
    val replyToId: String = "",
    val replyToSenderUid: String = "",
    val replyToText: String = "",
    val reactions: Map<String, String> = emptyMap(),
    val edited: Boolean = false,
    val editedAt: Timestamp? = null,
    val deleted: Boolean = false,
    val createdAt: Timestamp? = null
) {
    companion object {
        @Suppress("UNCHECKED_CAST")
        fun fromDoc(doc: DocumentSnapshot): DirectMessage? {
            if (!doc.exists()) return null
            val rawReactions = (doc.get("reactions") as? Map<*, *>)
                ?.entries
                ?.mapNotNull { (k, v) ->
                    val key = k as? String
                    val value = v as? String
                    if (!key.isNullOrBlank() && !value.isNullOrBlank()) key to value else null
                }
                ?.toMap()
                ?: emptyMap()
            return DirectMessage(
                id = doc.getString("id") ?: doc.id,
                conversationId = doc.getString("conversationId") ?: "",
                participantUids = (doc.get("participantUids") as? List<String>) ?: emptyList(),
                senderUid = doc.getString("senderUid") ?: "",
                text = doc.getString("text") ?: "",
                messageType = doc.getString("messageType") ?: "text",
                paymentAmount = doc.getDouble("paymentAmount") ?: 0.0,
                mediaUrl = doc.getString("mediaUrl") ?: "",
                mediaDurationSec = doc.getLong("mediaDurationSec") ?: 0L,
                replyToId = doc.getString("replyToId") ?: "",
                replyToSenderUid = doc.getString("replyToSenderUid") ?: "",
                replyToText = doc.getString("replyToText") ?: "",
                reactions = rawReactions,
                edited = doc.getBoolean("edited") ?: false,
                editedAt = doc.getTimestamp("editedAt"),
                deleted = doc.getBoolean("deleted") ?: false,
                createdAt = doc.getTimestamp("createdAt")
            )
        }
    }
}

data class BlockedUser(
    val id: String = "",
    val blockerUid: String = "",
    val blockedUid: String = "",
    val blockedName: String = "",
    val blockedHandle: String = "",
    val blockedAvatar: String = "",
    val createdAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): BlockedUser? {
            if (!doc.exists()) return null
            return BlockedUser(
                id = doc.getString("id") ?: doc.id,
                blockerUid = doc.getString("blockerUid") ?: "",
                blockedUid = doc.getString("blockedUid") ?: "",
                blockedName = doc.getString("blockedName") ?: "",
                blockedHandle = doc.getString("blockedHandle") ?: "",
                blockedAvatar = doc.getString("blockedAvatar") ?: "",
                createdAt = doc.getTimestamp("createdAt")
            )
        }
    }
}

data class Wallet(
    val uid: String = "",
    val balance: Double = 0.0,
    val currency: String = "NGN",
    val totalSent: Double = 0.0,
    val totalReceived: Double = 0.0,
    val lastTxId: String = "init",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): Wallet? {
            if (!doc.exists()) return null
            return Wallet(
                uid = doc.getString("uid") ?: doc.id,
                balance = doc.getDouble("balance") ?: 0.0,
                currency = doc.getString("currency") ?: "NGN",
                totalSent = doc.getDouble("totalSent") ?: 0.0,
                totalReceived = doc.getDouble("totalReceived") ?: 0.0,
                lastTxId = doc.getString("lastTxId") ?: "init",
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class WalletTransaction(
    val id: String = "",
    val senderUid: String = "",
    val recipientUid: String = "",
    val participantUids: List<String> = emptyList(),
    val type: String = "transfer",
    val amount: Double = 0.0,
    val currency: String = "NGN",
    val title: String = "",
    val note: String = "",
    val counterpartyName: String = "",
    val counterpartyHandle: String = "",
    val status: String = "completed",
    val reference: String = "",
    val paystackReference: String = "",
    val gatewayStatus: String = "",
    val provider: String = "",
    val targetIdentifier: String = "",
    val packageName: String = "",
    val tokenCode: String = "",
    val sandboxMode: Boolean = false,
    val idempotencyKey: String = "",
    val createdAt: Timestamp? = null
) {
    companion object {
        @Suppress("UNCHECKED_CAST")
        fun fromDoc(doc: DocumentSnapshot): WalletTransaction? {
            if (!doc.exists()) return null
            return WalletTransaction(
                id = doc.getString("id") ?: doc.id,
                senderUid = doc.getString("senderUid") ?: "",
                recipientUid = doc.getString("recipientUid") ?: "",
                participantUids = (doc.get("participantUids") as? List<String>) ?: emptyList(),
                type = doc.getString("type") ?: "transfer",
                amount = doc.getDouble("amount") ?: 0.0,
                currency = doc.getString("currency") ?: "NGN",
                title = doc.getString("title") ?: "",
                note = doc.getString("note") ?: "",
                counterpartyName = doc.getString("counterpartyName") ?: "",
                counterpartyHandle = doc.getString("counterpartyHandle") ?: "",
                status = doc.getString("status") ?: "completed",
                reference = doc.getString("reference") ?: "",
                paystackReference = doc.getString("paystackReference") ?: "",
                gatewayStatus = doc.getString("gatewayStatus") ?: "",
                provider = doc.getString("provider") ?: "",
                targetIdentifier = doc.getString("targetIdentifier") ?: "",
                packageName = doc.getString("packageName") ?: "",
                tokenCode = doc.getString("tokenCode") ?: "",
                sandboxMode = doc.getBoolean("sandboxMode") ?: false,
                idempotencyKey = doc.getString("idempotencyKey") ?: "",
                createdAt = doc.getTimestamp("createdAt")
            )
        }
    }
}

data class ProviderStatus(
    val paystackConfigured: Boolean = false,
    val paystackMode: String = "unconfigured",
    val billsConfigured: Boolean = false,
    val transferProvider: String = "Paystack",
    val billsProvider: String = "VTpass",
    val currency: String = "NGN"
)

data class PaystackInitResult(
    val reference: String,
    val authorizationUrl: String,
    val amount: Double
)

data class PaystackVerifyResult(
    val verified: Boolean,
    val gatewayStatus: String,
    val reference: String,
    val amount: Double,
    val message: String,
    val receipt: WalletTransaction? = null
)

data class BankOption(
    val name: String,
    val code: String
)

data class BankResolveResult(
    val accountName: String,
    val accountNumber: String,
    val bankCode: String,
    val bankName: String
)

data class BankReceiveAccountResult(
    val virtualAccountAvailable: Boolean,
    val mode: String,
    val customerCode: String = "",
    val bankName: String = "",
    val accountNumber: String = "",
    val accountName: String = "",
    val message: String = ""
)

data class BankTransferCheckRef(
    val reference: String,
    val amount: Double,
    val channel: String,
    val paidAt: String
)

data class LiveStream(
    val id: String = "",
    val hostUid: String = "",
    val hostName: String = "",
    val hostHandle: String = "",
    val hostAvatar: String = "",
    val hostFollowersCount: Long = 0,
    val title: String = "",
    val topic: String = "General",
    val status: String = "live",
    val viewerCount: Long = 0,
    val likesCount: Long = 0,
    val layoutMode: String = "solo",
    val broadcastSource: String = "camera",
    val gameTitle: String = "",
    val startedAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): LiveStream? {
            if (!doc.exists()) return null
            return LiveStream(
                id = doc.getString("id") ?: doc.id,
                hostUid = doc.getString("hostUid") ?: "",
                hostName = doc.getString("hostName") ?: "",
                hostHandle = doc.getString("hostHandle") ?: "",
                hostAvatar = doc.getString("hostAvatar") ?: "",
                hostFollowersCount = doc.getLong("hostFollowersCount") ?: 0L,
                title = doc.getString("title") ?: "",
                topic = doc.getString("topic") ?: "General",
                status = doc.getString("status") ?: "live",
                viewerCount = doc.getLong("viewerCount") ?: 0L,
                likesCount = doc.getLong("likesCount") ?: 0L,
                layoutMode = doc.getString("layoutMode") ?: "solo",
                broadcastSource = doc.getString("broadcastSource") ?: "camera",
                gameTitle = doc.getString("gameTitle") ?: "",
                startedAt = doc.getTimestamp("startedAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class LiveComment(
    val id: String = "",
    val streamId: String = "",
    val authorUid: String = "",
    val authorName: String = "",
    val authorHandle: String = "",
    val authorAvatar: String = "",
    val text: String = "",
    val kind: String = "chat",
    val tipAmount: Double = 0.0,
    val createdAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): LiveComment? {
            if (!doc.exists()) return null
            return LiveComment(
                id = doc.getString("id") ?: doc.id,
                streamId = doc.getString("streamId") ?: "",
                authorUid = doc.getString("authorUid") ?: "",
                authorName = doc.getString("authorName") ?: "",
                authorHandle = doc.getString("authorHandle") ?: "",
                authorAvatar = doc.getString("authorAvatar") ?: "",
                text = doc.getString("text") ?: "",
                kind = doc.getString("kind") ?: "chat",
                tipAmount = doc.getDouble("tipAmount") ?: 0.0,
                createdAt = doc.getTimestamp("createdAt")
            )
        }
    }
}

data class Page(
    val id: String = "",
    val ownerUid: String = "",
    val name: String = "",
    val handle: String = "",
    val category: String = "Community",
    val bio: String = "",
    val avatarUrl: String = "",
    val coverUrl: String = "",
    val location: String = "",
    val website: String = "",
    val isPublic: Boolean = true,
    val followersCount: Long = 0,
    val postsCount: Long = 0,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): Page? {
            if (!doc.exists()) return null
            return Page(
                id = doc.getString("id") ?: doc.id,
                ownerUid = doc.getString("ownerUid") ?: "",
                name = doc.getString("name") ?: "",
                handle = doc.getString("handle") ?: "",
                category = doc.getString("category") ?: "Community",
                bio = doc.getString("bio") ?: "",
                avatarUrl = doc.getString("avatarUrl") ?: "",
                coverUrl = doc.getString("coverUrl") ?: "",
                location = doc.getString("location") ?: "",
                website = doc.getString("website") ?: "",
                isPublic = doc.getBoolean("isPublic") ?: true,
                followersCount = doc.getLong("followersCount") ?: 0L,
                postsCount = doc.getLong("postsCount") ?: 0L,
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class Story(
    val id: String = "",
    val authorUid: String = "",
    val authorName: String = "",
    val authorHandle: String = "",
    val authorAvatar: String = "",
    val visibility: String = "public",
    val mediaType: String = "photo",
    val mediaUrl: String = "",
    val text: String = "",
    val bgGradient: String = "emerald",
    val musicTitle: String = "",
    val musicArtist: String = "",
    val musicUrl: String = "",
    val musicSource: String = "",
    val viewsCount: Long = 0,
    val expiresAt: Timestamp? = null,
    val createdAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): Story? {
            if (!doc.exists()) return null
            return Story(
                id = doc.getString("id") ?: doc.id,
                authorUid = doc.getString("authorUid") ?: "",
                authorName = doc.getString("authorName") ?: "",
                authorHandle = doc.getString("authorHandle") ?: "",
                authorAvatar = doc.getString("authorAvatar") ?: "",
                visibility = doc.getString("visibility") ?: "public",
                mediaType = doc.getString("mediaType") ?: "photo",
                mediaUrl = doc.getString("mediaUrl") ?: "",
                text = doc.getString("text") ?: "",
                bgGradient = doc.getString("bgGradient") ?: "emerald",
                musicTitle = doc.getString("musicTitle") ?: "",
                musicArtist = doc.getString("musicArtist") ?: "",
                musicUrl = doc.getString("musicUrl") ?: "",
                musicSource = doc.getString("musicSource") ?: "",
                viewsCount = doc.getLong("viewsCount") ?: 0L,
                expiresAt = doc.getTimestamp("expiresAt"),
                createdAt = doc.getTimestamp("createdAt")
            )
        }
    }
}

data class StoryView(
    val uid: String = "",
    val storyId: String = "",
    val viewerName: String = "",
    val viewerHandle: String = "",
    val viewerAvatar: String = "",
    val reaction: String = "",
    val viewedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): StoryView? {
            if (!doc.exists()) return null
            return StoryView(
                uid = doc.getString("uid") ?: doc.id,
                storyId = doc.getString("storyId") ?: "",
                viewerName = doc.getString("viewerName") ?: "",
                viewerHandle = doc.getString("viewerHandle") ?: "",
                viewerAvatar = doc.getString("viewerAvatar") ?: "",
                reaction = doc.getString("reaction") ?: "",
                viewedAt = doc.getTimestamp("viewedAt")
            )
        }
    }
}

data class MusicCatalogTrack(
    val id: String,
    val title: String,
    val artist: String,
    val durationSec: Int,
    val streamUrl: String,
    val genre: String = ""
)

data class RememberedAccount(
    val uid: String,
    val displayName: String,
    val handle: String,
    val avatarUrl: String,
    val email: String,
    val phone: String,
    val providerId: String,
    val lastSignedInAt: Long
)

data class LiveEligibilityResponse(
    val eligible: Boolean,
    val ownerBypass: Boolean,
    val followersCount: Long,
    val requiredFollowers: Long,
    val accountAgeDays: Long,
    val requiredDays: Long,
    val eligibleByFollowers: Boolean,
    val eligibleByAge: Boolean
)

data class ChatMediaItem(
    val id: String,
    val label: String,
    val kind: String,
    val url: String,
    val mimeType: String = ""
)

data class BiometricEnrollPayload(
    val biometricCredentialId: String,
    val biometricPublicKey: String,
    val biometricType: String,
    val biometricLabel: String,
    val biometricEnrolledAt: String
)

data class ActiveCallSession(
    val callId: String,
    val peerUid: String,
    val peerName: String,
    val peerHandle: String,
    val peerAvatar: String,
    val mode: String,
    val direction: String,
    val conversationId: String,
    val acceptedInitially: Boolean = false
)

data class LiveGiftItem(
    val id: String,
    val name: String,
    val emoji: String,
    val coins: Int,
    val priceNgn: Double,
    val tier: String = "classic",
    val accent: String = "emerald"
)

data class CoinRechargePack(
    val id: String,
    val coins: Int,
    val bonusCoins: Int = 0,
    val totalCoins: Int,
    val priceNgn: Double,
    val badge: String = ""
)

data class LiveGiftCatalog(
    val coinValueNgn: Int = 10,
    val creatorSharePercent: Int = 80,
    val paymentMode: String = "unconfigured",
    val gifts: List<LiveGiftItem> = emptyList(),
    val packs: List<CoinRechargePack> = emptyList()
)

data class LiveCoinWallet(
    val uid: String = "",
    val coins: Int = 0,
    val earnedCoins: Int = 0,
    val earnedNgn: Double = 0.0,
    val totalSentCoins: Int = 0,
    val totalRechargedCoins: Int = 0,
    val totalRechargedNgn: Double = 0.0,
    val updatedAtMs: Long = 0L
)

data class LiveCoinRechargeRecord(
    val id: String,
    val uid: String,
    val packId: String,
    val coins: Int,
    val amountNgn: Double,
    val reference: String,
    val createdAtMs: Long = 0L
)

data class LiveGiftPayoutRecord(
    val id: String = "",
    val uid: String = "",
    val kind: String = "bank_transfer",
    val amountNgn: Double = 0.0,
    val coinsDebited: Int = 0,
    val coinsCredited: Int = 0,
    val bankCode: String = "",
    val bankName: String = "",
    val accountNumber: String = "",
    val accountName: String = "",
    val reference: String = "",
    val status: String = "pending",
    val error: String = "",
    val createdAtMs: Long = 0L
)

data class LiveCoinBalanceResult(
    val wallet: LiveCoinWallet = LiveCoinWallet(),
    val recharges: List<LiveCoinRechargeRecord> = emptyList(),
    val payouts: List<LiveGiftPayoutRecord> = emptyList(),
    val minBankPayoutNgn: Int = 500,
    val paymentMode: String = "unconfigured"
)

data class GiftConvertResult(
    val ok: Boolean,
    val convertedNgn: Double = 0.0,
    val creditedCoins: Int = 0,
    val wallet: LiveCoinWallet? = null,
    val payout: LiveGiftPayoutRecord? = null,
    val error: String? = null
)

data class GiftWithdrawResult(
    val ok: Boolean,
    val wallet: LiveCoinWallet? = null,
    val payout: LiveGiftPayoutRecord? = null,
    val error: String? = null
)

data class LiveLeaderboardEntry(
    val uid: String = "",
    val name: String = "",
    val handle: String = "",
    val avatar: String = "",
    val coins: Int = 0,
    val amountNgn: Double = 0.0,
    val giftsCount: Int = 0
)

data class LiveGiftLeaderboard(
    val range: String = "week",
    val topCreators: List<LiveLeaderboardEntry> = emptyList(),
    val topGifters: List<LiveLeaderboardEntry> = emptyList()
)

data class CoinRechargeInitResult(
    val reference: String,
    val authorizationUrl: String,
    val coins: Int,
    val amountNgn: Double
)

data class CoinRechargeVerifyResult(
    val ok: Boolean,
    val alreadyCredited: Boolean = false,
    val creditedCoins: Int = 0,
    val amountNgn: Double = 0.0,
    val wallet: LiveCoinWallet = LiveCoinWallet(),
    val error: String? = null
)

data class SentLiveGiftEvent(
    val id: String,
    val streamId: String,
    val hostUid: String,
    val hostName: String,
    val senderUid: String,
    val senderName: String,
    val senderHandle: String,
    val senderAvatar: String,
    val giftId: String,
    val giftName: String,
    val giftEmoji: String,
    val giftTier: String = "classic",
    val quantity: Int = 1,
    val coinsTotal: Int = 0,
    val grossNgn: Double = 0.0,
    val creatorNgn: Double = 0.0,
    val platformFeeNgn: Double = 0.0,
    val createdAtMs: Long = 0L
)

data class LiveTopGifter(
    val uid: String,
    val name: String,
    val handle: String,
    val avatar: String,
    val coins: Int,
    val giftsCount: Int
)

data class LiveStreamGiftSummary(
    val totalCoins: Int = 0,
    val totalNgn: Double = 0.0,
    val giftsCount: Int = 0,
    val topGifters: List<LiveTopGifter> = emptyList()
)

data class SendLiveGiftResult(
    val ok: Boolean,
    val insufficientCoins: Boolean = false,
    val gift: SentLiveGiftEvent? = null,
    val wallet: LiveCoinWallet? = null,
    val summary: LiveStreamGiftSummary? = null,
    val error: String? = null
)

// --- Group Chats (Firestore: groupChats/{groupId} & messages subcollection) ---

data class GroupChat(
    val id: String = "",
    val name: String = "",
    val description: String = "",
    val avatarUrl: String = "",
    val creatorUid: String = "",
    val memberUids: List<String> = emptyList(),
    val lastMessage: String = "",
    val lastSenderUid: String = "",
    val lastSenderName: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        @Suppress("UNCHECKED_CAST")
        fun fromDoc(doc: DocumentSnapshot): GroupChat? {
            if (!doc.exists()) return null
            val rawMembers = (doc.get("memberUids") as? List<*>)
                ?.filterIsInstance<String>()
                ?: emptyList()
            return GroupChat(
                id = doc.getString("id") ?: doc.id,
                name = doc.getString("name") ?: "",
                description = doc.getString("description") ?: "",
                avatarUrl = doc.getString("avatarUrl") ?: "",
                creatorUid = doc.getString("creatorUid") ?: "",
                memberUids = rawMembers,
                lastMessage = doc.getString("lastMessage") ?: "",
                lastSenderUid = doc.getString("lastSenderUid") ?: "",
                lastSenderName = doc.getString("lastSenderName") ?: "",
                createdAt = doc.getTimestamp("createdAt"),
                updatedAt = doc.getTimestamp("updatedAt")
            )
        }
    }
}

data class GroupMessage(
    val id: String = "",
    val groupId: String = "",
    val memberUids: List<String> = emptyList(),
    val senderUid: String = "",
    val senderName: String = "",
    val senderHandle: String = "",
    val senderAvatar: String = "",
    val messageType: String = "text",
    val text: String = "",
    val mediaUrl: String = "",
    val pollQuestion: String = "",
    val pollOptions: List<String> = emptyList(),
    val pollVotes: Map<String, Int> = emptyMap(),
    val createdAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): GroupMessage? {
            if (!doc.exists()) return null
            val rawMembers = (doc.get("memberUids") as? List<*>)
                ?.filterIsInstance<String>()
                ?: emptyList()
            val rawOptions = (doc.get("pollOptions") as? List<*>)
                ?.filterIsInstance<String>()
                ?: emptyList()
            val rawVotes = (doc.get("pollVotes") as? Map<*, *>)
                ?.entries
                ?.mapNotNull { (k, v) ->
                    val key = k as? String ?: return@mapNotNull null
                    val idx = (v as? Number)?.toInt() ?: return@mapNotNull null
                    key to idx
                }
                ?.toMap()
                ?: emptyMap()
            return GroupMessage(
                id = doc.getString("id") ?: doc.id,
                groupId = doc.getString("groupId") ?: "",
                memberUids = rawMembers,
                senderUid = doc.getString("senderUid") ?: "",
                senderName = doc.getString("senderName") ?: "",
                senderHandle = doc.getString("senderHandle") ?: "",
                senderAvatar = doc.getString("senderAvatar") ?: "",
                messageType = doc.getString("messageType") ?: "text",
                text = doc.getString("text") ?: "",
                mediaUrl = doc.getString("mediaUrl") ?: "",
                pollQuestion = doc.getString("pollQuestion") ?: "",
                pollOptions = rawOptions,
                pollVotes = rawVotes,
                createdAt = doc.getTimestamp("createdAt")
            )
        }
    }
}

// --- Page Messaging (Server API: /api/community/pages/...) ---

data class PageDirectMessage(
    val id: String = "",
    val senderUid: String = "",
    val senderRole: String = "user",
    val senderName: String = "",
    val senderHandle: String = "",
    val senderAvatar: String = "",
    val text: String = "",
    val createdAtMs: Long = 0L
)

data class PageMessageThread(
    val id: String = "",
    val pageId: String = "",
    val pageName: String = "",
    val pageHandle: String = "",
    val pageAvatar: String = "",
    val pageOwnerUid: String = "",
    val visitorUid: String = "",
    val visitorName: String = "",
    val visitorHandle: String = "",
    val visitorAvatar: String = "",
    val messages: List<PageDirectMessage> = emptyList(),
    val lastMessage: String = "",
    val ownerUnread: Int = 0,
    val visitorUnread: Int = 0,
    val createdAtMs: Long = 0L,
    val updatedAtMs: Long = 0L
)

// --- JN AI Assistant (Server API: /api/ai/assistant) ---

data class JnAiMessage(
    val id: String = "",
    val role: String = "user",
    val text: String = "",
    val imageDataUrl: String? = null,
    val hasImage: Boolean = false,
    val mediaUrl: String? = null,
    val mediaType: String? = null,
    val fileName: String? = null,
    val editedMediaUrl: String? = null,
    val editedMediaType: String? = null,
    val editedFileName: String? = null,
    val editedTextPreview: String? = null,
    val createdAtMs: Long = 0L
)

data class JnAiSettings(
    val autoSaveTopics: Boolean = true,
    val rememberContext: Boolean = true,
    val responseStyle: String = "concise",
    val language: String = "english"
)

data class JnAiTopic(
    val id: String = "",
    val title: String = "New topic",
    val pinned: Boolean = false,
    val messages: List<JnAiMessage> = emptyList(),
    val createdAtMs: Long = 0L,
    val updatedAtMs: Long = 0L
)
