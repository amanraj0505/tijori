package app.tijori.scanner

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.Size
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.ByteArrayOutputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Result handed to [CardScannerModule] in-process (a photo is too big for an Intent extra). */
object CardScanResult {
  class Value(val number: String, val expiry: String, val name: String, val jpeg: ByteArray?)

  @Volatile private var value: Value? = null

  fun put(v: Value) {
    value = v
  }

  fun take(): Value? = value.also { value = null }

  fun clear() {
    value?.jpeg?.fill(0)
    value = null
  }
}

/**
 * On-device card scanner: CameraX + ML Kit Latin text recognition (bundled model, no network).
 *
 * Live preview frames are read in memory to find the card's edges (outlined on screen) and, for
 * the front, its number, expiry and name. Once the card is steady (or the shutter is tapped) a
 * high-resolution still is taken, cropped to the detected card (or to the guide frame when the
 * edges aren't clear) and returned as a JPEG. Nothing is written to disk here: the app encrypts
 * the photo before storing it. FLAG_SECURE like the rest of the app.
 *
 * With side "photo" it is a plain camera for custom items: the whole frame, no card frame, no
 * text reading, shutter only. The still is upright, downscaled and JPEG-encoded by [PhotoEncoder].
 */
class CardScanActivity : ComponentActivity() {

  companion object {
    const val EXTRA_SIDE = "side"
    const val EXTRA_ERROR = "error"
    private const val INK = 0xFF0C0D10.toInt()
    private const val BRASS = 0xFFE2B65C.toInt()
    private const val GOOD = 0xFF6FCF97.toInt()
    private const val TEXT = 0xFFF2EFE8.toInt()
    private const val MUTED = 0xFFC9CDD6.toInt()
    private const val SURFACE = 0xFF15171B.toInt()
    private const val LINE = 0xFF2A2E36.toInt()

    private const val PREVIEW_SAMPLE_W = 240
    private const val STILL_SAMPLE_W = 360
    private const val OUT_MAX_W = 1100
    private const val JPEG_QUALITY = 85
    private const val DROPOUT_MS = 300L
  }

  private val back by lazy { intent?.getStringExtra(EXTRA_SIDE) == "back" }
  private val photo by lazy { intent?.getStringExtra(EXTRA_SIDE) == "photo" }

  private lateinit var preview: PreviewView
  private lateinit var overlay: FrameOverlay
  private lateinit var hint: TextView
  private lateinit var torch: TextView
  private lateinit var shutter: View
  private var camera: Camera? = null
  private var capture: ImageCapture? = null
  private var worker: ExecutorService? = null
  private val recognizerLazy = lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
  private val recognizer by recognizerLazy

  @Volatile private var done = false
  @Volatile private var capturing = false
  /** Guide frame in preview (= viewport) coordinates, normalised. Set after layout. */
  @Volatile private var guide: NRect? = null

  // Analysis-thread state.
  private var lastNumber: String? = null
  private var hits = 0
  private var numberAt = 0L
  private var bestExpiry: String? = null
  private var bestName: String? = null
  private var lastEdges: NRect? = null
  private var steadySince = 0L
  private var lastSeenAt = 0L

  private val askPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
    if (granted) startCamera() else finishWithError("PERMISSION_DENIED")
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    // Same debug-only screenshot switch as MainActivity (D-031); always secure in release.
    if (!(app.tijori.BuildConfig.DEBUG && app.tijori.MainActivity.devInsecure)) {
      window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
      if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
    }
    super.onCreate(savedInstanceState)
    CardScanResult.clear()
    window.statusBarColor = INK
    window.navigationBarColor = INK
    setContentView(buildUi())
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
      startCamera()
    } else {
      askPermission.launch(Manifest.permission.CAMERA)
    }
  }

  private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

  // ---- UI ---------------------------------------------------------------------------------------

  private fun buildUi(): View {
    val root = FrameLayout(this).apply { setBackgroundColor(INK) }
    // Photo mode shows the whole sensor frame (letterboxed), which is exactly what is saved.
    preview = PreviewView(this).apply { scaleType = if (photo) PreviewView.ScaleType.FIT_CENTER else PreviewView.ScaleType.FILL_CENTER }
    root.addView(preview, FrameLayout.LayoutParams(-1, -1))
    overlay = FrameOverlay()
    if (!photo) root.addView(overlay, FrameLayout.LayoutParams(-1, -1))

    val title = TextView(this).apply {
      text = if (photo) "Take a photo" else if (back) "Scan the back" else "Scan the front"
      setTextColor(TEXT)
      textSize = 22f
      typeface = runCatching { android.graphics.Typeface.createFromAsset(assets, "fonts/Manrope-Bold.ttf") }.getOrNull()
        ?: android.graphics.Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    }
    hint = TextView(this).apply {
      text = idleHint()
      setTextColor(MUTED)
      textSize = 15f
      gravity = Gravity.CENTER
    }
    val top = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(20), dp(56), dp(20), 0)
      addView(title)
      addView(hint, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) })
    }
    root.addView(top, FrameLayout.LayoutParams(-1, -2, Gravity.TOP))

    fun pill(label: String) = TextView(this).apply {
      text = label
      setTextColor(TEXT)
      textSize = 16f
      gravity = Gravity.CENTER
      minHeight = dp(56)
      background = GradientDrawable().apply {
        setColor(SURFACE)
        cornerRadius = dp(16).toFloat()
        setStroke(dp(1), LINE)
      }
      isClickable = true
      isFocusable = true
    }
    if (photo) top.setBackgroundColor(Color.argb(140, 12, 13, 16))
    torch = pill("Light").apply {
      contentDescription = "Turn on the torch"
      setOnClickListener { toggleTorch() }
    }
    val cancel = pill("Cancel").apply {
      contentDescription = if (photo) "Cancel" else "Cancel scanning"
      setOnClickListener { finishWithError("CANCELLED") }
    }
    shutter = View(this).apply {
      contentDescription = "Take the photo now"
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(TEXT)
        setStroke(dp(5), BRASS)
      }
      isClickable = true
      isFocusable = true
      setOnClickListener { startCapture(manual = true) }
    }
    val bottom = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(20), 0, dp(20), dp(32))
      addView(torch, LinearLayout.LayoutParams(0, -2, 1f))
      addView(shutter, LinearLayout.LayoutParams(dp(76), dp(76)).apply { marginStart = dp(16); marginEnd = dp(16) })
      addView(cancel, LinearLayout.LayoutParams(0, -2, 1f))
    }
    root.addView(bottom, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
    return root
  }

  private fun idleHint() =
    if (photo) "Tap the round button to take the photo.\nIt is encrypted in your vault, not saved to your gallery."
    else if (back) "Hold the back of the card inside the frame.\nIt's captured when the card is steady."
    else "Hold the front of the card inside the frame.\nIt's captured when the card is steady."

  private fun setHint(text: String) = runOnUiThread { if (!isFinishing) hint.text = text }

  private fun guideRect(w: Int, h: Int): RectF {
    val cw = w - dp(40) * 2f
    val ch = cw / CardEdgeDetector.CARD_RATIO
    val top = (h - ch) / 2f
    return RectF(dp(40).toFloat(), top, w - dp(40).toFloat(), top + ch)
  }

  /** Dims everything except a card-shaped window; outlines the card once its edges are found. */
  private inner class FrameOverlay : View(this@CardScanActivity) {
    var found: NRect? = null
      set(v) {
        field = v
        invalidate()
      }
    private val dim = Paint().apply { color = Color.argb(150, 5, 6, 8) }
    private val clear = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR); isAntiAlias = true }
    private val corner = Paint().apply {
      color = BRASS; style = Paint.Style.STROKE; strokeWidth = dp(4).toFloat(); isAntiAlias = true
      strokeCap = Paint.Cap.ROUND
    }
    private val outline = Paint().apply {
      color = GOOD; style = Paint.Style.STROKE; strokeWidth = dp(3).toFloat(); isAntiAlias = true
    }

    init {
      setLayerType(LAYER_TYPE_HARDWARE, null)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
      val r = guideRect(w, h)
      guide = if (w > 0 && h > 0) NRect(r.left / w, r.top / h, r.right / w, r.bottom / h) else null
    }

    override fun onDraw(c: Canvas) {
      val r = guideRect(width, height)
      val rad = dp(16).toFloat()
      c.drawRect(0f, 0f, width.toFloat(), height.toFloat(), dim)
      c.drawRoundRect(r, rad, rad, clear)
      val l = dp(28).toFloat()
      val p = Path()
      p.moveTo(r.left, r.top + l); p.lineTo(r.left, r.top + rad); p.quadTo(r.left, r.top, r.left + rad, r.top); p.lineTo(r.left + l, r.top)
      p.moveTo(r.right - l, r.top); p.lineTo(r.right - rad, r.top); p.quadTo(r.right, r.top, r.right, r.top + rad); p.lineTo(r.right, r.top + l)
      p.moveTo(r.right, r.bottom - l); p.lineTo(r.right, r.bottom - rad); p.quadTo(r.right, r.bottom, r.right - rad, r.bottom); p.lineTo(r.right - l, r.bottom)
      p.moveTo(r.left + l, r.bottom); p.lineTo(r.left + rad, r.bottom); p.quadTo(r.left, r.bottom, r.left, r.bottom - rad); p.lineTo(r.left, r.bottom - l)
      c.drawPath(p, corner)
      found?.let { f ->
        val fr = RectF(f.left * width, f.top * height, f.right * width, f.bottom * height)
        c.drawRoundRect(fr, rad * 0.8f, rad * 0.8f, outline)
      }
    }
  }

  // ---- camera -----------------------------------------------------------------------------------

  private fun startCamera() {
    val future = ProcessCameraProvider.getInstance(this)
    future.addListener({
      // The viewport needs the preview laid out.
      preview.post {
        try {
          bind(future.get())
        } catch (e: Exception) {
          finishWithError("NO_CAMERA")
        }
      }
    }, ContextCompat.getMainExecutor(this))
  }

  private fun bind(provider: ProcessCameraProvider) {
    val previewUse = Preview.Builder().build().also { it.surfaceProvider = preview.surfaceProvider }
    val exec = Executors.newSingleThreadExecutor().also { worker = it }
    if (photo) {
      bindPhoto(provider, previewUse)
      return
    }
    val analyzer = ImageAnalysis.Builder()
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .setResolutionSelector(
        ResolutionSelector.Builder()
          .setResolutionStrategy(ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
          .build(),
      )
      .build()
    analyzer.setAnalyzer(exec) { proxy -> analyse(proxy) }
    val still = ImageCapture.Builder()
      .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
      .setResolutionSelector(
        ResolutionSelector.Builder()
          .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
          .setResolutionStrategy(ResolutionStrategy(Size(4000, 3000), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
          .build(),
      )
      .build()
      .also { capture = it }
    provider.unbindAll()
    val viewPort = preview.viewPort
    camera = if (viewPort != null) {
      // Same field of view for all three, so the guide maps onto frames and stills alike.
      val group = UseCaseGroup.Builder().setViewPort(viewPort).addUseCase(previewUse).addUseCase(analyzer).addUseCase(still).build()
      provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, group)
    } else {
      provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, previewUse, analyzer, still)
    }
  }

  /** Photo mode: preview + full-frame still, no analysis and no viewport crop. */
  private fun bindPhoto(provider: ProcessCameraProvider, previewUse: Preview) {
    val still = ImageCapture.Builder()
      .setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
      .setResolutionSelector(
        ResolutionSelector.Builder()
          .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
          .setResolutionStrategy(ResolutionStrategy(Size(4000, 3000), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
          .build(),
      )
      .build()
      .also { capture = it }
    provider.unbindAll()
    camera = provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, previewUse, still)
  }

  private fun analyse(proxy: ImageProxy) {
    if (done || capturing) {
      proxy.close()
      return
    }
    val g = guide
    val edges = if (g != null) runCatching { frameGray(proxy)?.let { (px, w, h) -> CardEdgeDetector.detect(px, w, h, g) } }.getOrNull() else null
    onEdges(edges)
    val media = proxy.image
    if (media == null) {
      proxy.close()
      return
    }
    val exec = worker ?: return proxy.close()
    // Listeners run on the worker too, so all scan state stays on one thread.
    recognizer.process(InputImage.fromMediaImage(media, proxy.imageInfo.rotationDegrees))
      .addOnSuccessListener(exec) { text -> onText(text.text) }
      .addOnCompleteListener(exec) {
        proxy.close()
        maybeAutoCapture()
      }
  }

  /** Upright, downsampled luminance of the frame's viewport crop, from the Y plane. */
  private fun frameGray(proxy: ImageProxy): Triple<IntArray, Int, Int>? {
    val plane = proxy.planes.firstOrNull() ?: return null
    val buf = plane.buffer
    val rowStride = plane.rowStride
    val pixStride = plane.pixelStride
    val crop = proxy.cropRect
    val rot = proxy.imageInfo.rotationDegrees
    val upW = if (rot % 180 == 0) crop.width() else crop.height()
    val upH = if (rot % 180 == 0) crop.height() else crop.width()
    if (upW <= 0 || upH <= 0) return null
    val outW = min(PREVIEW_SAMPLE_W, upW)
    val scale = upW.toFloat() / outW
    val outH = (upH / scale).toInt()
    val out = IntArray(outW * outH)
    for (v in 0 until outH) {
      val vv = min(upH - 1, (v * scale).toInt())
      for (u in 0 until outW) {
        val uu = min(upW - 1, (u * scale).toInt())
        val x: Int
        val y: Int
        when (rot) {
          90 -> { x = vv; y = upW - 1 - uu }
          180 -> { x = upW - 1 - uu; y = upH - 1 - vv }
          270 -> { x = upH - 1 - vv; y = uu }
          else -> { x = uu; y = vv }
        }
        out[v * outW + u] = buf.get((y + crop.top) * rowStride + (x + crop.left) * pixStride).toInt() and 0xFF
      }
    }
    return Triple(out, outW, outH)
  }

  private fun onEdges(found: NRect?) {
    val now = SystemClock.elapsedRealtime()
    // Ride out a brief dropout (a frame or two below the threshold) without losing the card.
    val edges = found ?: lastEdges?.takeIf { now - lastSeenAt < DROPOUT_MS }
    if (found != null) lastSeenAt = now
    val prev = lastEdges
    steadySince = when {
      edges == null -> 0L
      prev != null && edges.near(prev, 0.03f) && steadySince > 0 -> steadySince
      else -> now
    }
    lastEdges = edges
    runOnUiThread { if (!isFinishing) overlay.found = edges }
    if (edges != null && !capturing) setHint("Hold still…") else if (edges == null && hits == 0) setHint(idleHint())
  }

  private fun onText(raw: String) {
    if (done || capturing) return
    val r = CardTextParser.parse(raw)
    r.expiry?.let { bestExpiry = it }
    r.name?.let { bestName = it }
    val n = r.number ?: return
    if (n == lastNumber) {
      hits++
    } else {
      hits = 1
      numberAt = 0L
    }
    lastNumber = n
    if (hits >= 2 && numberAt == 0L) numberAt = SystemClock.elapsedRealtime()
  }

  private fun maybeAutoCapture() {
    if (done || capturing) return
    val now = SystemClock.elapsedRealtime()
    val steady = if (steadySince > 0) now - steadySince else 0L
    val numberOk = hits >= 2
    val go = if (back) {
      steady >= 700 || (numberOk && steady >= 300)
    } else {
      // Front: number + steady edges, or steady edges alone (numberless cards), or the number
      // alone for a while (the edges can't be found against a similar background).
      (numberOk && steady >= 300) || steady >= 1500 || (numberOk && now - numberAt >= 1500)
    }
    if (go) startCapture(manual = false)
  }

  @Synchronized
  private fun startCapture(manual: Boolean) {
    if (done || capturing) return
    val cap = capture ?: return
    val exec = worker ?: return
    capturing = true
    val edgesAtShot = if (!manual || steadySince > 0) lastEdges else null
    runOnUiThread {
      hint.text = "Capturing…"
      shutter.isEnabled = false
      shutter.alpha = 0.4f
    }
    cap.takePicture(exec, object : ImageCapture.OnImageCapturedCallback() {
      override fun onCaptureSuccess(image: ImageProxy) {
        try {
          finishWithStill(image, edgesAtShot)
        } catch (e: Throwable) {
          retryLater()
        }
      }

      override fun onError(exception: ImageCaptureException) = retryLater()
    })
  }

  private fun retryLater() {
    capturing = false
    steadySince = 0L
    runOnUiThread {
      hint.text = "Couldn't take the photo. Try again."
      shutter.isEnabled = true
      shutter.alpha = 1f
    }
  }

  // ---- still processing (worker thread) ---------------------------------------------------------

  private fun finishWithStill(image: ImageProxy, edgesAtShot: NRect?) {
    val upright: Bitmap
    try {
      upright = uprightViewport(image)
    } finally {
      image.close()
    }
    if (photo) {
      val jpeg = try {
        PhotoEncoder.encode(upright)
      } finally {
        upright.recycle()
      }
      finishWith(CardScanResult.Value("", "", "", jpeg))
      return
    }
    val g = guide ?: NRect(0.1f, 0.35f, 0.9f, 0.65f)
    // Find the edges again on the sharp still; fall back to the live ones, then to the guide.
    val small = scaleToWidth(upright, STILL_SAMPLE_W)
    val px = IntArray(small.width * small.height).also { small.getPixels(it, 0, small.width, 0, 0, small.width, small.height) }
    val found = CardEdgeDetector.detect(CardEdgeDetector.luminance(px), small.width, small.height, g)
    if (small !== upright) small.recycle()
    val r = found ?: edgesAtShot ?: g
    val l = (r.left * upright.width).roundToInt().coerceIn(0, upright.width - 2)
    val t = (r.top * upright.height).roundToInt().coerceIn(0, upright.height - 2)
    val rr = (r.right * upright.width).roundToInt().coerceIn(l + 1, upright.width)
    val bb = (r.bottom * upright.height).roundToInt().coerceIn(t + 1, upright.height)
    val cropped = Bitmap.createBitmap(upright, l, t, rr - l, bb - t)
    if (cropped !== upright) upright.recycle()
    val card = scaleToWidth(cropped, OUT_MAX_W)
    if (card !== cropped) cropped.recycle()

    var number = if (hits >= 2) lastNumber else null
    var expiry = bestExpiry
    var name = bestName
    if (number == null || expiry == null || (!back && name == null)) {
      // Read the sharp crop once more for anything the live frames missed.
      runCatching {
        val text = Tasks.await(recognizer.process(InputImage.fromBitmap(card, 0)), 4, TimeUnit.SECONDS)
        val p = CardTextParser.parse(text.text)
        number = number ?: p.number
        expiry = expiry ?: p.expiry
        name = name ?: p.name
      }
    }
    val jpeg = ByteArrayOutputStream().use { out ->
      card.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
      out.toByteArray()
    }
    card.recycle()
    finishWith(CardScanResult.Value(number ?: "", expiry ?: "", name ?: "", jpeg))
  }

  private fun finishWith(result: CardScanResult.Value) {
    CardScanResult.put(result)
    done = true
    runOnUiThread {
      setResult(RESULT_OK)
      finish()
    }
  }

  /** Decodes the still's viewport crop (what the preview showed) and rotates it upright. */
  private fun uprightViewport(image: ImageProxy): Bitmap {
    val buf = image.planes[0].buffer
    val bytes = ByteArray(buf.remaining()).also { buf.get(it) }
    val rot = image.imageInfo.rotationDegrees
    val decoder = if (Build.VERSION.SDK_INT >= 31) {
      BitmapRegionDecoder.newInstance(bytes, 0, bytes.size)
    } else {
      @Suppress("DEPRECATION")
      BitmapRegionDecoder.newInstance(bytes, 0, bytes.size, false)
    } ?: throw IllegalStateException("JPEG decode failed")
    val crop = image.cropRect
    val sameSize = decoder.width == image.width && decoder.height == image.height
    val region = if (sameSize && !crop.isEmpty && Rect(0, 0, decoder.width, decoder.height).contains(crop)) {
      crop
    } else {
      Rect(0, 0, decoder.width, decoder.height)
    }
    val opts = BitmapFactory.Options().apply { inSampleSize = if (max(region.width(), region.height()) > 5200) 2 else 1 }
    val raw = decoder.decodeRegion(region, opts)
    decoder.recycle()
    bytes.fill(0)
    val rotated = if (rot != 0) {
      Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, Matrix().apply { postRotate(rot.toFloat()) }, true)
    } else {
      raw
    }
    if (rotated !== raw) raw.recycle()
    if (region == crop) return rotated
    // No usable viewport crop: centre-crop to the preview's shape (FILL_CENTER).
    val vw = preview.width.toFloat()
    val vh = preview.height.toFloat()
    if (vw <= 0 || vh <= 0) return rotated
    val target = vw / vh
    val cur = rotated.width.toFloat() / rotated.height
    val out = if (cur > target) {
      val w = (rotated.height * target).roundToInt()
      Bitmap.createBitmap(rotated, (rotated.width - w) / 2, 0, w, rotated.height)
    } else {
      val h = (rotated.width / target).roundToInt()
      Bitmap.createBitmap(rotated, 0, (rotated.height - h) / 2, rotated.width, h)
    }
    if (out !== rotated) rotated.recycle()
    return out
  }

  private fun scaleToWidth(b: Bitmap, maxW: Int): Bitmap {
    if (b.width <= maxW) return b
    val h = (b.height * maxW.toFloat() / b.width).roundToInt().coerceAtLeast(1)
    return Bitmap.createScaledBitmap(b, maxW, h, true)
  }

  // ---- misc -------------------------------------------------------------------------------------

  private fun toggleTorch() {
    val cam = camera ?: return
    if (!cam.cameraInfo.hasFlashUnit()) return
    val on = cam.cameraInfo.torchState.value != androidx.camera.core.TorchState.ON
    cam.cameraControl.enableTorch(on)
    torch.text = if (on) "Light off" else "Light"
  }

  private fun finishWithError(code: String) {
    done = true
    setResult(RESULT_CANCELED, android.content.Intent().putExtra(EXTRA_ERROR, code))
    finish()
  }

  override fun onDestroy() {
    done = true
    worker?.shutdown()
    if (recognizerLazy.isInitialized()) runCatching { recognizer.close() }
    lastNumber = null
    bestName = null
    bestExpiry = null
    super.onDestroy()
  }
}
