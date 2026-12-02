package app.tijori

import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun getMainComponentName(): String = "Tijori"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  companion object {
    /** Debug-only: the screenshot switch, so the card scanner screen follows it too. */
    @Volatile var devInsecure = false
      private set
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    installSplashScreen() // must run before super.onCreate
    // FLAG_SECURE at all times: no screenshots, screen recording or recents thumbnails (spec §7.6).
    // Debug-only dev toggle (spec §17): `adb shell am start -n app.tijori/.MainActivity --ez tijori_insecure true`
    // lets screenshots work for UI checks. BuildConfig.DEBUG is a constant false in release, so R8 removes it.
    val insecureForDev = BuildConfig.DEBUG && intent?.getBooleanExtra("tijori_insecure", false) == true
    devInsecure = insecureForDev
    if (!insecureForDev) {
      window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
      if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
    }
    // null: never restore fragments/state (react-native-screens requirement, and nothing to restore).
    super.onCreate(null)
  }
}
