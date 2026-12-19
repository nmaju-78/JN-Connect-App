# R8 / ProGuard rules for JN CONNECT Android (Release AAB)
-keepattributes Signature,InnerClasses,EnclosingMethod
-keepattributes *Annotation*

# Keep model classes used with Firestore reflection
-keepclassmembers class com.jnconnect.app.model.** { *; }

# Credential Manager & Google Identity
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }

# OkHttp & TLS optional platform classes
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn java.lang.invoke.StringConcatFactory

# Keep Parcelables and Coroutines exceptions
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
-dontwarn kotlinx.coroutines.**

# Media3 ExoPlayer & TextureView PlayerView
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**

# CameraX 1.7.0
-keep class androidx.camera.** { *; }
-dontwarn androidx.camera.**

# Live Streaming & MediaProjection
-keep class com.jnconnect.app.live.** { *; }

# BiometricPrompt & FragmentActivity Wallet lock
-keep class androidx.biometric.** { *; }
-dontwarn androidx.biometric.**

# Coil image & animated GIF decoding
-keep class coil.** { *; }
-dontwarn coil.**
