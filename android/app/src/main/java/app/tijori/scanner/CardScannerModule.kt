package app.tijori.scanner

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Base64
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import app.tijori.specs.NativeCardScannerSpec
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.util.concurrent.Executors

class CardScannerModule(context: ReactApplicationContext) : NativeCardScannerSpec(context), ActivityEventListener {

  companion object {
    const val NAME = "CardScanner"
    private const val REQ_SCAN = 0x7201
    private const val REQ_PICK = 0x7202
  }

  override fun getName() = NAME

  private var pending: Promise? = null
  private var pendingPick: Promise? = null
  private val decoder = Executors.newSingleThreadExecutor()

  init {
    context.addActivityEventListener(this)
  }

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(this)
    CardScanResult.clear()
    decoder.shutdown()
    super.invalidate()
  }

  override fun getStatus(promise: Promise) {
    val has = reactApplicationContext.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
    promise.resolve(if (has) "available" else "no_camera")
  }

  override fun scan(side: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity ?: return promise.reject("NO_ACTIVITY", "No foreground activity")
    pending?.reject("CANCELLED", "Superseded")
    pending = promise
    try {
      val mode = when (side) {
        "back", "photo" -> side
        else -> "front"
      }
      val intent = Intent(activity, CardScanActivity::class.java).putExtra(CardScanActivity.EXTRA_SIDE, mode)
      activity.startActivityForResult(intent, REQ_SCAN)
    } catch (e: Exception) {
      pending = null
      promise.reject("FAILED", "Could not open the scanner", e)
    }
  }

  /**
   * System photo picker (no storage permission; the app only sees the one photo picked). The photo
   * is read in memory, turned upright, downscaled and re-encoded without its metadata.
   */
  override fun pickPhoto(promise: Promise) {
    val activity = reactApplicationContext.currentActivity ?: return promise.reject("NO_ACTIVITY", "No foreground activity")
    pendingPick?.reject("CANCELLED", "Superseded")
    pendingPick = promise
    try {
      val request = PickVisualMediaRequest.Builder().setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly).build()
      val intent = ActivityResultContracts.PickVisualMedia().createIntent(activity, request)
      activity.startActivityForResult(intent, REQ_PICK)
    } catch (e: Exception) {
      pendingPick = null
      promise.reject("FAILED", "Could not open the photo picker", e)
    }
  }

  private fun onPicked(resultCode: Int, data: Intent?) {
    val p = pendingPick ?: return
    pendingPick = null
    val uri = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      p.reject("CANCELLED", "No photo picked")
      return
    }
    val resolver = reactApplicationContext.contentResolver
    decoder.execute {
      try {
        val jpeg = PhotoEncoder.fromUri(resolver, uri)
        val b64 = Base64.encodeToString(jpeg, Base64.NO_WRAP)
        jpeg.fill(0)
        p.resolve(b64)
      } catch (e: OutOfMemoryError) {
        p.reject("FAILED", "The photo is too large")
      } catch (e: Exception) {
        p.reject("FAILED", "Could not read the photo", e)
      }
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode == REQ_PICK) return onPicked(resultCode, data)
    if (requestCode != REQ_SCAN) return
    val p = pending ?: return
    pending = null
    val result = if (resultCode == Activity.RESULT_OK) CardScanResult.take() else null
    if (result != null) {
      val jpeg = result.jpeg
      val image = if (jpeg != null) Base64.encodeToString(jpeg, Base64.NO_WRAP) else ""
      jpeg?.fill(0)
      p.resolve(Arguments.createMap().apply {
        putString("number", result.number)
        putString("expiry", result.expiry)
        putString("name", result.name)
        putString("image", image)
      })
    } else {
      CardScanResult.clear()
      p.reject(data?.getStringExtra(CardScanActivity.EXTRA_ERROR) ?: "CANCELLED", "Scan did not complete")
    }
  }

  override fun onNewIntent(intent: Intent) = Unit
}
