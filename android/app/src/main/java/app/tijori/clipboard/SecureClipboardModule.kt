package app.tijori.clipboard

import android.app.ActivityManager
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import app.tijori.specs.NativeSecureClipboardSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.util.concurrent.TimeUnit

/**
 * Copies to the clipboard with an auto-clear timer (spec §11.2). A main-thread Handler does the
 * clear while the process lives; a WorkManager job with the same delay is the backup if the
 * process dies. Whichever runs first wins; the handler cancels the job.
 */
class SecureClipboardModule(context: ReactApplicationContext) : NativeSecureClipboardSpec(context) {

  companion object {
    const val NAME = "SecureClipboard"
    const val LABEL = "tijori"
    const val WORK_NAME = "tijori_clipboard_clear"
    private val main = Handler(Looper.getMainLooper())
    private var pending: Runnable? = null

    private fun isForeground(context: Context): Boolean {
      val info = ActivityManager.RunningAppProcessInfo()
      ActivityManager.getMyMemoryState(info)
      return info.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }

    /**
     * In the foreground (where reading is allowed) only clear our own clip: label "tijori" and the
     * timestamp we recorded. In the background Android blocks reads, so clear unconditionally.
     */
    fun clearIfOurs(context: Context, expectedTimestamp: Long) {
      val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      if (isForeground(context)) {
        val desc = cm.primaryClipDescription ?: return
        if (desc.label?.toString() != LABEL) return
        if (expectedTimestamp > 0 && desc.timestamp != expectedTimestamp) return
      }
      clear(cm)
    }

    fun clear(cm: ClipboardManager) {
      if (Build.VERSION.SDK_INT >= 28) {
        runCatching { cm.clearPrimaryClip() }
      } else {
        cm.setPrimaryClip(ClipData.newPlainText("", ""))
      }
    }
  }

  override fun getName() = NAME

  override fun copy(text: String, clearAfterSeconds: Double, sensitive: Boolean, promise: Promise) {
    val ctx = reactApplicationContext.applicationContext
    main.post {
      try {
        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = ClipData.newPlainText(LABEL, text)
        if (sensitive) {
          clip.description.extras = PersistableBundle().apply {
            if (Build.VERSION.SDK_INT >= 33) {
              putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
            } else {
              putBoolean("android.content.extra.IS_SENSITIVE", true) // honoured by some OEM keyboards
            }
          }
        }
        cm.setPrimaryClip(clip)
        val stamp = cm.primaryClipDescription?.timestamp ?: 0L
        schedule(ctx, (clearAfterSeconds * 1000).toLong().coerceAtLeast(1000L), stamp)
        promise.resolve(null)
      } catch (e: Exception) {
        promise.reject("FAILED", "Could not copy", e)
      }
    }
  }

  private fun schedule(ctx: Context, delayMs: Long, stamp: Long) {
    pending?.let { main.removeCallbacks(it) }
    val work = OneTimeWorkRequestBuilder<ClipboardClearWorker>()
      .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
      .setInputData(workDataOf("stamp" to stamp))
      .build()
    WorkManager.getInstance(ctx).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.REPLACE, work)
    val r = Runnable {
      pending = null
      WorkManager.getInstance(ctx).cancelUniqueWork(WORK_NAME)
      clearIfOurs(ctx, stamp)
    }
    pending = r
    main.postDelayed(r, delayMs)
  }

  override fun clearNow(promise: Promise) {
    val ctx = reactApplicationContext.applicationContext
    main.post {
      pending?.let { main.removeCallbacks(it) }
      pending = null
      WorkManager.getInstance(ctx).cancelUniqueWork(WORK_NAME)
      val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      val desc = cm.primaryClipDescription
      if (desc == null || desc.label?.toString() == LABEL) clear(cm)
      promise.resolve(null)
    }
  }
}

/** Backup clear when the process was killed before the handler fired. */
class ClipboardClearWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val stamp = inputData.getLong("stamp", 0L)
    Handler(Looper.getMainLooper()).post { SecureClipboardModule.clearIfOurs(applicationContext, stamp) }
    return Result.success()
  }
}
