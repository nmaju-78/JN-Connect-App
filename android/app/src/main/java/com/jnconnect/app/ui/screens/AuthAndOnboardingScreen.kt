package com.jnconnect.app.ui.screens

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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.firebase.auth.FirebaseUser
import com.jnconnect.app.data.JnRepository
import com.jnconnect.app.model.RememberedAccount
import com.jnconnect.app.ui.components.JnCard
import com.jnconnect.app.ui.components.JnOfficialLogo
import com.jnconnect.app.ui.components.JnPrimaryButton
import com.jnconnect.app.ui.components.UserAvatar
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Rose50
import com.jnconnect.app.ui.theme.Rose600
import com.jnconnect.app.ui.theme.Slate100
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate500
import com.jnconnect.app.ui.theme.Slate700
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.ui.theme.SurfaceBg
import com.jnconnect.app.util.Validation
import kotlinx.coroutines.launch

private enum class AuthScreenMode {
    REGISTER_MENU,
    LOGIN_MENU,
    PHONE_AUTH,
    EMAIL_REGISTER,
    EMAIL_LOGIN,
    FORGOT_PASSWORD
}

@Composable
fun JnOpeningLogoScreen(
    showSpinner: Boolean = false,
    statusLabel: String? = null
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .statusBarsPadding()
            .navigationBarsPadding(),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(horizontal = 24.dp)
        ) {
            JnOfficialLogo(size = 112.dp)
            Spacer(modifier = Modifier.height(20.dp))
            Text(
                text = "JN CONNECT",
                fontWeight = FontWeight.ExtraBold,
                fontSize = 26.sp,
                letterSpacing = 1.sp,
                color = Slate900
            )
            if (showSpinner || !statusLabel.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(18.dp))
                if (showSpinner) {
                    CircularProgressIndicator(
                        color = Emerald600,
                        modifier = Modifier.size(26.dp),
                        strokeWidth = 2.5.dp
                    )
                }
                if (!statusLabel.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = statusLabel,
                        fontSize = 13.sp,
                        color = Slate500,
                        textAlign = TextAlign.Center
                    )
                }
            }
        }
    }
}

@Composable
fun AuthPortalScreen(
    authError: String?,
    authInfo: String?,
    authBusy: Boolean,
    googleSigningIn: Boolean,
    phoneE164Pending: String,
    phoneVerificationId: String?,
    phoneCooldownSeconds: Int,
    rememberedAccounts: List<RememberedAccount> = emptyList(),
    onForgetRememberedAccount: (String) -> Unit = {},
    onGoogleSignInClick: () -> Unit,
    onSendPhoneOtp: (e164Phone: String, isResend: Boolean) -> Unit,
    onVerifyPhoneOtp: (smsCode: String) -> Unit,
    onResetPhoneOtp: () -> Unit,
    onRegisterWithEmail: (email: String, password: String, confirmPassword: String) -> Unit,
    onSignInWithEmail: (email: String, password: String) -> Unit,
    onSendPasswordReset: (email: String) -> Unit,
    onSetLocalError: (String?) -> Unit,
    onClearFeedback: () -> Unit
) {
    var mode by rememberSaveable {
        mutableStateOf(
            if (rememberedAccounts.isNotEmpty()) AuthScreenMode.LOGIN_MENU else AuthScreenMode.REGISTER_MENU
        )
    }
    var isLoginPhoneFlow by rememberSaveable { mutableStateOf(rememberedAccounts.isNotEmpty()) }

    // Phone auth inputs
    var selectedCountryIndex by rememberSaveable { mutableStateOf(0) }
    var countryDropdownOpen by remember { mutableStateOf(false) }
    var localPhoneInput by rememberSaveable { mutableStateOf("") }
    var otpCodeInput by rememberSaveable { mutableStateOf("") }

    // Email auth inputs
    var emailInput by rememberSaveable { mutableStateOf("") }
    var passwordInput by rememberSaveable { mutableStateOf("") }
    var confirmPasswordInput by rememberSaveable { mutableStateOf("") }
    var showPassword by rememberSaveable { mutableStateOf(false) }
    var showConfirmPassword by rememberSaveable { mutableStateOf(false) }

    val selectedCountry = Validation.SUPPORTED_COUNTRIES.getOrElse(selectedCountryIndex) {
        Validation.SUPPORTED_COUNTRIES.first()
    }
    val busy = authBusy || googleSigningIn

    fun navigateTo(next: AuthScreenMode) {
        onClearFeedback()
        if (next != AuthScreenMode.PHONE_AUTH && !phoneVerificationId.isNullOrBlank()) {
            onResetPhoneOtp()
        }
        otpCodeInput = ""
        mode = next
    }

    val isLoginTab = mode == AuthScreenMode.LOGIN_MENU ||
        mode == AuthScreenMode.EMAIL_LOGIN ||
        mode == AuthScreenMode.FORGOT_PASSWORD ||
        (mode == AuthScreenMode.PHONE_AUTH && isLoginPhoneFlow)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SurfaceBg)
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        JnOfficialLogo(size = 60.dp)
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "JN CONNECT",
            fontWeight = FontWeight.ExtraBold,
            fontSize = 20.sp,
            color = Slate900
        )

        Spacer(modifier = Modifier.height(16.dp))

        JnCard {
            // Fast segmented Sign In / Create Account tabs
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Slate100,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = if (isLoginTab) Emerald600 else Color.Transparent,
                        modifier = Modifier
                            .weight(1f)
                            .clickable(enabled = !busy) {
                                isLoginPhoneFlow = true
                                if (mode == AuthScreenMode.EMAIL_REGISTER) {
                                    navigateTo(AuthScreenMode.EMAIL_LOGIN)
                                } else if (mode != AuthScreenMode.EMAIL_LOGIN && mode != AuthScreenMode.PHONE_AUTH) {
                                    navigateTo(AuthScreenMode.LOGIN_MENU)
                                }
                            }
                    ) {
                        Text(
                            text = "Sign In",
                            color = if (isLoginTab) Color.White else Slate700,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(vertical = 10.dp)
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = if (!isLoginTab) Emerald600 else Color.Transparent,
                        modifier = Modifier
                            .weight(1f)
                            .clickable(enabled = !busy) {
                                isLoginPhoneFlow = false
                                if (mode == AuthScreenMode.EMAIL_LOGIN || mode == AuthScreenMode.FORGOT_PASSWORD) {
                                    navigateTo(AuthScreenMode.EMAIL_REGISTER)
                                } else if (mode != AuthScreenMode.EMAIL_REGISTER && mode != AuthScreenMode.PHONE_AUTH) {
                                    navigateTo(AuthScreenMode.REGISTER_MENU)
                                }
                            }
                    ) {
                        Text(
                            text = "Create Account",
                            color = if (!isLoginTab) Color.White else Slate700,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(vertical = 10.dp)
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            if (mode != AuthScreenMode.REGISTER_MENU && mode != AuthScreenMode.LOGIN_MENU) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = {
                            if (mode == AuthScreenMode.PHONE_AUTH && !phoneVerificationId.isNullOrBlank()) {
                                otpCodeInput = ""
                                onResetPhoneOtp()
                            } else if (mode == AuthScreenMode.FORGOT_PASSWORD) {
                                navigateTo(AuthScreenMode.EMAIL_LOGIN)
                            } else if (mode == AuthScreenMode.EMAIL_LOGIN || (mode == AuthScreenMode.PHONE_AUTH && isLoginPhoneFlow)) {
                                navigateTo(AuthScreenMode.LOGIN_MENU)
                            } else {
                                navigateTo(AuthScreenMode.REGISTER_MENU)
                            }
                        },
                        enabled = !busy,
                        modifier = Modifier.size(38.dp)
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = "Back",
                            tint = Slate900
                        )
                    }
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = when (mode) {
                            AuthScreenMode.PHONE_AUTH -> when {
                                !phoneVerificationId.isNullOrBlank() -> "Verify OTP Code"
                                isLoginPhoneFlow -> "Fast Phone Sign In"
                                else -> "Create Account With Phone"
                            }
                            AuthScreenMode.EMAIL_REGISTER -> "Create Account With Email"
                            AuthScreenMode.EMAIL_LOGIN -> "Fast Email Sign In"
                            AuthScreenMode.FORGOT_PASSWORD -> "Reset Password"
                            else -> ""
                        },
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        color = Slate900
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
            }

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
                        lineHeight = 17.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
            }

            if (!authInfo.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Emerald50,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = authInfo,
                        color = Emerald700,
                        fontSize = 12.sp,
                        lineHeight = 17.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
            }

            if ((mode == AuthScreenMode.LOGIN_MENU || mode == AuthScreenMode.REGISTER_MENU) && rememberedAccounts.isNotEmpty()) {
                Text(
                    text = "QUICK ACCOUNTS",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.8.sp,
                    color = Slate500
                )
                Spacer(modifier = Modifier.height(8.dp))
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    rememberedAccounts.take(3).forEach { acct ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Slate100,
                            border = BorderStroke(1.dp, Slate200),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = !busy) {
                                    when {
                                        acct.providerId.contains("google") -> onGoogleSignInClick()
                                        acct.email.isNotBlank() -> {
                                            emailInput = acct.email
                                            isLoginPhoneFlow = true
                                            navigateTo(AuthScreenMode.EMAIL_LOGIN)
                                        }
                                        acct.phone.isNotBlank() -> {
                                            localPhoneInput = acct.phone
                                            isLoginPhoneFlow = true
                                            navigateTo(AuthScreenMode.PHONE_AUTH)
                                        }
                                        else -> {
                                            isLoginPhoneFlow = true
                                            navigateTo(AuthScreenMode.LOGIN_MENU)
                                        }
                                    }
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                UserAvatar(avatarUrl = acct.avatarUrl, name = acct.displayName, size = 38.dp)
                                Spacer(modifier = Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = acct.displayName.ifBlank { "@${acct.handle}" },
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                        color = Slate900,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    val sub = listOfNotNull(
                                        if (acct.handle.isNotBlank()) "@${acct.handle}" else null,
                                        when {
                                            acct.providerId.contains("google") -> "Google"
                                            acct.email.isNotBlank() -> acct.email
                                            acct.phone.isNotBlank() -> acct.phone
                                            else -> null
                                        }
                                    ).joinToString(" · ")
                                    Text(
                                        text = sub,
                                        fontSize = 11.sp,
                                        color = Slate500,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                IconButton(
                                    enabled = !busy,
                                    onClick = { onForgetRememberedAccount(acct.uid) },
                                    modifier = Modifier.size(30.dp)
                                ) {
                                    Icon(
                                        Icons.Default.Close,
                                        contentDescription = "Forget account",
                                        tint = Slate500,
                                        modifier = Modifier.size(16.dp)
                                    )
                                }
                            }
                        }
                    }
                }
                Spacer(modifier = Modifier.height(14.dp))
            }

            when (mode) {
                AuthScreenMode.REGISTER_MENU -> {
                    AuthMethodButton(
                        text = if (googleSigningIn) "Connecting Google..." else "1-Tap Continue With Google",
                        icon = Icons.Default.AccountCircle,
                        isPrimary = true,
                        enabled = !busy,
                        onClick = onGoogleSignInClick
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    AuthMethodButton(
                        text = "Create Account With Phone OTP",
                        icon = Icons.Default.Phone,
                        isPrimary = false,
                        enabled = !busy,
                        onClick = {
                            isLoginPhoneFlow = false
                            navigateTo(AuthScreenMode.PHONE_AUTH)
                        }
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    AuthMethodButton(
                        text = "Create Account With Email",
                        icon = Icons.Default.Email,
                        isPrimary = false,
                        enabled = !busy,
                        onClick = { navigateTo(AuthScreenMode.EMAIL_REGISTER) }
                    )
                }

                AuthScreenMode.LOGIN_MENU -> {
                    AuthMethodButton(
                        text = if (googleSigningIn) "Signing In With Google..." else "1-Tap Continue With Google",
                        icon = Icons.Default.AccountCircle,
                        isPrimary = true,
                        enabled = !busy,
                        onClick = onGoogleSignInClick
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    AuthMethodButton(
                        text = "Fast Sign In With Email",
                        icon = Icons.Default.Email,
                        isPrimary = false,
                        enabled = !busy,
                        onClick = { navigateTo(AuthScreenMode.EMAIL_LOGIN) }
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    AuthMethodButton(
                        text = "Fast Sign In With Phone OTP",
                        icon = Icons.Default.Phone,
                        isPrimary = false,
                        enabled = !busy,
                        onClick = {
                            isLoginPhoneFlow = true
                            navigateTo(AuthScreenMode.PHONE_AUTH)
                        }
                    )
                }

                AuthScreenMode.PHONE_AUTH -> {
                    if (phoneVerificationId.isNullOrBlank()) {
                        Text(
                            text = if (isLoginPhoneFlow) {
                                "Enter your registered phone number to receive a 6-digit SMS login code."
                            } else {
                                "Enter your mobile number to verify via Firebase SMS OTP."
                            },
                            fontSize = 13.sp,
                            color = Slate700,
                            lineHeight = 18.sp
                        )
                        Spacer(modifier = Modifier.height(14.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box {
                                OutlinedButton(
                                    onClick = { countryDropdownOpen = true },
                                    enabled = !busy,
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.heightIn(min = 54.dp),
                                    contentPadding = PaddingValues(horizontal = 12.dp)
                                ) {
                                    Text(
                                        text = "${selectedCountry.flag} ${selectedCountry.dialCode}",
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 14.sp,
                                        color = Slate900
                                    )
                                    Icon(
                                        Icons.Default.ArrowDropDown,
                                        contentDescription = "Select country code",
                                        tint = Slate700
                                    )
                                }
                                DropdownMenu(
                                    expanded = countryDropdownOpen,
                                    onDismissRequest = { countryDropdownOpen = false }
                                ) {
                                    Validation.SUPPORTED_COUNTRIES.forEachIndexed { idx, country ->
                                        DropdownMenuItem(
                                            text = {
                                                Text("${country.flag} ${country.name} (${country.dialCode})")
                                            },
                                            onClick = {
                                                selectedCountryIndex = idx
                                                countryDropdownOpen = false
                                            }
                                        )
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.width(8.dp))

                            OutlinedTextField(
                                value = localPhoneInput,
                                onValueChange = { raw ->
                                    localPhoneInput = raw.filter { it.isDigit() || it == '+' || it == ' ' }.take(18)
                                },
                                label = { Text("Phone Number") },
                                placeholder = {
                                    Text(if (selectedCountry.dialCode == "+234") "0803 123 4567" else "Phone number")
                                },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                singleLine = true,
                                enabled = !busy,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp)
                            )
                        }

                        Spacer(modifier = Modifier.height(16.dp))

                        JnPrimaryButton(
                            text = if (authBusy) "Sending OTP..." else "Send OTP Code",
                            enabled = !busy && localPhoneInput.isNotBlank(),
                            onClick = {
                                val formatted = Validation.formatToE164(selectedCountry.dialCode, localPhoneInput)
                                if (formatted == null) {
                                    onSetLocalError(
                                        if (selectedCountry.dialCode == "+234") {
                                            "Enter a valid 10- or 11-digit Nigerian phone number (e.g. 08031234567)."
                                        } else {
                                            "Enter a valid mobile phone number for ${selectedCountry.name}."
                                        }
                                    )
                                } else {
                                    onSendPhoneOtp(formatted, false)
                                }
                            }
                        )
                    } else {
                        Text(
                            text = "Enter the 6-digit SMS code sent to $phoneE164Pending",
                            fontSize = 13.sp,
                            color = Slate700,
                            lineHeight = 18.sp
                        )
                        Spacer(modifier = Modifier.height(14.dp))

                        OutlinedTextField(
                            value = otpCodeInput,
                            onValueChange = { raw ->
                                otpCodeInput = raw.filter { it.isDigit() }.take(6)
                            },
                            label = { Text("6-Digit OTP Code") },
                            placeholder = { Text("123456") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                            singleLine = true,
                            enabled = !busy,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )

                        Spacer(modifier = Modifier.height(16.dp))

                        JnPrimaryButton(
                            text = if (authBusy) "Verifying OTP..." else "Verify OTP & Continue",
                            enabled = !busy && otpCodeInput.length == 6,
                            onClick = { onVerifyPhoneOtp(otpCodeInput) }
                        )

                        Spacer(modifier = Modifier.height(10.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            TextButton(
                                onClick = {
                                    otpCodeInput = ""
                                    onResetPhoneOtp()
                                },
                                enabled = !busy
                            ) {
                                Text("Change Number", color = Slate700, fontSize = 12.sp)
                            }

                            TextButton(
                                onClick = {
                                    if (phoneE164Pending.isNotBlank()) {
                                        onSendPhoneOtp(phoneE164Pending, true)
                                    }
                                },
                                enabled = !busy && phoneCooldownSeconds == 0
                            ) {
                                Text(
                                    text = if (phoneCooldownSeconds > 0) {
                                        "Resend OTP (${phoneCooldownSeconds}s)"
                                    } else {
                                        "Resend OTP"
                                    },
                                    color = if (phoneCooldownSeconds == 0) Emerald600 else Slate500,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }
                }

                AuthScreenMode.EMAIL_REGISTER -> {
                    OutlinedTextField(
                        value = emailInput,
                        onValueChange = { emailInput = it.take(160) },
                        label = { Text("Email Address") },
                        placeholder = { Text("you@example.com") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        singleLine = true,
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    OutlinedTextField(
                        value = passwordInput,
                        onValueChange = { passwordInput = it.take(128) },
                        label = { Text("Password") },
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    if (showPassword) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                    contentDescription = "Toggle password visibility"
                                )
                            }
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        singleLine = true,
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    OutlinedTextField(
                        value = confirmPasswordInput,
                        onValueChange = { confirmPasswordInput = it.take(128) },
                        label = { Text("Confirm Password") },
                        visualTransformation = if (showConfirmPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showConfirmPassword = !showConfirmPassword }) {
                                Icon(
                                    if (showConfirmPassword) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                    contentDescription = "Toggle confirm password visibility"
                                )
                            }
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        singleLine = true,
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Use at least 8 characters with letters and numbers. Must differ from your 4-digit Wallet PIN.",
                        fontSize = 11.sp,
                        color = Slate500
                    )

                    Spacer(modifier = Modifier.height(16.dp))
                    JnPrimaryButton(
                        text = if (authBusy) "Creating Account..." else "Create Account",
                        enabled = !busy,
                        onClick = {
                            onRegisterWithEmail(emailInput, passwordInput, confirmPasswordInput)
                        }
                    )

                    Spacer(modifier = Modifier.height(10.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(enabled = !busy) { navigateTo(AuthScreenMode.EMAIL_LOGIN) }
                            .padding(vertical = 6.dp),
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Text("Already have an account? ", fontSize = 13.sp, color = Slate700)
                        Text("Log In", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Emerald600)
                    }
                }

                AuthScreenMode.EMAIL_LOGIN -> {
                    OutlinedTextField(
                        value = emailInput,
                        onValueChange = { emailInput = it.take(160) },
                        label = { Text("Email Address") },
                        placeholder = { Text("you@example.com") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        singleLine = true,
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    OutlinedTextField(
                        value = passwordInput,
                        onValueChange = { passwordInput = it.take(128) },
                        label = { Text("Password") },
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    if (showPassword) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                    contentDescription = "Toggle password visibility"
                                )
                            }
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        singleLine = true,
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )

                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                        TextButton(
                            onClick = { navigateTo(AuthScreenMode.FORGOT_PASSWORD) },
                            enabled = !busy
                        ) {
                            Text("Forgot Password?", color = Emerald600, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    Text(
                        text = "Your Login Password signs you in; your 4-digit Wallet Transfer PIN in Settings stays separate.",
                        fontSize = 11.sp,
                        color = Slate500
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    JnPrimaryButton(
                        text = if (authBusy) "Logging In..." else "Log In",
                        enabled = !busy,
                        onClick = { onSignInWithEmail(emailInput, passwordInput) }
                    )
                }

                AuthScreenMode.FORGOT_PASSWORD -> {
                    Text(
                        text = "Enter the email address for your JN CONNECT account and we will send you a Firebase password reset link.",
                        fontSize = 13.sp,
                        color = Slate700,
                        lineHeight = 18.sp
                    )
                    Spacer(modifier = Modifier.height(12.dp))

                    OutlinedTextField(
                        value = emailInput,
                        onValueChange = { emailInput = it.take(160) },
                        label = { Text("Account Email Address") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        singleLine = true,
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )

                    Spacer(modifier = Modifier.height(16.dp))
                    JnPrimaryButton(
                        text = if (authBusy) "Sending Reset Email..." else "Send Password Reset Email",
                        enabled = !busy,
                        onClick = { onSendPasswordReset(emailInput) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Default.Lock, contentDescription = null, tint = Slate500, modifier = Modifier.size(13.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "Protected by Firebase Authentication",
                    fontSize = 11.sp,
                    color = Slate500
                )
            }
        }
    }
}

@Composable
private fun AuthMethodButton(
    text: String,
    icon: ImageVector,
    isPrimary: Boolean,
    enabled: Boolean,
    onClick: () -> Unit
) {
    if (isPrimary) {
        Button(
            onClick = onClick,
            enabled = enabled,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = Emerald600,
                contentColor = Color.White,
                disabledContainerColor = Slate200,
                disabledContentColor = Slate500
            ),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)
        ) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.width(10.dp))
            Text(text = text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
        }
    } else {
        OutlinedButton(
            onClick = onClick,
            enabled = enabled,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp),
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, Slate200),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = Color.White,
                contentColor = Slate900
            ),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)
        ) {
            Icon(icon, contentDescription = null, tint = Emerald700, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.width(10.dp))
            Text(text = text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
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
    val verifiedPhone = user.phoneNumber?.trim().orEmpty()
    val verifiedEmail = user.email?.trim().orEmpty()

    val defaultHandle = remember(user.uid) {
        val seed = user.displayName
            ?: verifiedEmail.substringBefore("@").takeIf { it.isNotBlank() }
            ?: verifiedPhone.takeLast(6).takeIf { it.isNotBlank() }?.let { "jn_$it" }
            ?: "member"
        Validation.sanitizeHandle(seed.replace(" ", "_")).let { if (it.length >= 3) it else "jn_member" }
    }

    var displayName by remember(user.uid) { mutableStateOf(user.displayName ?: "") }
    var handle by remember(user.uid) { mutableStateOf(defaultHandle) }
    var location by remember { mutableStateOf("") }
    var phone by remember(user.uid) { mutableStateOf(verifiedPhone) }
    var bio by remember { mutableStateOf("") }
    var avatarUrl by remember(user.uid) { mutableStateOf(user.photoUrl?.toString() ?: "") }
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
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Step 2 of 2 · Complete Profile",
                        fontSize = 12.sp,
                        color = Emerald700,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = "Set up your JN CONNECT ID",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = Slate900
                    )
                }
                TextButton(onClick = onSignOut) {
                    Text("Switch Account", color = Slate500, fontSize = 12.sp)
                }
            }

            if (verifiedPhone.isNotBlank() || verifiedEmail.isNotBlank()) {
                Spacer(modifier = Modifier.height(10.dp))
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Emerald50,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.VerifiedUser,
                            contentDescription = null,
                            tint = Emerald700,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = when {
                                verifiedPhone.isNotBlank() -> "Verified phone: $verifiedPhone"
                                user.isEmailVerified -> "Verified email: $verifiedEmail"
                                else -> "Account email: $verifiedEmail"
                            },
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = Emerald700
                        )
                    }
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
                onValueChange = { if (verifiedPhone.isBlank()) phone = it.take(Validation.PHONE_MAX) },
                label = {
                    Text(if (verifiedPhone.isNotBlank()) "Verified Phone Number" else "Phone (Private, Optional)")
                },
                readOnly = verifiedPhone.isNotBlank(),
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
