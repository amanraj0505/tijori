package app.tijori.scanner

import org.junit.Assert.assertEquals
import org.junit.Test

class PhotoEncoderTest {

  @Test fun sampleSizeKeepsLongSideAtLeastTheTarget() {
    assertEquals(1, PhotoEncoder.sampleSize(1200, 900))
    assertEquals(1, PhotoEncoder.sampleSize(3000, 2000)) // 1500 < 1600 at /2
    assertEquals(2, PhotoEncoder.sampleSize(4000, 3000)) // 2000 at /2, 1000 at /4
    assertEquals(4, PhotoEncoder.sampleSize(3000, 8000)) // portrait: 2000 at /4
    assertEquals(8, PhotoEncoder.sampleSize(12800, 9600))
  }

  @Test fun targetSizeNeverUpscales() {
    assertEquals(1200 to 900, PhotoEncoder.targetSize(1200, 900))
    assertEquals(1600 to 1600, PhotoEncoder.targetSize(1600, 1600))
  }

  @Test fun targetSizeCapsTheLongSideAndKeepsTheShape() {
    assertEquals(1600 to 1200, PhotoEncoder.targetSize(4000, 3000))
    assertEquals(900 to 1600, PhotoEncoder.targetSize(1800, 3200))
    assertEquals(1600 to 1, PhotoEncoder.targetSize(20000, 3))
  }
}
