# R8 / ProGuard rules for JN CONNECT Android (Release AAB)
-keepattributes Signature,InnerClasses,EnclosingMethod
-keepattributes *Annotation*

# Keep model classes used with Firestore reflection
-keepclassmembers class com.jnconnect.app.model.** { *; }

# Credential Manager & Google Identity
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }

# OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**
