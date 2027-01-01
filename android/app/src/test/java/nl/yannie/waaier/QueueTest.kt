package nl.yannie.waaier

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A device is asked one thing at a time, every question gets one answer, and one that never answers holds nobody. */
class QueueTest {
    private var now = 0L
    private val timers = ArrayList<Pair<Long, () -> Unit>>()
    private val queue = Queue { ms, then -> timers.add(now + ms to then) }
    private val said = ArrayList<String>()
    private fun reply(name: String): Reply = { value, error -> said.add("$name: ${error ?: value}") }

    private fun pass(ms: Long) {
        val end = now + ms
        while (true) {
            val t = timers.filter { it.first <= end }.minByOrNull { it.first } ?: break
            timers.remove(t)
            now = t.first
            t.second()
        }
        now = end
    }

    @Test
    fun oneAtATime() {
        val asked = ArrayList<String>()
        for (k in listOf("a", "b", "c")) queue.add(k, reply(k)) { asked.add(k) }
        assertEquals(listOf("a"), asked)
        assertFalse("an answer to nothing asked", queue.came("b", 2))
        assertTrue(queue.came("a", 1))
        assertEquals(listOf("a", "b"), asked)
        queue.came("b", null, "NetworkError: no")
        queue.came("c", 3)
        assertEquals(listOf("a: 1", "b: NetworkError: no", "c: 3"), said)
    }

    @Test
    fun askedFromAnAnswer() {
        queue.add("a", { v, _ -> said.add("a: $v"); queue.add("c", reply("c")) { true } }) { true }
        queue.add("b", reply("b")) { true }
        queue.came("a", 1)
        assertFalse("b goes first", queue.came("c", 3))
        queue.came("b", 2)
        queue.came("c", 3)
        assertEquals(listOf("a: 1", "b: 2", "c: 3"), said)
    }

    @Test
    fun noAnswerHoldsNobody() {
        queue.add("a", reply("a")) { true }
        queue.add("b", reply("b")) { true }
        pass(Queue.PATIENCE)
        assertEquals(1, said.size)
        assertTrue(said[0].startsWith("a: NetworkError"))
        assertFalse("too late", queue.came("a", 1))
        queue.came("b", 2)
        pass(2 * Queue.PATIENCE)
        assertEquals("b: 2", said[1])
        assertEquals(2, said.size)
    }

    @Test
    fun busyIsAskedAgain() {
        var tries = 0
        queue.add("a", reply("a")) { ++tries == 3 }
        pass(2 * Queue.BUSY)
        assertEquals(3, tries)
        queue.came("a", 1)
        queue.add("b", reply("b")) { false }
        pass(Queue.TRIES * Queue.BUSY)
        assertEquals(listOf("a: 1", "b: NetworkError: GATT operation failed."), said)
    }

    @Test
    fun aDeviceThatIsGoneAnswersAll() {
        for (k in listOf("a", "b")) queue.add(k, reply(k)) { true }
        queue.clear("NetworkError: gone")
        assertEquals(listOf("a: NetworkError: gone", "b: NetworkError: gone"), said)
        pass(2 * Queue.PATIENCE)
        assertEquals(2, said.size)
    }

    @Test
    fun filters() {
        val ftms = "00001826-0000-1000-8000-00805f9b34fb"
        assertTrue(Filter(listOf(ftms.uppercase()), null, null).matches(null, setOf(ftms)))
        assertFalse(Filter(listOf(ftms), null, null).matches("Tacx", emptySet()))
        assertTrue(Filter(emptyList(), null, "Tacx").matches("Tacx Neo 2T", emptySet()))
        assertFalse(Filter(emptyList(), null, "Tacx").matches(null, setOf(ftms)))
        assertFalse(Filter(emptyList(), "Neo", null).matches("Neo 2", emptySet()))
    }

    @Test
    fun aFileNameStaysInItsFolder() {
        assertEquals("a.fit", Files.name("../../a.fit"))
        assertEquals("rit 8-30.fit", Files.name("rit 8:30.fit"))
        for (bad in listOf("", "..", "a/..", "/")) assertEquals("indoor-tourist", Files.name(bad))
    }
}
