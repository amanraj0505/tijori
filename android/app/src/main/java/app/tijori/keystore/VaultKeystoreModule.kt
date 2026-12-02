package app.tijori.keystore

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import app.tijori.specs.NativeVaultKeystoreSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import java.security.KeyStore
import java.util.Arrays
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Biometric-bound AES-256-GCM key in the Android Keystore (spec §11.1). The key can only be used
 * inside a BiometricPrompt (BIOMETRIC_STRONG, per use) and is invalidated by new enrollments.
 */
class VaultKeystoreModule(context: ReactApplicationContext) : NativeVaultKeystoreSpec(context) {

  companion object {
    const val NAME = "VaultKeystore"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
  }

  override fun getName() = NAME

  private fun keyStore(): KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

  override fun getBiometricStatus(promise: Promise) {
    val status = when (BiometricManager.from(reactApplicationContext).canAuthenticate(BIOMETRIC_STRONG)) {
      BiometricManager.BIOMETRIC_SUCCESS -> "available"
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none_enrolled"
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "no_hardware"
      else -> "unavailable"
    }
    promise.resolve(status)
  }

  private fun spec(alias: String, strongBox: Boolean): KeyGenParameterSpec {
    val b = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setUserAuthenticationRequired(true)
      .setInvalidatedByBiometricEnrollment(true)
      .setRandomizedEncryptionRequired(true)
    if (Build.VERSION.SDK_INT >= 30) {
      b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
    } else {
      @Suppress("DEPRECATION")
      b.setUserAuthenticationValidityDurationSeconds(-1)
    }
    if (strongBox) b.setIsStrongBoxBacked(true)
    return b.build()
  }

  override fun createKey(alias: String, promise: Promise) {
    try {
      runCatching { keyStore().deleteEntry(alias) }
      val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
      var strongBox = false
      if (Build.VERSION.SDK_INT >= 28) {
        try {
          gen.init(spec(alias, true))
          gen.generateKey()
          strongBox = true
        } catch (e: StrongBoxUnavailableException) {
          strongBox = false
        } catch (e: Exception) {
          // Some devices throw ProviderException instead of StrongBoxUnavailableException.
          strongBox = false
        }
      }
      if (!strongBox) {
        gen.init(spec(alias, false))
        gen.generateKey()
      }
      promise.resolve(Arguments.createMap().apply { putBoolean("strongBox", strongBox) })
    } catch (e: Exception) {
      promise.reject("FAILED", "Could not create the biometric key", e)
    }
  }

  override fun deleteKey(alias: String, promise: Promise) {
    try {
      keyStore().deleteEntry(alias)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", "Could not delete the biometric key", e)
    }
  }

  private fun loadKey(alias: String): SecretKey? = keyStore().getKey(alias, null) as? SecretKey

  override fun encrypt(alias: String, plaintextB64: String, prompt: ReadableMap, promise: Promise) {
    val cipher = try {
      val key = loadKey(alias) ?: return promise.reject("KEY_INVALIDATED", "Biometric key missing")
      Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key) }
    } catch (e: KeyPermanentlyInvalidatedException) {
      return promise.reject("KEY_INVALIDATED", "Biometric key invalidated", e)
    } catch (e: Exception) {
      return promise.reject("FAILED", "Could not start encryption", e)
    }
    authenticate(cipher, prompt, promise) { c ->
      val plain = Base64.decode(plaintextB64, Base64.NO_WRAP)
      try {
        val ct = c.doFinal(plain)
        Arguments.createMap().apply {
          putString("ivB64", Base64.encodeToString(c.iv, Base64.NO_WRAP))
          putString("ciphertextB64", Base64.encodeToString(ct, Base64.NO_WRAP))
        }
      } finally {
        Arrays.fill(plain, 0)
      }
    }
  }

  override fun decrypt(alias: String, ivB64: String, ciphertextB64: String, prompt: ReadableMap, promise: Promise) {
    val cipher = try {
      val key = loadKey(alias) ?: return promise.reject("KEY_INVALIDATED", "Biometric key missing")
      val iv = Base64.decode(ivB64, Base64.NO_WRAP)
      Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv)) }
    } catch (e: KeyPermanentlyInvalidatedException) {
      return promise.reject("KEY_INVALIDATED", "Biometric key invalidated", e)
    } catch (e: Exception) {
      return promise.reject("FAILED", "Could not start decryption", e)
    }
    authenticate(cipher, prompt, promise) { c ->
      val plain = c.doFinal(Base64.decode(ciphertextB64, Base64.NO_WRAP))
      try {
        Base64.encodeToString(plain, Base64.NO_WRAP)
      } finally {
        Arrays.fill(plain, 0)
      }
    }
  }

  // ---- device-bound key for PIN quick unlock (no user auth; PIN is verified by Argon2 in JS) ----

  private fun deviceSpec(alias: String, strongBox: Boolean): KeyGenParameterSpec {
    val b = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setRandomizedEncryptionRequired(true)
      .setUnlockedDeviceRequired(true)
    if (strongBox) b.setIsStrongBoxBacked(true)
    return b.build()
  }

  override fun createDeviceKey(alias: String, promise: Promise) {
    try {
      runCatching { keyStore().deleteEntry(alias) }
      val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
      var strongBox = false
      try {
        gen.init(deviceSpec(alias, true))
        gen.generateKey()
        strongBox = true
      } catch (e: Exception) {
        strongBox = false
      }
      if (!strongBox) {
        gen.init(deviceSpec(alias, false))
        gen.generateKey()
      }
      promise.resolve(Arguments.createMap().apply { putBoolean("strongBox", strongBox) })
    } catch (e: Exception) {
      promise.reject("FAILED", "Could not create the device key", e)
    }
  }

  override fun deviceEncrypt(alias: String, plaintextB64: String, promise: Promise) {
    val plain = Base64.decode(plaintextB64, Base64.NO_WRAP)
    try {
      val key = loadKey(alias) ?: return promise.reject("KEY_INVALIDATED", "Device key missing")
      val c = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key) }
      val ct = c.doFinal(plain)
      promise.resolve(Arguments.createMap().apply {
        putString("ivB64", Base64.encodeToString(c.iv, Base64.NO_WRAP))
        putString("ciphertextB64", Base64.encodeToString(ct, Base64.NO_WRAP))
      })
    } catch (e: KeyPermanentlyInvalidatedException) {
      promise.reject("KEY_INVALIDATED", "Device key invalidated", e)
    } catch (e: Exception) {
      promise.reject("FAILED", "Device key encryption failed", e)
    } finally {
      Arrays.fill(plain, 0)
    }
  }

  override fun deviceDecrypt(alias: String, ivB64: String, ciphertextB64: String, promise: Promise) {
    try {
      val key = loadKey(alias) ?: return promise.reject("KEY_INVALIDATED", "Device key missing")
      val c = Cipher.getInstance(TRANSFORMATION).apply {
        init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, Base64.decode(ivB64, Base64.NO_WRAP)))
      }
      val plain = c.doFinal(Base64.decode(ciphertextB64, Base64.NO_WRAP))
      try {
        promise.resolve(Base64.encodeToString(plain, Base64.NO_WRAP))
      } finally {
        Arrays.fill(plain, 0)
      }
    } catch (e: KeyPermanentlyInvalidatedException) {
      promise.reject("KEY_INVALIDATED", "Device key invalidated", e)
    } catch (e: Exception) {
      promise.reject("FAILED", "Device key decryption failed", e)
    }
  }

  private fun authenticate(cipher: Cipher, prompt: ReadableMap, promise: Promise, onSuccess: (Cipher) -> Any) {
    val activity = reactApplicationContext.currentActivity as? FragmentActivity
      ?: return promise.reject("NO_ACTIVITY", "No foreground activity")
    if (BiometricManager.from(reactApplicationContext).canAuthenticate(BIOMETRIC_STRONG) != BiometricManager.BIOMETRIC_SUCCESS) {
      return promise.reject("NOT_AVAILABLE", "Strong biometrics are not available")
    }
    val info = BiometricPrompt.PromptInfo.Builder()
      .setTitle(prompt.getString("title") ?: "Unlock Tijori")
      .apply { prompt.getString("subtitle")?.let { setSubtitle(it) } }
      .setNegativeButtonText(prompt.getString("negative") ?: "Use master password")
      .setAllowedAuthenticators(BIOMETRIC_STRONG)
      .setConfirmationRequired(false)
      .build()
    activity.runOnUiThread {
      var settled = false
      val callback = object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          if (settled) return
          settled = true
          val c = result.cryptoObject?.cipher
            ?: return promise.reject("FAILED", "No cipher after authentication")
          try {
            promise.resolve(onSuccess(c))
          } catch (e: KeyPermanentlyInvalidatedException) {
            promise.reject("KEY_INVALIDATED", "Biometric key invalidated", e)
          } catch (e: Exception) {
            promise.reject("FAILED", "Keystore operation failed", e)
          }
        }

        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
          if (settled) return
          settled = true
          val code = when (errorCode) {
            BiometricPrompt.ERROR_USER_CANCELED, BiometricPrompt.ERROR_NEGATIVE_BUTTON, BiometricPrompt.ERROR_CANCELED -> "CANCELLED"
            BiometricPrompt.ERROR_LOCKOUT -> "LOCKOUT"
            BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "LOCKOUT_PERMANENT"
            BiometricPrompt.ERROR_HW_NOT_PRESENT, BiometricPrompt.ERROR_HW_UNAVAILABLE,
            BiometricPrompt.ERROR_NO_BIOMETRICS -> "NOT_AVAILABLE"
            else -> "FAILED"
          }
          promise.reject(code, errString.toString())
        }
        // onAuthenticationFailed = one non-matching finger; the prompt stays open and retries.
      }
      try {
        BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
          .authenticate(info, BiometricPrompt.CryptoObject(cipher))
      } catch (e: Exception) {
        if (!settled) {
          settled = true
          promise.reject("FAILED", "Could not show the biometric prompt", e)
        }
      }
    }
  }
}
