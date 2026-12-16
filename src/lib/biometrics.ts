export interface EnrolledBiometricInfo {
  biometricCredentialId: string;
  biometricPublicKey: string;
  biometricType: 'webauthn';
  biometricLabel: string;
  biometricEnrolledAt: string;
}

function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array {
  const norm = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (norm.length % 4)) % 4;
  const padded = norm + '='.repeat(padLen);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function mapBiometricError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message || '';
  if (
    err.name === 'NotAllowedError' ||
    err.name === 'SecurityError' ||
    /publickey-credentials|permissions policy|not enabled in this document/i.test(msg)
  ) {
    if (/permissions policy|not enabled in this document/i.test(msg)) {
      return 'Fingerprint / Face ID passkeys cannot run inside this embedded preview frame. Open JN CONNECT directly in Chrome, Safari, or the Android APK, or use your 4-digit Wallet PIN here.';
    }
    return 'Fingerprint / Face ID prompt was cancelled or timed out. Try again or use your 4-digit Wallet PIN.';
  }
  if (err.name === 'NotSupportedError') {
    return 'This device or browser does not support platform Fingerprint / Face ID passkeys.';
  }
  if (err.name === 'InvalidStateError') {
    return 'A passkey is already registered for this device. Try unlocking with it or re-enrolling.';
  }
  return msg || fallback;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials && typeof window.PublicKeyCredential !== 'undefined')
  );
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function enrollWebAuthnBiometric(
  uid: string,
  handle: string,
  displayName: string,
  idToken: string,
  pin?: string
): Promise<EnrolledBiometricInfo> {
  if (!isWebAuthnSupported()) {
    throw new Error('Fingerprint / Face ID passkeys require a modern HTTPS browser or the JN CONNECT APK.');
  }
  const available = await isPlatformBiometricAvailable();
  if (!available) {
    throw new Error(
      'No built-in Fingerprint, Face ID, or Touch ID sensor was detected on this browser/device.'
    );
  }

  const chResp = await fetch('/api/wallet/biometric/challenge', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Firebase-Auth': idToken,
    },
    body: JSON.stringify({ purpose: 'register' }),
  });
  const chData = (await chResp.json().catch(() => ({}))) as {
    challenge?: string;
    rpId?: string;
    error?: string;
  };
  if (!chResp.ok || !chData.challenge) {
    throw new Error(chData.error || 'Could not start biometric registration.');
  }

  let credential: Credential | null = null;
  try {
    const userIdBytes = new TextEncoder().encode(uid.slice(0, 64));
    const challengeBytes = base64UrlToUint8Array(chData.challenge);
    credential = await navigator.credentials.create({
      publicKey: {
        rp: {
          name: 'JN CONNECT Wallet',
          id: chData.rpId || window.location.hostname,
        },
        user: {
          id: userIdBytes,
          name: handle || uid,
          displayName: displayName || handle || 'JN CONNECT Member',
        },
        challenge: challengeBytes.buffer as ArrayBuffer,
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    });
  } catch (err) {
    throw new Error(mapBiometricError(err, 'Unable to enroll Fingerprint / Face ID on this device.'));
  }

  if (!credential || credential.type !== 'public-key') {
    throw new Error('Could not create platform passkey credential.');
  }

  const pkCred = credential as PublicKeyCredential;
  const response = pkCred.response as AuthenticatorAttestationResponse & {
    getPublicKey?: () => ArrayBuffer | null;
  };
  const spkiBuf = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
  if (!spkiBuf) {
    throw new Error(
      'This browser version does not expose ES256 SPKI passkey extraction. Use Chrome/Safari latest or your 4-digit Wallet PIN.'
    );
  }

  const credentialId = bufferToBase64Url(pkCred.rawId);
  const publicKey = bufferToBase64Url(spkiBuf);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const biometricLabel = /iPhone|iPad|Macintosh/i.test(ua)
    ? 'Face ID / Touch ID Passkey'
    : /Android/i.test(ua)
    ? 'Android Biometric Passkey'
    : 'Windows Hello / Device Passkey';

  const regResp = await fetch('/api/wallet/biometric/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Firebase-Auth': idToken,
    },
    body: JSON.stringify({
      credentialId,
      publicKey,
      biometricType: 'webauthn',
      biometricLabel,
      pin: pin?.trim() || undefined,
    }),
  });
  const regData = (await regResp.json().catch(() => ({}))) as Partial<EnrolledBiometricInfo> & {
    error?: string;
  };
  if (!regResp.ok || !regData.biometricCredentialId || !regData.biometricPublicKey) {
    throw new Error(regData.error || 'Server rejected biometric registration.');
  }

  return {
    biometricCredentialId: regData.biometricCredentialId,
    biometricPublicKey: regData.biometricPublicKey,
    biometricType: 'webauthn',
    biometricLabel: regData.biometricLabel || biometricLabel,
    biometricEnrolledAt: regData.biometricEnrolledAt || new Date().toISOString(),
  };
}

export async function verifyWebAuthnBiometric(
  credentialId: string,
  idToken: string
): Promise<string> {
  if (!credentialId) {
    throw new Error('Fingerprint / Face ID is not enabled on this wallet yet.');
  }
  if (!isWebAuthnSupported()) {
    throw new Error('Fingerprint / Face ID is unavailable in this browser. Use your 4-digit PIN.');
  }

  const chResp = await fetch('/api/wallet/biometric/challenge', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Firebase-Auth': idToken,
    },
    body: JSON.stringify({ purpose: 'verify' }),
  });
  const chData = (await chResp.json().catch(() => ({}))) as {
    challenge?: string;
    rpId?: string;
    error?: string;
  };
  if (!chResp.ok || !chData.challenge) {
    throw new Error(chData.error || 'Unable to start Fingerprint / Face ID verification.');
  }

  let assertion: Credential | null = null;
  try {
    const challengeBytes = base64UrlToUint8Array(chData.challenge);
    const allowId = base64UrlToUint8Array(credentialId);
    assertion = await navigator.credentials.get({
      publicKey: {
        challenge: challengeBytes.buffer as ArrayBuffer,
        rpId: chData.rpId || window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: allowId.buffer as ArrayBuffer,
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
  } catch (err) {
    throw new Error(mapBiometricError(err, 'Fingerprint / Face ID verification failed.'));
  }

  if (!assertion || assertion.type !== 'public-key') {
    throw new Error('No biometric assertion was returned by your device.');
  }

  const pkAssertion = assertion as PublicKeyCredential;
  const authResponse = pkAssertion.response as AuthenticatorAssertionResponse;

  const verifyResp = await fetch('/api/wallet/biometric/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Firebase-Auth': idToken,
    },
    body: JSON.stringify({
      credentialId: bufferToBase64Url(pkAssertion.rawId),
      authenticatorData: bufferToBase64Url(authResponse.authenticatorData),
      clientDataJSON: bufferToBase64Url(authResponse.clientDataJSON),
      signature: bufferToBase64Url(authResponse.signature),
    }),
  });
  const verifyData = (await verifyResp.json().catch(() => ({}))) as {
    ok?: boolean;
    biometricToken?: string;
    error?: string;
  };
  if (!verifyResp.ok || !verifyData.biometricToken) {
    throw new Error(verifyData.error || 'Server rejected Fingerprint / Face ID verification.');
  }

  return verifyData.biometricToken;
}
