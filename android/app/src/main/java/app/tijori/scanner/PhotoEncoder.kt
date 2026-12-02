package app.tijori.scanner

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Photos kept in custom items (camera or gallery): upright, at most [MAX_LONG_SIDE] px on the long
 * side, re-encoded as JPEG. Re-encoding drops the original's metadata (location, camera, time).
 * Everything happens in memory; the app encrypts the result before it is stored.
 */
object PhotoEncoder {
  const val MAX_LONG_SIDE = 1600
  const val JPEG_QUALITY = 80
  /** Refuse anything bigger than this before decoding (a photo is a few MB). */
  const val MAX_INPUT_BYTES = 40 * 1024 * 1024

  /** Largest power-of-two subsample that keeps the long side at or above [maxLong]. */
  fun sampleSize(w: Int, h: Int, maxLong: Int = MAX_LONG_SIDE): Int {
    var s = 1
    val long = max(w, h)
    while (long / (s * 2) >= maxLong) s *= 2
    return s
  }

  /** Output size: scaled down (never up) so the long side is at most [maxLong]. */
  fun targetSize(w: Int, h: Int, maxLong: Int = MAX_LONG_SIDE): Pair<Int, Int> {
    val long = max(w, h)
    if (long <= maxLong || long <= 0) return w to h
    val k = maxLong.toFloat() / long
    return (w * k).roundToInt().coerceAtLeast(1) to (h * k).roundToInt().coerceAtLeast(1)
  }

  /** Scales down if needed and encodes. Recycles [b] when a scaled copy was made. */
  fun encode(b: Bitmap): ByteArray {
    val (tw, th) = targetSize(b.width, b.height)
    val scaled = if (tw != b.width || th != b.height) Bitmap.createScaledBitmap(b, tw, th, true) else b
    val out = ByteArrayOutputStream().use { o ->
      scaled.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, o)
      o.toByteArray()
    }
    if (scaled !== b) scaled.recycle()
    return out
  }

  /** Reads a picked image (content:// from the photo picker), applies EXIF orientation, encodes. */
  fun fromUri(resolver: ContentResolver, uri: Uri): ByteArray {
    val bytes = resolver.openInputStream(uri)?.use { input ->
      val buf = ByteArrayOutputStream()
      val chunk = ByteArray(64 * 1024)
      var total = 0
      while (true) {
        val n = input.read(chunk)
        if (n < 0) break
        total += n
        if (total > MAX_INPUT_BYTES) throw IOException("Image too large")
        buf.write(chunk, 0, n)
      }
      chunk.fill(0)
      buf.toByteArray()
    } ?: throw IOException("Could not open the image")
    try {
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Not an image")
      val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight) }
      val raw = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts) ?: throw IOException("Not an image")
      val orientation = runCatching {
        ExifInterface(ByteArrayInputStream(bytes)).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
      }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
      val upright = applyOrientation(raw, orientation)
      try {
        return encode(upright)
      } finally {
        upright.recycle()
      }
    } finally {
      bytes.fill(0)
    }
  }

  private fun applyOrientation(b: Bitmap, orientation: Int): Bitmap {
    val m = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> m.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> m.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> m.postRotate(270f)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> m.postScale(-1f, 1f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> m.postScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> { m.postRotate(90f); m.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_TRANSVERSE -> { m.postRotate(270f); m.postScale(-1f, 1f) }
      else -> return b
    }
    val out = Bitmap.createBitmap(b, 0, 0, b.width, b.height, m, true)
    if (out !== b) b.recycle()
    return out
  }
}
