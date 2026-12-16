package com.jnconnect.app.data

import android.content.Context
import android.net.Uri
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap

/**
 * Hydrates /api/media/<filename> videos from Firestore mediaFiles/{fileId}/chunks/{i}
 * into local app cache so Reels, Feed videos, and Stories play reliably even when the
 * HTTP media endpoint restarts, sleeps, or has not been published yet.
 */
object MediaCacheHydrator {
    private const val MEDIA_PREFIX = "/api/media/"
    private const val MAX_CACHE_BYTES = 140L * 1024L * 1024L
    private val SAFE_FILENAME_REGEX = Regex("^[a-zA-Z0-9._-]{3,160}$")
    private val inFlight = ConcurrentHashMap<String, CompletableDeferred<String?>>()

    fun isMediaApiUrl(rawUrl: String): Boolean =
        extractFilename(rawUrl) != null

    fun extractFilename(rawUrl: String): String? {
        val clean = rawUrl.trim()
        val rawName = when {
            clean.startsWith(MEDIA_PREFIX) -> clean.removePrefix(MEDIA_PREFIX)
            clean.contains(MEDIA_PREFIX) -> clean.substringAfter(MEDIA_PREFIX)
            else -> return null
        }.substringBefore('?').substringBefore('#')
        if (!SAFE_FILENAME_REGEX.matches(rawName) || rawName.contains("..")) return null
        return rawName
    }

    fun filenameToFileId(filename: String): String =
        filename.replace(Regex("[^a-zA-Z0-9_-]"), "_").take(128)

    fun getExistingCachedUri(context: Context, rawUrl: String): String? {
        val filename = extractFilename(rawUrl) ?: return null
        val file = File(cacheDir(context), filename)
        return if (file.exists() && file.length() > 0L) {
            Uri.fromFile(file).toString()
        } else {
            null
        }
    }

    fun deleteCachedFile(context: Context, rawUrl: String) {
        val filename = extractFilename(rawUrl) ?: return
        runCatching {
            val file = File(cacheDir(context), filename)
            if (file.exists()) {
                file.delete()
            }
        }
    }

    suspend fun hydrateToLocalCache(context: Context, rawUrl: String): String? {
        val filename = extractFilename(rawUrl) ?: return null
        getExistingCachedUri(context, rawUrl)?.let { return it }

        val existingDeferred = inFlight[filename]
        if (existingDeferred != null) {
            return existingDeferred.await()
        }

        val deferred = CompletableDeferred<String?>()
        val prev = inFlight.putIfAbsent(filename, deferred)
        if (prev != null) {
            return prev.await()
        }

        try {
            val uri = withContext(Dispatchers.IO) {
                downloadChunksFromFirestore(context, filename)
            }
            deferred.complete(uri)
            return uri
        } catch (t: Throwable) {
            deferred.complete(null)
            return null
        } finally {
            inFlight.remove(filename, deferred)
        }
    }

    private suspend fun downloadChunksFromFirestore(context: Context, filename: String): String? {
        val fileId = filenameToFileId(filename)
        val db = JnFirebase.db
        val docRef = db.collection("mediaFiles").document(fileId)
        val manifest = docRef.get().await()
        if (!manifest.exists()) return null

        val chunkCount = (manifest.getLong("chunkCount") ?: 0L).toInt()
        val expectedSize = manifest.getLong("size") ?: 0L
        if (chunkCount !in 1..210 || expectedSize <= 0L) return null

        val dir = cacheDir(context)
        pruneCacheIfNeeded(dir, expectedSize)

        val targetFile = File(dir, filename)
        val tmpFile = File(dir, "$filename.tmp_${System.currentTimeMillis()}")
        var totalWritten = 0L

        try {
            FileOutputStream(tmpFile).use { fos ->
                for (start in 0 until chunkCount step 4) {
                    val end = minOf(chunkCount, start + 4)
                    val chunks = coroutineScope {
                        (start until end).map { index ->
                            async(Dispatchers.IO) {
                                var lastErr: Exception? = null
                                var bytes: ByteArray? = null
                                var missingPermanently = false
                                for (attempt in 0..2) {
                                    try {
                                        val chunkSnap = docRef.collection("chunks")
                                            .document(index.toString())
                                            .get()
                                            .await()
                                        if (!chunkSnap.exists()) {
                                            missingPermanently = true
                                            break
                                        }
                                        bytes = chunkSnap.getBlob("data")?.toBytes()
                                        if (bytes == null) {
                                            missingPermanently = true
                                        }
                                        break
                                    } catch (e: Exception) {
                                        lastErr = e
                                        if (attempt < 2) delay(300L * (attempt + 1))
                                    }
                                }
                                if (missingPermanently) {
                                    throw IllegalStateException("Missing media chunk $index")
                                }
                                bytes ?: throw (lastErr ?: IllegalStateException("Missing media chunk $index"))
                            }
                        }.awaitAll()
                    }
                    for (bytes in chunks) {
                        fos.write(bytes)
                        totalWritten += bytes.size
                    }
                }
                fos.fd.sync()
            }

            if (totalWritten <= 0L) {
                tmpFile.delete()
                return null
            }
            if (targetFile.exists()) {
                targetFile.delete()
            }
            if (!tmpFile.renameTo(targetFile)) {
                tmpFile.copyTo(targetFile, overwrite = true)
                tmpFile.delete()
            }
            return Uri.fromFile(targetFile).toString()
        } catch (e: Exception) {
            tmpFile.delete()
            return null
        }
    }

    private fun cacheDir(context: Context): File {
        val dir = File(context.cacheDir, "jn_media")
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }

    private fun pruneCacheIfNeeded(dir: File, incomingBytes: Long) {
        val files = dir.listFiles()?.filter { it.isFile && !it.name.contains(".tmp_") } ?: return
        var total = files.sumOf { it.length() }
        if (total + incomingBytes <= MAX_CACHE_BYTES) return
        val oldestFirst = files.sortedBy { it.lastModified() }
        for (f in oldestFirst) {
            if (total + incomingBytes <= MAX_CACHE_BYTES) break
            val len = f.length()
            if (f.delete()) {
                total -= len
            }
        }
    }
}
