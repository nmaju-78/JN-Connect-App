# JN CONNECT Native Android (Kotlin + Jetpack Compose) — APK Testing & Google Play Store Guide

This folder contains the native Android app for **JN CONNECT**, sharing the **exact same Firebase project (`intrepid-spirit-hg33w`)**, **named Firestore database (`ai-studio-86b5298e-b652-4b6b-a0c3-f068703a6cb7`)**, **user accounts**, and **Express backend (`server.ts`)** as the web app.

## 1. Prerequisites Before Building Signed AAB / APK
1. **Deploy your web/API backend first** in Google AI Studio (**Share / Deploy**) so `JN_API_BASE_URL` in `android/gradle.properties` points to your live HTTPS server (default: `https://ais-pre-up7dxpnnxwsdyqmdhpat4o-763515016047.europe-west1.run.app`).
2. **Register the Android app in Firebase Console** (`intrepid-spirit-hg33w`):
   - Package name: `com.jnconnect.app` (and `com.jnconnect.app.debug` for debug APK testing).
   - Add your debug SHA-1 and Play App Signing SHA-1 / SHA-256 certificates (required for native Google Sign-In).
   - Download `google-services.json` and place it at `android/app/google-services.json`.
3. **Create your Play Store Upload Keystore** once and keep a secure backup. Do not commit or share the keystore or its passwords:
   ```bash
   keytool -genkeypair -v -keystore android/release-upload-key.jks \
     -keyalg RSA -keysize 2048 -validity 10000 -alias jnconnect-upload
   ```
   Enter and securely save the keystore and key passwords when prompted. The keystore path is ignored by Git.

## 2. Configure GitHub Actions Release Signing
The Android build workflow reads these four **repository Actions secrets**. Add them under **Settings → Secrets and variables → Actions → New repository secret**:

| Secret name | Value |
| --- | --- |
| `KEYSTORE_BASE64` | Base64-encoded contents of `android/release-upload-key.jks` |
| `KEYSTORE_PASSWORD` | Keystore password entered when creating the key |
| `KEY_ALIAS` | `jnconnect-upload` |
| `KEY_PASSWORD` | Key password entered when creating the key |

Encode the keystore locally and paste the output directly into the `KEYSTORE_BASE64` secret. On Linux use `base64 -w 0 android/release-upload-key.jks`; on macOS use `base64 < android/release-upload-key.jks | tr -d '\n'`. Do not paste the output into chat, commit it, or store it in a repository file.

If the app needs Firebase's `google-services.json` during the build, optionally add `GOOGLE_SERVICES_JSON_BASE64` with that file's Base64-encoded contents. Once the four signing secrets are saved, manually run **Actions → Build JN CONNECT Android APK & AAB → Run workflow**. Check the workflow summary: it reports whether the AAB is signed. If no signing secrets are present the workflow still produces an unsigned AAB; if only some are present, it fails rather than silently producing a bundle.

## 3. Testing on Tecno Pop 10 (With PC or Phone-Only Cloud Build)
- **Option A — Android Studio (PC / Mac)**:
  Open `android/` in Android Studio, connect your Tecno Pop 10 via USB (**Developer options → USB debugging**), and click **Run ▶**, or run `./gradlew assembleDebug` to produce `android/app/build/outputs/apk/debug/app-debug.apk`.
- **Option B — Phone-Only (GitHub Actions Cloud Build)**:
  If you do not have a computer, upload the unzipped project to a **private** GitHub repository from your Tecno Pop 10 browser. The included workflow `.github/workflows/android-build.yml` runs the Android tests and builds the APK and AAB in the cloud. Download `jn-connect-debug-apk` and `jn-connect-release-aab` from the run's **Artifacts** section. A signed Play Store AAB requires the four signing secrets above.
- The app compiles against API 37 (targets API 36) with `minSdk = 24`, uses Android's System Photo Picker, streams large videos in 4 MB chunks, and enforces single-active-video Media3 ExoPlayer playback tuned for 3–4 GB RAM phones.

## 4. Generate Signed Android App Bundle (`.aab`) for Google Play Console
In Android Studio: **Build → Generate Signed App Bundle / APK → Android App Bundle**, or from terminal inside `android/`:
```bash
./gradlew bundleRelease
```
Your bundle is generated at:
`android/app/build/outputs/bundle/release/app-release.aab`
Upload the signed `.aab` to **Google Play Console → Internal testing** first to test on your Tecno Pop 10 before rolling out to production.
