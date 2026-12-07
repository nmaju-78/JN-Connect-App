package com.jnconnect.app.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot

enum class AppTab(val label: String) {
    FEED("Feed"),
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
    val likesCount: Long = 0,
    val commentsCount: Long = 0,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    companion object {
        fun fromDoc(doc: DocumentSnapshot): Post? {
            if (!doc.exists()) return null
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
                likesCount = doc.getLong("likesCount") ?: 0L,
                commentsCount = doc.getLong("commentsCount") ?: 0L,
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
    val lastSenderUid: String = "",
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
                lastSenderUid = doc.getString("lastSenderUid") ?: "",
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
    val createdAt: Timestamp? = null
) {
    companion object {
        @Suppress("UNCHECKED_CAST")
        fun fromDoc(doc: DocumentSnapshot): DirectMessage? {
            if (!doc.exists()) return null
            return DirectMessage(
                id = doc.getString("id") ?: doc.id,
                conversationId = doc.getString("conversationId") ?: "",
                participantUids = (doc.get("participantUids") as? List<String>) ?: emptyList(),
                senderUid = doc.getString("senderUid") ?: "",
                text = doc.getString("text") ?: "",
                messageType = doc.getString("messageType") ?: "text",
                paymentAmount = doc.getDouble("paymentAmount") ?: 0.0,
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
