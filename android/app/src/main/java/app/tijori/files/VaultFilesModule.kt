package app.tijori.files

import app.tijori.BuildConfig
import app.tijori.specs.NativeVaultFilesSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.concurrent.Executors

/**
 * The vault header file (files/vault.json): atomic write = tmp → fsync → rename (spec §8.1).
 */
class VaultFilesModule(context: ReactApplicationContext) : NativeVaultFilesSpec(context) {

  companion object {
    const val NAME = "VaultFiles"
    private const val HEADER = "vault.json"
    private const val DB_NAME = "tijori.db"
  }

  override fun getName() = NAME

  private val io = Executors.newSingleThreadExecutor()
  private val filesDir get() = reactApplicationContext.filesDir

  override fun invalidate() {
    io.shutdown()
    super.invalidate()
  }

  override fun readHeader(promise: Promise) {
    io.execute {
      try {
        val f = File(filesDir, HEADER)
        promise.resolve(if (f.exists()) f.readText(Charsets.UTF_8) else null)
      } catch (e: Exception) {
        promise.reject("READ_FAILED", "Could not read the vault header", e)
      }
    }
  }

  override fun writeHeader(json: String, promise: Promise) {
    io.execute {
      try {
        val tmp = File(filesDir, "$HEADER.tmp")
        FileOutputStream(tmp).use { out ->
          out.write(json.toByteArray(Charsets.UTF_8))
          out.flush()
          out.fd.sync()
        }
        if (!tmp.renameTo(File(filesDir, HEADER))) throw IllegalStateException("rename failed")
        // fsync the directory so the rename itself is durable.
        runCatching { RandomAccessFile(filesDir, "r").use { it.fd.sync() } }
        promise.resolve(null)
      } catch (e: Exception) {
        promise.reject("WRITE_FAILED", "Could not write the vault header", e)
      }
    }
  }

  override fun deleteVault(promise: Promise) {
    io.execute {
      try {
        File(filesDir, HEADER).delete()
        File(filesDir, "$HEADER.tmp").delete()
        val db = reactApplicationContext.getDatabasePath(DB_NAME)
        listOf("", "-wal", "-shm", "-journal").forEach { File(db.path + it).delete() }
        promise.resolve(null)
      } catch (e: Exception) {
        promise.reject("FAILED", "Could not delete the vault", e)
      }
    }
  }

  override fun debugDbContains(dbName: String, needle: String, promise: Promise) {
    if (!BuildConfig.DEBUG) return promise.reject("NOT_AVAILABLE", "Debug builds only")
    io.execute {
      try {
        val bytes = reactApplicationContext.getDatabasePath(dbName).readBytes()
        val n = needle.toByteArray(Charsets.UTF_8)
        var found = false
        outer@ for (i in 0..bytes.size - n.size) {
          for (j in n.indices) if (bytes[i + j] != n[j]) continue@outer
          found = true
          break
        }
        promise.resolve(found)
      } catch (e: Exception) {
        promise.reject("READ_FAILED", "Could not read the database file", e)
      }
    }
  }

  override fun getAppVersion(promise: Promise) = promise.resolve(BuildConfig.VERSION_NAME)

  override fun isDebugBuild(promise: Promise) = promise.resolve(BuildConfig.DEBUG)
}
