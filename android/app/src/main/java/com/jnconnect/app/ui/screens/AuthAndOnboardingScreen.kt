package com.jnconnect.app.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import com.google.firebase.auth.FirebaseUser
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose50
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.launch

@Composable
fun AuthWelcomeScreen(
    authError: String?,
    signingIn: Boolean,
    onGoogleSignInClick: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.Center
    ) {
        JnCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "JN CONNECT",
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 22.sp,
                    color = Slate900
                )
                Text(
                    text = "Social · Reels · Pay",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    color = Slate500
                )
            }

            Spacer(modifier = Modifier.height(18.dp))

            Text(
                text = "Your social feed, video reels, and Naira wallet in one place.",
                fontSize = 24.sp,
                lineHeight = 30.sp,
                fontWeight = FontWeight.ExtraBold,
                color = Slate900
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = "Sign in with your Google account to sync your existing JN CONNECT profile, reels, messages, and wallet.",
                fontSize = 14.sp,
                lineHeight = 20.sp,
                color = Slate700
            )

            Spacer(modifier = Modifier.height(20.dp))

            FeatureHighlight(
                icon = Icons.Default.PhoneAndroid,
                title = "Moments & Friend Feed",
                subtitle = "Post updates, upload photos, follow friends, and join live threads."
            )
            Spacer(modifier = Modifier.height(12.dp))
            FeatureHighlight(
                icon = Icons.Default.Movie,
                title = "Full-Screen Vertical Reels",
                subtitle = "Smooth video playback with single-active-audio scroll control."
            )
            Spacer(modifier = Modifier.height(12.dp))
            FeatureHighlight(
                icon = Icons.Default.AccountBalanceWallet,
                title = "JN Naira Wallet (₦0.00 Default)",
                subtitle = "Starts at ₦0.00 with verified Paystack deposits, transfers, airtime, data & bills."
            )

            Spacer(modifier = Modifier.height(20.dp))

            if (!authError.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Rose50,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = authError,
                        color = Rose600,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
            }

            JnPrimaryButton(
                text = if (signingIn) "Connecting Account..." else "Continue with Google",
                enabled = !signingIn,
                onClick = onGoogleSignInClick
            )
            Spacer(modifier = Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Default.Lock, contentDescription = null, tint = Slate500, modifier = Modifier.size(14.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "Synced with your JN CONNECT account",
                    fontSize = 12.sp,
                    color = Slate500
                )
            }
        }
    }
}

@Composable
private fun FeatureHighlight(icon: ImageVector, title: String, subtitle: String) {
    Row(verticalAlignment = Alignment.Top) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .background(Emerald50, RoundedCornerShape(12.dp)),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = null, tint = Emerald700, modifier = Modifier.size(20.dp))
        }
        Spacer(modifier = Modifier.width(12.dp))
        Column {
            Text(text = title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = Slate900)
            Text(text = subtitle, fontSize = 12.sp, color = Slate500)
        }
    }
}

@Composable
fun ProfileSetupScreen(
    user: FirebaseUser,
    repository: JnRepository,
    onSignOut: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val defaultHandle = remember(user.uid) {
        Validation.sanitizeHandle((user.displayName ?: user.email?.substringBefore("@") ?: "member").replace(" ", "_"))
            .let { if (it.length >= 3) it else "jn_member" }
    }

    var displayName by remember { mutableStateOf(user.displayName ?: "") }
    var handle by remember { mutableStateOf(defaultHandle) }
    var location by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var avatarUrl by remember { mutableStateOf(user.photoUrl?.toString() ?: "") }
    var handleAvailable by remember { mutableStateOf<Boolean?>(null) }
    var checkingHandle by remember { mutableStateOf(false) }
    var uploadingAvatar by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            scope.launch {
                uploadingAvatar = true
                errorMsg = null
                runCatching {
                    repository.api.compressImageUriToDataUrl(context, uri, 512, 220_000)
                }.onSuccess { avatarUrl = it }
                    .onFailure { errorMsg = it.message }
                uploadingAvatar = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(20.dp)
    ) {
        JnCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(text = "Step 2 of 2 · Create Profile", fontSize = 12.sp, color = Emerald700, fontWeight = FontWeight.SemiBold)
                    Text(text = "Set up your JN CONNECT ID", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Slate900)
                }
                TextButton(onClick = onSignOut) {
                    Text("Switch", color = Slate500, fontSize = 12.sp)
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            Row(verticalAlignment = Alignment.CenterVertically) {
                UserAvatar(avatarUrl = avatarUrl, name = displayName.ifBlank { "JN" }, size = 64.dp)
                Spacer(modifier = Modifier.width(14.dp))
                OutlinedButton(
                    onClick = {
                        avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    enabled = !uploadingAvatar,
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(if (uploadingAvatar) "Compressing..." else "Upload Profile Photo", fontSize = 12.sp)
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            OutlinedTextField(
                value = displayName,
                onValueChange = { displayName = it.take(Validation.DISPLAY_NAME_MAX) },
                label = { Text("Display Name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            Spacer(modifier = Modifier.height(10.dp))

            OutlinedTextField(
                value = handle,
                onValueChange = { raw ->
                    val clean = Validation.sanitizeHandle(raw)
                    handle = clean
                    handleAvailable = null
                    if (Validation.validateHandle(clean) == null) {
                        scope.launch {
                            checkingHandle = true
                            handleAvailable = runCatching { repository.checkHandleAvailable(clean) }.getOrNull()
                            checkingHandle = false
                        }
                    }
                },
                label = { Text("Unique @Handle") },
                prefix = { Text("@") },
                trailingIcon = {
                    when {
                        checkingHandle -> CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                        handleAvailable == true -> Icon(Icons.Default.Check, contentDescription = null, tint = Emerald600)
                    }
                },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            if (handleAvailable == false) {
                Text("This handle is already taken.", color = Rose600, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
            }

            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = location,
                onValueChange = { location = it.take(Validation.LOCATION_MAX) },
                label = { Text("City / Location") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it.take(Validation.PHONE_MAX) },
                label = { Text("Phone (Private, Optional)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = bio,
                onValueChange = { bio = it.take(Validation.BIO_MAX) },
                label = { Text("Bio") },
                maxLines = 3,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )

            if (!errorMsg.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(10.dp))
                Surface(shape = RoundedCornerShape(12.dp), color = Rose50, modifier = Modifier.fillMaxWidth()) {
                    Text(errorMsg!!, color = Rose600, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
            JnPrimaryButton(
                text = if (submitting) "Creating Account & Wallet..." else "Complete Registration (₦0.00 Wallet)",
                enabled = !submitting && !uploadingAvatar && handleAvailable != false,
                onClick = {
                    scope.launch {
                        submitting = true
                        errorMsg = null
                        runCatching {
                            repository.registerProfile(user, handle, displayName, bio, location, avatarUrl, phone)
                        }.onFailure { errorMsg = it.message ?: "Registration failed." }
                        submitting = false
                    }
                }
            )
        }
    }
}
