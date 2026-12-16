# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Live Broadcast Room Ownership | `server.ts` | 4108 | Any live-eligible user who knew a stream ID could join `/ws/live` with `role: "host"`, disconnect the creator, and take over the stream. | High | Fixed | Verified the `liveStreams/{streamId}` document in Firestore on WebSocket join, requiring `status == "live"` and `hostUid == authUser.uid` for host connections. |
| Off-Origin Checkout Redirect | `server.ts` | 517 | `resolveCallbackUrl` forwarded arbitrary external `http`/`https` callback URLs supplied by the caller directly to Paystack checkout initialization. | Medium | Fixed | Restricted custom callback URLs to the server's verified origin and request host, falling back safely to the app root for any off-origin URL. |
| Paystack Reference Ownership Fallback | `server.ts` | 2297 | `/api/wallet/paystack/verify` skipped account ownership verification if Paystack transaction metadata did not include `uid`. | High | Fixed | Added an email ownership check comparing Paystack `customer.email` against the authenticated user's verified email or synthetic UID email when `metadata.uid` is absent. |
| Cross-Site WebSocket & Frame Injection | `server.ts` | 4454 | WebSocket upgrades accepted any browser `Origin`, had no payload cap or per-socket rate limit, and accepted any `data:image/` prefix (including SVG) in `live-frame`. | High | Fixed | Enforced same-origin checks on browser WebSocket upgrades, added `maxPayload` caps (`350 KB` / `32 KB`), added per-socket message throttling, and restricted `live-frame` to base64 JPEG/PNG/WebP images. |
| API Rate Limiting, Payload Sanitization & Headers | `server.ts` | 1409 | Sensitive Wallet PIN, Paystack, upload, and ZIP export endpoints lacked sliding-window rate limits, recursive prototype-key stripping, and hardened security headers. | Medium | Fixed | Added sliding-window rate limiters, recursive stripping of `__proto__`/`constructor`/`prototype` keys on JSON bodies, hardened security headers, sandboxed CSP on `/api/media/*`, 3-minute/2-use ZIP tickets, and generic 5xx errors. |
| Firestore Validation & Unsafe URL Schemes | `firestore.rules` | 51 | `posts` reaction/comment updates skipped `isValidPost`, and `website`, `mediaUrl`, `musicUrl`, and avatar URLs allowed non-HTTP/script schemes. | High | Fixed | Enforced `isValidPost(incoming(), postId)` across all `posts` update paths and added `isSafeHttpUrl` / `isSafeMediaUrl` checks on profiles, posts, stories, pages, and direct messages. |
| Untrusted External & Checkout Links | `src/components/PagesView.tsx` | 302 | Page `website` links rendered directly into `<a href>` without checking for safe HTTP/HTTPS schemes; hosted checkout links in Web and Android did not enforce HTTPS. | Medium | Fixed | Required `^https?://` on Page website links (`PagesView.tsx` and `PagesScreen.kt`) and `https://` on Paystack checkout URLs (`WalletView.tsx` and `WalletScreen.kt`). |
| Cleartext Server URL Downgrade (Android) | `android/app/src/main/java/com/jnconnect/app/data/ServerConfig.kt` | 18 | Custom server configuration permitted plain `http://` URLs in release builds, risking token and Wallet PIN exposure on untrusted networks. | High | Fixed | Enforced `https://` validation in `init()` and `setCustomBaseUrl()` (allowing cleartext `http://` only for local emulator/loopback hosts in debug builds) and surfaced clear validation errors in `SettingsScreen.kt`. |
| Deep Link Intent & Screen Capture Protection (Android) | `android/app/src/main/java/com/jnconnect/app/MainActivity.kt` | 51 | Paystack deep links accepted any Intent action and unvalidated reference strings, while Wallet/Settings lacked `FLAG_SECURE` window protection. | Medium | Fixed | Restricted deep link handling to `Intent.ACTION_VIEW` with strict alphanumeric reference matching (`^[a-zA-Z0-9_-]{6,100}$`), and enabled `FLAG_SECURE` while `WalletScreen` or `SettingsScreen` is mounted. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Gateway Keys | `server.ts` | Paystack and VTpass secret keys are read exclusively from server `process.env`, never exposed in Web bundles or `.env.example` secrets, and Paystack webhooks use timing-safe HMAC-SHA512 verification. |
| Wallet Ledger Integrity | `firestore.rules` | Wallet balances start at ₦0.00, transactions are immutable after creation, transfers/topups require atomic ledger writes, and outgoing payments verify salted `scrypt` PIN hashes server-side against Firestore. |
| File Uploads & Media Serving | `server.ts` | Uploaded filenames are server-generated (`SAFE_MEDIA_FILENAME`), paths are confined inside `UPLOAD_DIR` via `path.resolve` prefix checks, and media deletion requires matching `authorUid` ownership in Firestore. |
| Dependencies | `package.json` | Audited via `bun audit` with zero direct high-risk runtime exposures; remaining advisories are in indirect dev/SDK sub-dependencies (`@grpc/grpc-js` inside `firebase` and `glob`/`minimatch` in ESLint/build plugins). |

---

## PoC Verification

### Live Broadcast Host Hijacking Prevention

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Resource Ownership Check on WebSocket Join |
| Impact | High |
| Affected File | `server.ts:4108` |
| Test Scenario | Sending a WebSocket `join` payload on `/ws/live` as `role: "host"` using a forged token or a second signed-in account's token against another creator's active `streamId`. |

#### How It Was Fixed
Before allowing any connection into a live room, `/ws/live` validates the Firebase ID token, fetches `liveStreams/{streamId}` from Firestore with that token, verifies `status == "live"`, and requires `hostUid === authUser.uid` whenever `role === "host"`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client opens `/ws/live` and sends `{ type: "join", streamId, role: "host", idToken }` | Enters `join` handler at `server.ts:4091` |
| 2 | `verifyFirebaseAuth(idToken)` rejects invalid tokens; for valid tokens `getFirestoreDoc("liveStreams/" + streamId)` checks `streamStatus === "live"` and `streamHostUid !== authUser.uid` (`server.ts:4102-4123`) | Rejects unowned or forged host join and closes socket |
| 3 | Client receives `{ type: "error" }` and connection closes without replacing `room.host` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only the authenticated creator whose UID matches `liveStreams/{streamId}.hostUid` can connect as host for that broadcast.

---

### Paystack Off-Origin Callback Redirect Prevention

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated External Redirect URL |
| Impact | Medium |
| Affected File | `server.ts:517` |
| Test Scenario | `POST /api/wallet/paystack/initialize` with `{ amount: 2000, idempotencyKey: "psinit_test_1", callbackUrl: "https://untrusted.example/phish" }`. |

#### How It Was Fixed
`resolveCallbackUrl` builds an allowlist of origins from `resolvePublicBaseUrl(req)` and the current request's host/protocol, and ignores any caller-supplied `callbackUrl` whose origin is not in that set.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated user posts `callbackUrl: "https://untrusted.example/phish"` to `/api/wallet/paystack/initialize` | Enters `resolveCallbackUrl` at `server.ts:2108` |
| 2 | `parsed.origin.toLowerCase()` (`https://untrusted.example`) is checked against `allowedOrigins` (`server.ts:539-542`) | Fails origin match |
| 3 | Helper discards untrusted URL and returns `${publicBase}/` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Paystack `callback_url` can never be steered to an attacker-controlled external domain.

---

### Cross-Site WebSocket Hijacking & Unauthenticated API Abuse

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin WebSocket Upgrade & Missing API Rate Limits |
| Impact | High |
| Affected File | `server.ts:4454` |
| Test Scenario | Upgrading `ws://127.0.0.1:3000/ws/live` with `Origin: https://evil.attacker`, sending traversal paths to `/api/media/..%2F..%2Fserver.ts`, and bursting requests to `/api/export/project-zip`. |

#### How It Was Fixed
The HTTP `upgrade` listener verifies browser `Origin` headers via `isAllowedWsOrigin(req)` before calling `handleUpgrade`, media routes validate `SAFE_MEDIA_FILENAME` plus `path.resolve` confinement, and sliding-window rate limiters guard wallet, upload, and export routes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Live check sent `Origin: https://evil.attacker` to `ws://127.0.0.1:3000/ws/live` | `isAllowedWsOrigin` returns `false` at `server.ts:4454` |
| 2 | Socket writes `HTTP/1.1 403 Forbidden` and destroys connection (`server.ts:4455-4456`); media traversal returns HTTP `400`; repeated export hits trigger HTTP `429` | Rejected before upgrade or filesystem access |
| 3 | Verified live against local server on port 3000 | **Handled Safely** |

#### Conclusion
**Fix Verified** - Third-party websites cannot hijack WebSocket connections, traverse media paths, or brute-force rate-limited endpoints.

---

### Cleartext Server Downgrade & Intent Input Hardening (Android)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cleartext Protocol Downgrade & Unvalidated Intent Input |
| Impact | High |
| Affected File | `android/app/src/main/java/com/jnconnect/app/data/ServerConfig.kt:18` |
| Test Scenario | Entering `http://remote-host.example:3000` in Live Server Connection settings or sending a malformed `jnconnect://paystack-callback?reference=<script>` Intent to `MainActivity`. |

#### How It Was Fixed
`ServerConfig.isTrustedServerUrl` requires `https://` for all remote hosts (permitting `http://` only for `localhost`/`127.0.0.1`/`10.0.2.2` in debug builds), and `MainActivity.handleDeepLinkIntent` requires `Intent.ACTION_VIEW` plus strict alphanumeric characters on `reference`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User or saved preference provides `http://remote-host.example:3000`, or external Intent launches `MainActivity` | Reaches `ServerConfig.setCustomBaseUrl` / `MainActivity.handleDeepLinkIntent` |
| 2 | `isTrustedServerUrl` rejects cleartext non-debug hosts and `handleDeepLinkIntent` filters non-`ACTION_VIEW` intents and invalid `reference` patterns | Blocked and cleared safely |
| 3 | App preserves HTTPS transport and only passes verified references to `viewModel.handlePaystackDeepLink` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Authentication tokens, Wallet PIN requests, and payment callbacks remain confined to trusted HTTPS hosts and validated app intents.
