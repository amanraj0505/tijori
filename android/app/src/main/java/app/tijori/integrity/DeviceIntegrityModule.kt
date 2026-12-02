package app.tijori.integrity

import android.content.pm.PackageManager
import android.os.Build
import android.os.Debug
import android.provider.Settings
import app.tijori.specs.NativeDeviceIntegritySpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.io.File

/** Boot count (for the password re-auth policy) and root heuristics (warning only). */
class DeviceIntegrityModule(context: ReactApplicationContext) : NativeDeviceIntegritySpec(context) {

  companion object {
    const val NAME = "DeviceIntegrity"
    private val SU_PATHS = listOf(
      "/system/bin/su", "/system/xbin/su", "/sbin/su", "/system/su", "/system/bin/.ext/su",
      "/system/usr/we-need-root/su", "/data/local/su", "/data/local/bin/su", "/data/local/xbin/su",
      "/su/bin/su", "/system/app/Superuser.apk", "/system/sd/xbin/su", "/system/bin/failsafe/su",
    )
    private val ROOT_PACKAGES = listOf(
      "com.topjohnwu.magisk", "io.github.vvb2060.magisk", "eu.chainfire.supersu",
      "com.noshufou.android.su", "com.koushikdutta.superuser", "com.thirdparty.superuser",
      "com.yellowes.su", "me.weishu.kernelsu", "com.kingroot.kinguser", "me.bmax.apatch",
    )
  }

  override fun getName() = NAME

  override fun getBootCount(promise: Promise) {
    val n = try {
      Settings.Global.getInt(reactApplicationContext.contentResolver, Settings.Global.BOOT_COUNT)
    } catch (e: Settings.SettingNotFoundException) {
      -1
    }
    promise.resolve(n.toDouble())
  }

  override fun isCompromised(promise: Promise) {
    val pm = reactApplicationContext.packageManager
    val rootedByFile = SU_PATHS.any { runCatching { File(it).exists() }.getOrDefault(false) }
    val testKeys = Build.TAGS?.contains("test-keys") == true
    val rootPkg = ROOT_PACKAGES.any {
      try {
        pm.getPackageInfo(it, 0); true
      } catch (e: PackageManager.NameNotFoundException) {
        false
      }
    }
    val emulator = Build.FINGERPRINT.startsWith("generic") || Build.FINGERPRINT.contains("emulator") ||
      Build.MODEL.contains("google_sdk") || Build.MODEL.contains("Emulator") ||
      Build.MODEL.contains("Android SDK built for") || Build.HARDWARE.contains("goldfish") ||
      Build.HARDWARE.contains("ranchu") || Build.PRODUCT.contains("sdk")
    promise.resolve(Arguments.createMap().apply {
      putBoolean("rooted", rootedByFile || testKeys || rootPkg)
      putBoolean("debuggerAttached", Debug.isDebuggerConnected())
      putBoolean("emulator", emulator)
    })
  }
}
