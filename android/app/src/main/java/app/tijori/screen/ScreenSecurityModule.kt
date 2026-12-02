package app.tijori.screen

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.SystemClock
import android.view.WindowManager
import androidx.core.content.ContextCompat
import app.tijori.BuildConfig
import app.tijori.specs.NativeScreenSecuritySpec
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

/**
 * FLAG_SECURE control, boot-relative clock, screen-off events, and native timestamps for
 * auto-lock (spec §7.5, §11.3). Timestamps are recorded natively so they hold while JS is paused.
 */
class ScreenSecurityModule(context: ReactApplicationContext) :
  NativeScreenSecuritySpec(context), LifecycleEventListener {

  companion object {
    const val NAME = "ScreenSecurity"
    @Volatile private var lastBackgroundAt: Long = -1
    @Volatile private var lastScreenOffAt: Long = -1
  }

  override fun getName() = NAME

  private val receiver = object : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
      if (intent.action == Intent.ACTION_SCREEN_OFF) {
        lastScreenOffAt = SystemClock.elapsedRealtime()
        if (reactApplicationContext.hasActiveReactInstance()) {
          reactApplicationContext.emitDeviceEvent("screenOff", null)
        }
      }
    }
  }

  init {
    context.addLifecycleEventListener(this)
    // ACTION_SCREEN_OFF can only be received by a context-registered receiver. NOT_EXPORTED still
    // receives protected system broadcasts and keeps other apps from spoofing one.
    ContextCompat.registerReceiver(
      context.applicationContext, receiver, IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_NOT_EXPORTED,
    )
  }

  override fun invalidate() {
    runCatching { reactApplicationContext.applicationContext.unregisterReceiver(receiver) }
    reactApplicationContext.removeLifecycleEventListener(this)
    super.invalidate()
  }

  override fun onHostResume() = Unit
  override fun onHostPause() {
    lastBackgroundAt = SystemClock.elapsedRealtime()
  }
  override fun onHostDestroy() = Unit

  override fun setSecure(enabled: Boolean, promise: Promise) {
    // Never disabled in release builds (spec §17).
    val secure = enabled || !BuildConfig.DEBUG
    val activity = reactApplicationContext.currentActivity
      ?: return promise.reject("NO_ACTIVITY", "No foreground activity")
    activity.runOnUiThread {
      if (secure) {
        activity.window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
      promise.resolve(null)
    }
  }

  override fun getElapsedRealtime(promise: Promise) {
    promise.resolve(SystemClock.elapsedRealtime().toDouble())
  }

  override fun getLastBackgroundAt(promise: Promise) {
    promise.resolve(lastBackgroundAt.toDouble())
  }

  override fun getLastScreenOffAt(promise: Promise) {
    promise.resolve(lastScreenOffAt.toDouble())
  }

  override fun addListener(eventName: String) = Unit
  override fun removeListeners(count: Double) = Unit
}
