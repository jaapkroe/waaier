package nl.yannie.waaier

import java.util.Locale

/** The shell's few words, in Dutch or English as the phone is set. */
object Words {
    fun t(nl: String, en: String): String = if (Locale.getDefault().language == "nl") nl else en
}

/** The page's colours (web/css/app.css): --sky behind it while it loads, --ink for text, --go for what is tapped. */
object Look {
    const val SKY = 0xffefe5cf.toInt()
    const val INK = 0xff22223b.toInt()
    const val GO = 0xff1d6b66.toInt()
    const val PAPER = 0xffffffff.toInt()
}
