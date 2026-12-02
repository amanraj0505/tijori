package app.tijori.scanner

/**
 * Pulls a payment card number, expiry and cardholder name out of OCR text. Pure Kotlin
 * (no Android types) so it is unit-tested on the JVM.
 */
object CardTextParser {

  data class Result(val number: String?, val expiry: String?, val name: String?)

  private val NAME_STOPWORDS = setOf(
    "VALID", "THRU", "FROM", "UPTO", "UNTIL", "MONTH", "YEAR", "EXPIRES", "EXPIRY", "EXP", "MEMBER", "SINCE",
    "BANK", "DEBIT", "CREDIT", "CARD", "VISA", "MASTERCARD", "RUPAY", "AMEX", "AMERICAN", "EXPRESS", "DINERS",
    "CLUB", "PLATINUM", "GOLD", "SIGNATURE", "INFINITE", "CLASSIC", "WORLD", "ELITE", "SELECT", "BUSINESS",
    "INTERNATIONAL", "ELECTRONIC", "USE", "ONLY", "PREPAID", "CONTACTLESS", "MILLENNIA", "REGALIA", "LIMITED",
    "HDFC", "ICICI", "SBI", "AXIS", "KOTAK", "YES", "IDFC", "FIRST", "INDUSIND", "FEDERAL", "CANARA", "BOB",
  )

  private val LOOKALIKE_LINE = Regex("^[0-9OoDQIl|i!ZzSsBGbT\\s\\-]+$")

  /** OCR often reads digits as look-alike letters inside number groups. */
  private fun fixDigits(token: String): String =
    token.map {
      when (it) {
        'O', 'o', 'D', 'Q' -> '0'
        'I', 'l', '|', 'i', '!' -> '1'
        'Z', 'z' -> '2'
        'S', 's' -> '5'
        'B' -> '8'
        'G', 'b' -> '6'
        'T' -> '7'
        else -> it
      }
    }.joinToString("")

  fun luhnValid(digits: String): Boolean {
    if (digits.length < 12 || digits.any { !it.isDigit() }) return false
    var sum = 0
    var dbl = false
    for (i in digits.indices.reversed()) {
      var d = digits[i] - '0'
      if (dbl) {
        d *= 2
        if (d > 9) d -= 9
      }
      sum += d
      dbl = !dbl
    }
    return sum % 10 == 0
  }

  fun findNumber(text: String): String? {
    val candidates = mutableListOf<String>()
    for (line in text.lines()) {
      // Mostly-digit tokens on the line, with look-alike letters repaired.
      val tokens = line.trim().split(Regex("[\\s\\-]+")).filter { it.isNotEmpty() }
      // A whole line of digits/look-alikes with at least one real digit is a number line
      // ("4lll llll llll llll"); otherwise repair only tokens that are mostly digits.
      val numberLine = LOOKALIKE_LINE.matches(line.trim()) && line.any { it.isDigit() } &&
        line.count { !it.isWhitespace() && it != '-' } >= 13
      val fixed = tokens.map { t ->
        val digitish = t.count { it.isDigit() }
        if (numberLine || digitish * 2 >= t.length) fixDigits(t) else t
      }
      // Consecutive all-digit tokens form a number (4-4-4-4, 4-6-5, 4-4-4-4-3 …).
      var run = StringBuilder()
      fun flush() {
        if (run.length in 13..19) candidates += run.toString()
        run = StringBuilder()
      }
      for (t in fixed) {
        if (t.all { it.isDigit() } && t.length in 3..19) run.append(t) else flush()
      }
      flush()
    }
    return candidates.filter { luhnValid(it) }.maxByOrNull { if (it.length == 16) 100 else it.length }
  }

  private val EXPIRY = Regex("(?<![\\d/])(0[1-9]|1[0-2])\\s?[/\\-]\\s?(\\d{4}|\\d{2})(?![\\d/])")

  /** Latest MM/YY on the card (cards often print VALID FROM and VALID THRU). */
  fun findExpiry(text: String): String? {
    val fixed = text.replace(Regex("(?<=\\d)[Oo](?=\\d|/)|(?<=/)[Oo]|(?<![A-Za-z])[Oo](?=\\d)"), "0")
    return EXPIRY.findAll(fixed)
      .map { m ->
        val mm = m.groupValues[1]
        val yy = m.groupValues[2].takeLast(2)
        Triple(mm, yy, yy.toInt() * 100 + mm.toInt())
      }
      .maxByOrNull { it.third }
      ?.let { "${it.first}/${it.second}" }
  }

  fun findName(text: String): String? =
    text.lines()
      .map { it.trim().replace(Regex("\\s+"), " ") }
      .filter { line ->
        line.length in 5..26 &&
          line.all { it.isUpperCase() || it == ' ' || it == '.' || it == '\'' } &&
          line.split(' ').filter { it.isNotEmpty() }.let { words ->
            words.size in 2..4 && words.none { it.trimEnd('.') in NAME_STOPWORDS } && words.all { it.length >= 1 }
          }
      }
      .maxByOrNull { it.length }

  fun parse(text: String): Result = Result(findNumber(text), findExpiry(text), findName(text))
}
