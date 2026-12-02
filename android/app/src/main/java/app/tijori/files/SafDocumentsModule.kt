package app.tijori.files

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.documentfile.provider.DocumentFile
import app.tijori.specs.NativeSafDocumentsSpec
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

/**
 * Storage Access Framework pickers + stream IO (spec §11.4). No storage permissions: every file
 * is one the user picked in the system UI. IO runs on a background executor.
 */
class SafDocumentsModule(context: ReactApplicationContext) :
  NativeSafDocumentsSpec(context), ActivityEventListener {

  companion object {
    const val NAME = "SafDocuments"
    private const val REQ_CREATE = 0x7101
    private const val REQ_OPEN = 0x7102
    private const val REQ_TREE = 0x7103
  }

  override fun getName() = NAME

  private val io = Executors.newSingleThreadExecutor()
  private var pending: Promise? = null
  private var pendingCode = 0

  init {
    context.addActivityEventListener(this)
  }

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(this)
    io.shutdown()
    super.invalidate()
  }

  private fun launch(intent: Intent, code: Int, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
      ?: return promise.reject("NO_ACTIVITY", "No foreground activity")
    pending?.reject("CANCELLED", "Superseded by a new request")
    pending = promise
    pendingCode = code
    try {
      activity.startActivityForResult(intent, code)
    } catch (e: Exception) {
      pending = null
      promise.reject("NOT_AVAILABLE", "No document picker on this device", e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != pendingCode) return
    val promise = pending ?: return
    pending = null
    pendingCode = 0
    val uri = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      promise.reject("CANCELLED", "Cancelled")
      return
    }
    when (requestCode) {
      REQ_CREATE, REQ_TREE -> promise.resolve(uri.toString())
      REQ_OPEN -> io.execute {
        try {
          promise.resolve(describe(uri))
        } catch (e: Exception) {
          promise.reject("FAILED", "Could not read the file details", e)
        }
      }
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  private fun describe(uri: Uri) = Arguments.createMap().apply {
    var name = uri.lastPathSegment ?: "file"
    var size = -1.0
    reactApplicationContext.contentResolver.query(uri, null, null, null, null)?.use { c ->
      if (c.moveToFirst()) {
        val ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        val si = c.getColumnIndex(OpenableColumns.SIZE)
        if (ni >= 0) name = c.getString(ni) ?: name
        if (si >= 0 && !c.isNull(si)) size = c.getLong(si).toDouble()
      }
    }
    putString("uri", uri.toString())
    putString("name", name)
    putDouble("size", size)
  }

  override fun createDocument(suggestedName: String, mimeType: String, promise: Promise) {
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = mimeType
      putExtra(Intent.EXTRA_TITLE, suggestedName)
    }
    launch(intent, REQ_CREATE, promise)
  }

  override fun writeText(uri: String, text: String, promise: Promise) {
    io.execute {
      try {
        val out = reactApplicationContext.contentResolver.openOutputStream(Uri.parse(uri), "wt")
          ?: throw IllegalStateException("No output stream")
        out.use { it.write(text.toByteArray(Charsets.UTF_8)); it.flush() }
        promise.resolve(null)
      } catch (e: Exception) {
        promise.reject("WRITE_FAILED", "Could not write the file", e)
      }
    }
  }

  override fun openDocument(mimeTypes: ReadableArray, promise: Promise) {
    val types = (0 until mimeTypes.size()).mapNotNull { mimeTypes.getString(it) }.toTypedArray()
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = if (types.size == 1) types[0] else "*/*"
      if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types)
    }
    launch(intent, REQ_OPEN, promise)
  }

  override fun readText(uri: String, maxBytes: Double, promise: Promise) {
    io.execute {
      try {
        val limit = if (maxBytes > 0) maxBytes.toLong() else 50L * 1024 * 1024
        val input = reactApplicationContext.contentResolver.openInputStream(Uri.parse(uri))
          ?: throw IllegalStateException("No input stream")
        val buf = ByteArrayOutputStream()
        input.use {
          val chunk = ByteArray(64 * 1024)
          var total = 0L
          while (true) {
            val n = it.read(chunk)
            if (n < 0) break
            total += n
            if (total > limit) return@execute promise.reject("TOO_LARGE", "File is larger than the limit")
            buf.write(chunk, 0, n)
          }
        }
        promise.resolve(buf.toString(Charsets.UTF_8.name()))
      } catch (e: Exception) {
        promise.reject("READ_FAILED", "Could not read the file", e)
      }
    }
  }

  override fun openDocumentTree(promise: Promise) {
    launch(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), REQ_TREE, promise)
  }

  override fun listFiles(treeUri: String, extension: String, promise: Promise) {
    io.execute {
      try {
        val root = DocumentFile.fromTreeUri(reactApplicationContext, Uri.parse(treeUri))
          ?: throw IllegalStateException("Not a tree")
        val out = Arguments.createArray()
        val ext = extension.lowercase()
        fun walk(dir: DocumentFile, depth: Int) {
          for (f in dir.listFiles()) {
            if (f.isDirectory && depth < 3) walk(f, depth + 1)
            else if (f.isFile && (f.name ?: "").lowercase().endsWith(ext)) {
              out.pushMap(Arguments.createMap().apply {
                putString("uri", f.uri.toString())
                putString("name", f.name ?: "")
                putDouble("size", f.length().toDouble())
              })
            }
          }
        }
        walk(root, 0)
        promise.resolve(out)
      } catch (e: Exception) {
        promise.reject("READ_FAILED", "Could not list the folder", e)
      }
    }
  }
}
