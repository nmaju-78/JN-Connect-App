package com.jnconnect.app.util

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Pure-Kotlin RFC 7914 scrypt implementation (N=16384, r=8, p=1, dkLen=64)
 * matching Node.js crypto.scryptSync(pin, salt, 64) byte-for-byte.
 * Allows the APK to verify and store salted scrypt Wallet PIN hashes
 * directly with Firestore userSettings/{uid} even if the HTTP API is unreachable.
 */
object ScryptPin {
    private const val COST_N = 16384
    private const val BLOCK_R = 8
    private const val DK_LEN = 64
    private val HASH_REGEX = Regex("^scrypt\\$[a-f0-9]{32}\\$[a-f0-9]{128}$")
    private val random = SecureRandom()

    fun isValidStoredHash(storedHash: String?): Boolean =
        !storedHash.isNullOrBlank() && HASH_REGEX.matches(storedHash.trim())

    fun hash(pin: String): String {
        require(Validation.PIN_REGEX.matches(pin)) { "Wallet PIN must be exactly 4 numeric digits." }
        val saltBytes = ByteArray(16)
        random.nextBytes(saltBytes)
        val saltHex = saltBytes.toHex()
        val derived = deriveScrypt(pin, saltHex)
        return "scrypt$$saltHex$${derived.toHex()}"
    }

    fun verify(pin: String, storedHash: String?): Boolean {
        if (!Validation.PIN_REGEX.matches(pin) || !isValidStoredHash(storedHash)) {
            return false
        }
        val parts = storedHash!!.trim().split('$')
        if (parts.size != 3) return false
        val saltHex = parts[1]
        val expectedHex = parts[2]
        val derived = deriveScrypt(pin, saltHex)
        val expected = hexToBytes(expectedHex) ?: return false
        return MessageDigest.isEqual(derived, expected)
    }

    internal fun deriveScrypt(pin: String, salt: String): ByteArray {
        val pwBytes = pin.toByteArray(Charsets.UTF_8)
        val saltBytes = salt.toByteArray(Charsets.UTF_8)

        val bInitial = pbkdf2HmacSha256SingleIter(pwBytes, saltBytes, 128 * BLOCK_R)
        val wordsPerBlock = 32 * BLOCK_R // 256 ints for r = 8
        val x = IntArray(wordsPerBlock)
        val y = IntArray(wordsPerBlock)
        for (i in 0 until wordsPerBlock) {
            x[i] = readInt32LE(bInitial, i * 4)
        }

        val v = IntArray(COST_N * wordsPerBlock)
        for (i in 0 until COST_N) {
            System.arraycopy(x, 0, v, i * wordsPerBlock, wordsPerBlock)
            blockMix(x, y, BLOCK_R)
        }

        val lastSubBlockOffset = (2 * BLOCK_R - 1) * 16
        for (i in 0 until COST_N) {
            val j = x[lastSubBlockOffset] and (COST_N - 1)
            val vBase = j * wordsPerBlock
            for (k in 0 until wordsPerBlock) {
                x[k] = x[k] xor v[vBase + k]
            }
            blockMix(x, y, BLOCK_R)
        }

        val bFinal = ByteArray(128 * BLOCK_R)
        for (i in 0 until wordsPerBlock) {
            writeInt32LE(bFinal, i * 4, x[i])
        }
        return pbkdf2HmacSha256SingleIter(pwBytes, bFinal, DK_LEN)
    }

    private fun pbkdf2HmacSha256SingleIter(key: ByteArray, salt: ByteArray, dkLen: Int): ByteArray {
        val blockCount = (dkLen + 31) / 32
        val out = ByteArray(blockCount * 32)
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        val input = ByteArray(salt.size + 4)
        System.arraycopy(salt, 0, input, 0, salt.size)

        for (block in 1..blockCount) {
            input[salt.size] = ((block ushr 24) and 0xFF).toByte()
            input[salt.size + 1] = ((block ushr 16) and 0xFF).toByte()
            input[salt.size + 2] = ((block ushr 8) and 0xFF).toByte()
            input[salt.size + 3] = (block and 0xFF).toByte()
            val digest = mac.doFinal(input)
            System.arraycopy(digest, 0, out, (block - 1) * 32, 32)
        }
        return out.copyOf(dkLen)
    }

    private fun blockMix(b: IntArray, y: IntArray, r: Int) {
        val x = IntArray(16)
        val lastOffset = (2 * r - 1) * 16
        System.arraycopy(b, lastOffset, x, 0, 16)

        for (i in 0 until (2 * r)) {
            val bOffset = i * 16
            for (k in 0 until 16) {
                x[k] = x[k] xor b[bOffset + k]
            }
            salsa20_8(x)
            val dstOffset = (if ((i and 1) == 0) (i ushr 1) else (r + (i ushr 1))) * 16
            System.arraycopy(x, 0, y, dstOffset, 16)
        }
        System.arraycopy(y, 0, b, 0, b.size)
    }

    private fun rotl(a: Int, b: Int): Int = (a shl b) or (a ushr (32 - b))

    private fun salsa20_8(b: IntArray) {
        val x = b.copyOf()
        var i = 0
        while (i < 8) {
            x[4] = x[4] xor rotl(x[0] + x[12], 7)
            x[8] = x[8] xor rotl(x[4] + x[0], 9)
            x[12] = x[12] xor rotl(x[8] + x[4], 13)
            x[0] = x[0] xor rotl(x[12] + x[8], 18)

            x[9] = x[9] xor rotl(x[5] + x[1], 7)
            x[13] = x[13] xor rotl(x[9] + x[5], 9)
            x[1] = x[1] xor rotl(x[13] + x[9], 13)
            x[5] = x[5] xor rotl(x[1] + x[13], 18)

            x[14] = x[14] xor rotl(x[10] + x[6], 7)
            x[2] = x[2] xor rotl(x[14] + x[10], 9)
            x[6] = x[6] xor rotl(x[2] + x[14], 13)
            x[10] = x[10] xor rotl(x[6] + x[2], 18)

            x[3] = x[3] xor rotl(x[15] + x[11], 7)
            x[7] = x[7] xor rotl(x[3] + x[15], 9)
            x[11] = x[11] xor rotl(x[7] + x[3], 13)
            x[15] = x[15] xor rotl(x[11] + x[7], 18)

            x[1] = x[1] xor rotl(x[0] + x[3], 7)
            x[2] = x[2] xor rotl(x[1] + x[0], 9)
            x[3] = x[3] xor rotl(x[2] + x[1], 13)
            x[0] = x[0] xor rotl(x[3] + x[2], 18)

            x[6] = x[6] xor rotl(x[5] + x[4], 7)
            x[7] = x[7] xor rotl(x[6] + x[5], 9)
            x[4] = x[4] xor rotl(x[7] + x[6], 13)
            x[5] = x[5] xor rotl(x[4] + x[7], 18)

            x[11] = x[11] xor rotl(x[10] + x[9], 7)
            x[8] = x[8] xor rotl(x[11] + x[10], 9)
            x[9] = x[9] xor rotl(x[8] + x[11], 13)
            x[10] = x[10] xor rotl(x[9] + x[8], 18)

            x[12] = x[12] xor rotl(x[15] + x[14], 7)
            x[13] = x[13] xor rotl(x[12] + x[15], 9)
            x[14] = x[14] xor rotl(x[13] + x[12], 13)
            x[15] = x[15] xor rotl(x[14] + x[13], 18)
            i += 2
        }
        for (k in 0 until 16) {
            b[k] = b[k] + x[k]
        }
    }

    private fun readInt32LE(src: ByteArray, offset: Int): Int =
        (src[offset].toInt() and 0xFF) or
            ((src[offset + 1].toInt() and 0xFF) shl 8) or
            ((src[offset + 2].toInt() and 0xFF) shl 16) or
            ((src[offset + 3].toInt() and 0xFF) shl 24)

    private fun writeInt32LE(dst: ByteArray, offset: Int, value: Int) {
        dst[offset] = (value and 0xFF).toByte()
        dst[offset + 1] = ((value ushr 8) and 0xFF).toByte()
        dst[offset + 2] = ((value ushr 16) and 0xFF).toByte()
        dst[offset + 3] = ((value ushr 24) and 0xFF).toByte()
    }

    private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }

    private fun hexToBytes(hex: String): ByteArray? {
        if (hex.length % 2 != 0) return null
        val out = ByteArray(hex.length / 2)
        for (i in out.indices) {
            val hi = Character.digit(hex[i * 2], 16)
            val lo = Character.digit(hex[i * 2 + 1], 16)
            if (hi < 0 || lo < 0) return null
            out[i] = ((hi shl 4) or lo).toByte()
        }
        return out
    }
}
