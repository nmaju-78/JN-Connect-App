package com.jnconnect.app.ui.components

import android.util.Base64
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.jnconnect.app.BuildConfig
import com.jnconnect.app.data.MediaCacheHydrator
import com.jnconnect.app.ui.theme.CardWhite
import com.jnconnect.app.ui.theme.Emerald50
import com.jnconnect.app.ui.theme.Emerald600
import com.jnconnect.app.ui.theme.Emerald700
import com.jnconnect.app.ui.theme.Slate200
import com.jnconnect.app.ui.theme.Slate900
import com.jnconnect.app.util.Validation

@Composable
fun JnOfficialLogo(
    size: Dp = 96.dp,
    modifier: Modifier = Modifier
) {
    val outerCorner = size * 0.22f
    val innerInset = size * 0.125f
    val innerCorner = size * 0.165f
    val dotSize = size * 0.095f
    val gradient = Brush.linearGradient(
        colors = listOf(Emerald600, Emerald700, Slate900),
        start = Offset.Zero,
        end = Offset(Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY)
    )

    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(outerCorner))
            .background(gradient),
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerInset)
                .clip(RoundedCornerShape(innerCorner))
                .background(Color.Transparent)
        ) {
            Surface(
                modifier = Modifier.fillMaxSize(),
                shape = RoundedCornerShape(innerCorner),
                color = Color.Transparent,
                border = BorderStroke((size.value * 0.02f).coerceAtLeast(1.5f).dp, Color.White.copy(alpha = 0.20f))
            ) {}
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = size * 0.10f, end = size * 0.10f)
                    .size(dotSize)
                    .clip(CircleShape)
                    .background(Color(0xFF34D399))
            )
        }
        Text(
            text = "JN",
            color = Color.White,
            fontWeight = FontWeight.ExtraBold,
            fontSize = (size.value * 0.37f).sp,
            letterSpacing = (-1.5f).sp
        )
    }
}

@Composable
fun rememberImageModel(rawUrl: String?): Any? {
    val context = LocalContext.current
    val clean = rawUrl?.trim().orEmpty()
    val isMediaApi = remember(clean) { MediaCacheHydrator.isMediaApiUrl(clean) }

    var hydratedUri by remember(clean) {
        mutableStateOf(
            if (isMediaApi) MediaCacheHydrator.getExistingCachedUri(context, clean) else null
        )
    }

    LaunchedEffect(clean, isMediaApi) {
        if (isMediaApi && hydratedUri == null) {
            val cached = MediaCacheHydrator.hydrateToLocalCache(context, clean)
            if (!cached.isNullOrBlank()) {
                hydratedUri = cached
            }
        }
    }

    return remember(clean, hydratedUri) {
        when {
            clean.isBlank() -> null
            clean.startsWith("data:image/") && clean.contains(";base64,") -> {
                val b64 = clean.substringAfter(";base64,")
                runCatching { Base64.decode(b64, Base64.DEFAULT) }.getOrNull()
            }
            !hydratedUri.isNullOrBlank() -> hydratedUri
            else -> Validation.resolveMediaUrl(clean, BuildConfig.API_BASE_URL)
        }
    }
}

@Composable
fun UserAvatar(
    avatarUrl: String?,
    name: String,
    size: Dp = 40.dp,
    modifier: Modifier = Modifier
) {
    val model = rememberImageModel(avatarUrl)
    val initials = name.trim().split(Regex("\\s+"))
        .filter { it.isNotEmpty() }
        .take(2)
        .joinToString("") { it.first().uppercase() }
        .ifBlank { "JN" }

    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(Emerald50),
        contentAlignment = Alignment.Center
    ) {
        if (model != null) {
            AsyncImage(
                model = ImageRequest.Builder(LocalContext.current)
                    .data(model)
                    .crossfade(true)
                    .build(),
                contentDescription = name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Text(
                text = initials,
                color = Emerald700,
                fontWeight = FontWeight.Bold,
                fontSize = (size.value * 0.36f).sp
            )
        }
    }
}

@Composable
fun JnCard(
    modifier: Modifier = Modifier,
    backgroundColor: Color = CardWhite,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        color = backgroundColor,
        border = BorderStroke(1.dp, Slate200)
    ) {
        Column(modifier = Modifier.padding(16.dp), content = content)
    }
}

@Composable
fun JnPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    containerColor: Color = Emerald600
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = Color.White,
            disabledContainerColor = Slate200,
            disabledContentColor = Slate900.copy(alpha = 0.45f)
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)
    ) {
        Text(text = text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    }
}
