package app.tijori.scanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.random.Random

class CardEdgeDetectorTest {

  private val w = 360
  private val h = 640

  /** Guide like the scanner's: 80% of the width, ID-1 shaped, vertically centred. */
  private val guide: NRect = run {
    val gw = 0.8f * w
    val gh = gw / CardEdgeDetector.CARD_RATIO
    val top = (h - gh) / 2f
    NRect(0.1f, top / h, 0.9f, (top + gh) / h)
  }

  private fun scene(
    card: IntArray?, // left, top, right, bottom in pixels
    bg: Int = 55,
    face: Int = 185,
    noise: Int = 12,
    stripe: Boolean = false,
    text: Boolean = true,
    seed: Int = 7,
  ): IntArray {
    val rnd = Random(seed)
    val img = IntArray(w * h) { bg + rnd.nextInt(-noise, noise + 1) }
    // Clutter outside the card: a table edge across the frame.
    for (y in 40 until 44) for (x in 0 until w) img[y * w + x] = 140
    if (card == null) return img
    val (l, t, r, b) = card.toList()
    for (y in t until b) for (x in l until r) img[y * w + x] = face + rnd.nextInt(-noise, noise + 1)
    val ch = b - t
    if (stripe) {
      val s0 = t + (ch * 0.12).toInt()
      val s1 = t + (ch * 0.3).toInt()
      for (y in s0 until s1) for (x in l until r) img[y * w + x] = 20
    }
    if (text) {
      // Embossed-number blobs and a name line.
      for (k in 0 until 16) {
        val x0 = l + 20 + k * ((r - l - 40) / 16)
        for (y in t + ch / 2 until t + ch / 2 + 14) for (x in x0 until x0 + 8) img[y * w + x] = 60
      }
      for (y in b - 30 until b - 22) for (x in l + 20 until l + 140) img[y * w + x] = 70
    }
    return img
  }

  private fun px(r: NRect) = intArrayOf((r.left * w).toInt(), (r.top * h).toInt(), (r.right * w).toInt(), (r.bottom * h).toInt())

  private fun assertNear(expected: IntArray, actual: NRect?, tol: Int = 3) {
    assertNotNull("card not found", actual)
    val got = px(actual!!)
    for (i in 0..3) assertEquals("edge $i: ${got.toList()} vs ${expected.toList()}", expected[i].toFloat(), got[i].toFloat(), tol.toFloat())
  }

  private fun cardAt(scale: Float, dx: Int = 0, dy: Int = 0): IntArray {
    val g = px(guide)
    val cx = (g[0] + g[2]) / 2 + dx
    val cy = (g[1] + g[3]) / 2 + dy
    val cw = (g[2] - g[0]) * scale
    val ch = cw / CardEdgeDetector.CARD_RATIO
    return intArrayOf((cx - cw / 2).toInt(), (cy - ch / 2).toInt(), (cx + cw / 2).toInt(), (cy + ch / 2).toInt())
  }

  @Test fun findsCardAlignedWithGuide() {
    val c = cardAt(1f)
    assertNear(c, CardEdgeDetector.detect(scene(c), w, h, guide))
  }

  @Test fun findsSmallerOffsetCard() {
    val c = cardAt(0.82f, dx = 10, dy = -12)
    assertNear(c, CardEdgeDetector.detect(scene(c), w, h, guide))
  }

  @Test fun findsSlightlyLargerCard() {
    val c = cardAt(1.1f)
    assertNear(c, CardEdgeDetector.detect(scene(c), w, h, guide))
  }

  @Test fun magneticStripeDoesNotReplaceTheTopEdge() {
    val c = cardAt(0.95f)
    assertNear(c, CardEdgeDetector.detect(scene(c, stripe = true), w, h, guide))
  }

  @Test fun darkCardOnLightTable() {
    val c = cardAt(0.9f)
    assertNear(c, CardEdgeDetector.detect(scene(c, bg = 200, face = 35), w, h, guide))
  }

  @Test fun noCardGivesNull() {
    assertNull(CardEdgeDetector.detect(scene(null), w, h, guide))
  }

  @Test fun lowContrastCardGivesNull() {
    val c = cardAt(1f)
    assertNull(CardEdgeDetector.detect(scene(c, bg = 120, face = 124, text = false), w, h, guide))
  }

  @Test fun wrongShapeIsRejected() {
    // A square-ish object (e.g. a phone box) is not a card.
    val g = px(guide)
    val obj = intArrayOf(g[0] + 30, g[1] - 40, g[2] - 30, g[3] + 40)
    assertNull(CardEdgeDetector.detect(scene(obj, text = false), w, h, guide))
  }

  @Test fun cardShapedLinesWithMixedPolarityAreRejected() {
    // Like a room: a light band above a dark band, and a dark band left of a light band. The
    // borders form an ID-1-shaped rectangle, but the "inside" isn't consistently lighter/darker.
    val c = cardAt(0.95f)
    val (l, t, r, b) = c.toList()
    val rnd = Random(3)
    val img = IntArray(w * h) { 110 + rnd.nextInt(-8, 9) }
    for (y in 0 until h) for (x in 0 until w) {
      var v = img[y * w + x]
      if (y < t) v += 70 // bright above the top line
      if (y in t until b) v -= 10
      if (y >= b) v -= 60 // darker below the bottom line (inside is lighter: opposite of top)
      if (x < l) v -= 50
      if (x >= r) v += 50
      img[y * w + x] = v.coerceIn(0, 255)
    }
    assertNull(CardEdgeDetector.detect(img, w, h, guide))
  }

  @Test fun luminanceOfArgb() {
    val l = CardEdgeDetector.luminance(intArrayOf(0xFFFFFFFF.toInt(), 0xFF000000.toInt(), 0xFF808080.toInt()))
    assertEquals(255, l[0])
    assertEquals(0, l[1])
    assertEquals(128, l[2])
  }
}
