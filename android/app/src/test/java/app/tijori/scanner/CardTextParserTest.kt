package app.tijori.scanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CardTextParserTest {

  @Test fun visaGroupsOfFour() {
    val r = CardTextParser.parse("HDFC BANK\nMillennia\n4111 1111 1111 1111\nVALID\nTHRU 09/29\nAMAN SHARMA\nVISA")
    assertEquals("4111111111111111", r.number)
    assertEquals("09/29", r.expiry)
    assertEquals("AMAN SHARMA", r.name)
  }

  @Test fun repairsLookAlikeLetters() {
    // OCR read 0 as O and 1 as l in the embossed digits.
    assertEquals("5555555555554444", CardTextParser.findNumber("5555 5555 5555 4444".replace("4", "4")))
    assertEquals("4111111111111111", CardTextParser.findNumber("4lll llll llll llll"))
    assertEquals("6011000990139424", CardTextParser.findNumber("6Ol1 OOO9 9O13 9424"))
  }

  @Test fun amexFourSixFive() {
    assertEquals("378282246310005", CardTextParser.findNumber("3782 822463 10005"))
  }

  @Test fun rejectsLuhnFailuresAndPhoneNumbers() {
    assertNull(CardTextParser.findNumber("4111 1111 1111 1112"))
    assertNull(CardTextParser.findNumber("Customer care 1800 266 4332"))
    assertFalse(CardTextParser.luhnValid("123"))
    assertTrue(CardTextParser.luhnValid("4111111111111111"))
  }

  @Test fun picksLaterOfValidFromAndThru() {
    assertEquals("08/30", CardTextParser.findExpiry("VALID FROM 08/25 VALID THRU 08/30"))
    assertEquals("12/28", CardTextParser.findExpiry("EXP 12/2028"))
    assertEquals("01/27", CardTextParser.findExpiry("GOOD THRU O1/27"))
    assertNull(CardTextParser.findExpiry("13/29"))
    assertNull(CardTextParser.findExpiry("4111 1111 1111 1111"))
  }

  @Test fun nameIgnoresBrandWords() {
    assertNull(CardTextParser.findName("PLATINUM DEBIT\nVISA SIGNATURE"))
    assertEquals("PRIYA K NAIR", CardTextParser.findName("RUPAY PLATINUM\nPRIYA K NAIR\n"))
  }
}
