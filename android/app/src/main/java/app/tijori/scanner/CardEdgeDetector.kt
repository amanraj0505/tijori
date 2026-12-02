package app.tijori.scanner

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Rectangle in normalised (0..1) image coordinates. */
data class NRect(val left: Float, val top: Float, val right: Float, val bottom: Float) {
  val width get() = right - left
  val height get() = bottom - top

  /** True when every edge is within [tol] of [o]'s. */
  fun near(o: NRect, tol: Float) =
    abs(left - o.left) < tol && abs(top - o.top) < tol && abs(right - o.right) < tol && abs(bottom - o.bottom) < tol
}

/**
 * Finds a card's four straight edges near the on-screen guide frame. Pure Kotlin so it can be
 * unit-tested and run on both live preview frames (Y plane) and the captured still.
 *
 * The user lines the card up with the guide, so each edge is searched in a band around the
 * matching guide edge. A card edge is a long straight line, so a row (or column) whose gradient
 * is strong along most of its length is a candidate. The best few candidates per edge are then
 * combined, keeping the rectangle whose shape is closest to an ID-1 card (85.6 × 53.98 mm). That
 * last step rejects things like a magnetic stripe or a table edge. Axis-aligned only: a tilted
 * card gives a weaker score and falls back to the guide crop.
 */
object CardEdgeDetector {
  const val CARD_RATIO = 85.6f / 53.98f

  private const val MAX_RATIO_ERROR = 0.10f
  private const val MIN_EDGE = 7f // mean |gradient| along the line, in grey levels
  private const val MIN_CONTRAST = 2.2f // peak vs the band's median
  private const val CANDIDATES = 3

  private class Edge(val pos: Int, val score: Float)

  /**
   * @param gray upright luminance image, row-major, values 0..255
   * @param guide where the on-screen guide sits in this image, normalised
   * @return the card rectangle, normalised, or null when the edges are not clear enough
   */
  fun detect(gray: IntArray, w: Int, h: Int, guide: NRect, aspect: Float = CARD_RATIO): NRect? {
    if (w < 40 || h < 40 || gray.size < w * h) return null
    val img = blur3(gray, w, h)
    val gx0 = guide.left * w
    val gx1 = guide.right * w
    val gy0 = guide.top * h
    val gy1 = guide.bottom * h
    val gw = gx1 - gx0
    val gh = gy1 - gy0
    if (gw < 20 || gh < 12) return null

    // Sample the middle of the guide so rounded corners and the other edges don't interfere.
    val xa = clamp((gx0 + 0.18f * gw).toInt(), 1, w - 2)
    val xb = clamp((gx1 - 0.18f * gw).toInt(), 1, w - 2)
    val ya = clamp((gy0 + 0.22f * gh).toInt(), 1, h - 2)
    val yb = clamp((gy1 - 0.22f * gh).toInt(), 1, h - 2)

    val tops = rowEdges(img, w, h, gy0 - 0.25f * gh, gy0 + 0.3f * gh, xa, xb)
    val bottoms = rowEdges(img, w, h, gy1 - 0.3f * gh, gy1 + 0.25f * gh, xa, xb)
    val lefts = colEdges(img, w, h, gx0 - 0.2f * gw, gx0 + 0.3f * gw, ya, yb)
    val rights = colEdges(img, w, h, gx1 - 0.3f * gw, gx1 + 0.2f * gw, ya, yb)
    if (tops.isEmpty() || bottoms.isEmpty() || lefts.isEmpty() || rights.isEmpty()) return null

    val strongest = { e: List<Edge> -> e.maxOf { it.score } }
    val sTop = strongest(tops)
    val sBottom = strongest(bottoms)
    val sLeft = strongest(lefts)
    val sRight = strongest(rights)

    var best: NRect? = null
    var bestCost = Float.MAX_VALUE
    for (t in tops) for (b in bottoms) {
      val ch = (b.pos - t.pos).toFloat()
      if (ch < 0.45f * gh) continue
      for (l in lefts) for (r in rights) {
        val cw = (r.pos - l.pos).toFloat()
        if (cw < 0.45f * gw) continue
        val ratioErr = abs(cw / ch - aspect) / aspect
        if (ratioErr > MAX_RATIO_ERROR) continue
        if (!consistentPolarity(img, w, h, t.pos, b.pos, l.pos, r.pos)) continue
        val weakness = (1 - t.score / sTop) + (1 - b.score / sBottom) + (1 - l.score / sLeft) + (1 - r.score / sRight)
        val cost = ratioErr * 4f + weakness * 0.25f
        if (cost < bestCost) {
          bestCost = cost
          best = NRect(l.pos / w.toFloat(), t.pos / h.toFloat(), r.pos / w.toFloat(), b.pos / h.toFloat())
        }
      }
    }
    return best
  }

  /**
   * True when the inside of the rectangle is consistently brighter, or consistently darker, than
   * the outside along all four edges (3 of 4 segments per edge must agree with the overall sign).
   */
  private fun consistentPolarity(img: IntArray, w: Int, h: Int, top: Int, bottom: Int, left: Int, right: Int): Boolean {
    val d = 3
    if (top - d < 0 || bottom + d >= h || left - d < 0 || right + d >= w) return false
    val inX0 = left + (right - left) / 8
    val inX1 = right - (right - left) / 8
    val inY0 = top + (bottom - top) / 8
    val inY1 = bottom - (bottom - top) / 8
    // Signed (inside - outside) per segment for each edge.
    fun horiz(y: Int, inside: Int): FloatArray = segments(inX0, inX1) { x -> img[(y + inside * d) * w + x] - img[(y - inside * d) * w + x] }
    fun vert(x: Int, inside: Int): FloatArray = segments(inY0, inY1) { y -> img[y * w + x + inside * d] - img[y * w + x - inside * d] }
    val edges = listOf(horiz(top, 1), horiz(bottom, -1), vert(left, 1), vert(right, -1))
    val total = edges.sumOf { e -> e.sum().toDouble() }
    if (total == 0.0) return false
    val sign = if (total > 0) 1f else -1f
    return edges.all { e ->
      val mean = e.average().toFloat() * sign
      mean >= MIN_EDGE * 0.6f && e.count { it * sign > 1.5f } >= 3
    }
  }

  private inline fun segments(from: Int, to: Int, diff: (Int) -> Int): FloatArray {
    val seg = 4
    val len = max(1, (to - from + 1) / seg)
    return FloatArray(seg) { s ->
      val a = from + s * len
      val b = if (s == seg - 1) to else min(to, a + len - 1)
      var sum = 0
      var n = 0
      for (i in a..b) {
        sum += diff(i)
        n++
      }
      if (n == 0) 0f else sum.toFloat() / n
    }
  }

  /** Greyscale from packed ARGB pixels (Bitmap.getPixels). */
  fun luminance(argb: IntArray): IntArray = IntArray(argb.size) { i ->
    val p = argb[i]
    ((p shr 16 and 0xFF) * 77 + (p shr 8 and 0xFF) * 150 + (p and 0xFF) * 29) shr 8
  }

  // ---- internals --------------------------------------------------------------------------------

  private fun clamp(v: Int, lo: Int, hi: Int) = max(lo, min(hi, v))

  private fun blur3(src: IntArray, w: Int, h: Int): IntArray {
    val tmp = IntArray(w * h)
    val out = IntArray(w * h)
    for (y in 0 until h) {
      val o = y * w
      for (x in 0 until w) {
        val a = src[o + max(0, x - 1)]
        val b = src[o + x]
        val c = src[o + min(w - 1, x + 1)]
        tmp[o + x] = (a + 2 * b + c) shr 2
      }
    }
    for (y in 0 until h) {
      val up = max(0, y - 1) * w
      val mid = y * w
      val dn = min(h - 1, y + 1) * w
      for (x in 0 until w) out[mid + x] = (tmp[up + x] + 2 * tmp[mid + x] + tmp[dn + x]) shr 2
    }
    return out
  }

  /** Candidate horizontal edges (rows) in [lo, hi], sampled over columns [xa, xb]. */
  private fun rowEdges(img: IntArray, w: Int, h: Int, lo: Float, hi: Float, xa: Int, xb: Int): List<Edge> {
    val y0 = clamp(lo.toInt(), 1, h - 2)
    val y1 = clamp(hi.toInt(), 1, h - 2)
    if (y1 - y0 < 4 || xb - xa < 8) return emptyList()
    val seg = 4
    val segLen = (xb - xa + 1) / seg
    val n = y1 - y0 + 1
    val total = FloatArray(n)
    val parts = Array(n) { FloatArray(seg) }
    for (i in 0 until n) {
      val y = y0 + i
      val up = (y - 1) * w
      val dn = (y + 1) * w
      var sum = 0f
      for (s in 0 until seg) {
        val from = xa + s * segLen
        val to = if (s == seg - 1) xb else from + segLen - 1
        var ss = 0
        for (x in from..to) ss += abs(img[dn + x] - img[up + x])
        val m = ss.toFloat() / (to - from + 1)
        parts[i][s] = m
        sum += m
      }
      total[i] = sum / seg
    }
    return pick(total, parts, y0)
  }

  /** Candidate vertical edges (columns) in [lo, hi], sampled over rows [ya, yb]. */
  private fun colEdges(img: IntArray, w: Int, h: Int, lo: Float, hi: Float, ya: Int, yb: Int): List<Edge> {
    val x0 = clamp(lo.toInt(), 1, w - 2)
    val x1 = clamp(hi.toInt(), 1, w - 2)
    if (x1 - x0 < 4 || yb - ya < 8) return emptyList()
    val seg = 4
    val segLen = (yb - ya + 1) / seg
    val n = x1 - x0 + 1
    val total = FloatArray(n)
    val parts = Array(n) { FloatArray(seg) }
    for (i in 0 until n) {
      val x = x0 + i
      var sum = 0f
      for (s in 0 until seg) {
        val from = ya + s * segLen
        val to = if (s == seg - 1) yb else from + segLen - 1
        var ss = 0
        for (y in from..to) ss += abs(img[y * w + x + 1] - img[y * w + x - 1])
        val m = ss.toFloat() / (to - from + 1)
        parts[i][s] = m
        sum += m
      }
      total[i] = sum / seg
    }
    return pick(total, parts, x0)
  }

  /**
   * Local maxima that are strong, stand out from the band, and run along most of the line
   * (at least 3 of 4 segments; a slight tilt is tolerated by looking one pixel either side).
   */
  private fun pick(total: FloatArray, parts: Array<FloatArray>, origin: Int): List<Edge> {
    val n = total.size
    val median = total.sortedArray()[n / 2]
    val out = ArrayList<Edge>()
    for (i in 0 until n) {
      val v = total[i]
      if (v < MIN_EDGE || v < MIN_CONTRAST * median) continue
      var isMax = true
      for (d in -2..2) {
        val j = i + d
        if (d != 0 && j in 0 until n && (total[j] > v || (total[j] == v && j < i))) {
          isMax = false
          break
        }
      }
      if (!isMax) continue
      var solid = 0
      for (s in parts[i].indices) {
        var m = parts[i][s]
        if (i > 0) m = max(m, parts[i - 1][s])
        if (i < n - 1) m = max(m, parts[i + 1][s])
        if (m >= 0.45f * v) solid++
      }
      if (solid >= 3) out.add(Edge(origin + i, v))
    }
    return out.sortedByDescending { it.score }.take(CANDIDATES)
  }
}
