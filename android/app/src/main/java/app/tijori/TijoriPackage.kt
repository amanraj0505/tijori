package app.tijori

import app.tijori.clipboard.SecureClipboardModule
import app.tijori.files.SafDocumentsModule
import app.tijori.files.VaultFilesModule
import app.tijori.integrity.DeviceIntegrityModule
import app.tijori.keystore.VaultKeystoreModule
import app.tijori.scanner.CardScannerModule
import app.tijori.screen.ScreenSecurityModule
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Registers every Tijori TurboModule. */
class TijoriPackage : BaseReactPackage() {
  private val names = listOf(
    VaultKeystoreModule.NAME,
    SecureClipboardModule.NAME,
    ScreenSecurityModule.NAME,
    SafDocumentsModule.NAME,
    DeviceIntegrityModule.NAME,
    VaultFilesModule.NAME,
    CardScannerModule.NAME,
  )

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    when (name) {
      VaultKeystoreModule.NAME -> VaultKeystoreModule(reactContext)
      SecureClipboardModule.NAME -> SecureClipboardModule(reactContext)
      ScreenSecurityModule.NAME -> ScreenSecurityModule(reactContext)
      SafDocumentsModule.NAME -> SafDocumentsModule(reactContext)
      DeviceIntegrityModule.NAME -> DeviceIntegrityModule(reactContext)
      VaultFilesModule.NAME -> VaultFilesModule(reactContext)
      CardScannerModule.NAME -> CardScannerModule(reactContext)
      else -> null
    }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    names.associateWith { n ->
      ReactModuleInfo(
        name = n,
        className = n,
        canOverrideExistingModule = false,
        needsEagerInit = n == ScreenSecurityModule.NAME, // starts the screen-off receiver early
        isCxxModule = false,
        isTurboModule = true,
      )
    }
  }
}
