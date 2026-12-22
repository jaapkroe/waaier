package nl.yannie.waaier

/** An answer to the page: a value, or an error as "NameError: message" (app/bridge.js). */
typealias Reply = (Any?, String?) -> Unit

/**
 * What one device is asked, one thing after the other: Android drops a call
 * to a device while the one before has no answer yet, without a word. Each
 * has a key; the answer that comes with that key ends it and starts the
 * next. One that never comes ends by itself, so the others are not held.
 * later: runs something after so many milliseconds, on the same thread.
 */
class Queue(private val later: (Long, () -> Unit) -> Unit) {
    private class Step(val key: String, val start: () -> Boolean, val reply: Reply) {
        var tries = 0
    }

    private val waiting = ArrayDeque<Step>()
    private var now: Step? = null

    /** start: asks Android, false when it does not take it. */
    fun add(key: String, reply: Reply, start: () -> Boolean) {
        waiting.addLast(Step(key, start, reply))
        if (now == null) next()
    }

    /** The answer to what was asked last. False when that was not it: news, or an answer that came too late. */
    fun came(key: String, value: Any?, error: String? = null): Boolean {
        val step = now?.takeIf { it.key == key } ?: return false
        now = null
        step.reply(value, error)
        if (now == null) next()
        return true
    }

    /** The device is gone: everything still waiting gets this error. */
    fun clear(error: String) {
        val all = listOfNotNull(now) + waiting
        now = null
        waiting.clear()
        for (step in all) step.reply(null, error)
    }

    private fun next() {
        val step = waiting.removeFirstOrNull() ?: return
        now = step
        go(step)
    }

    private fun go(step: Step) {
        if (now !== step) return
        if (step.start()) {
            later(PATIENCE) { if (now === step) came(step.key, null, "NetworkError: The device does not answer.") }
        } else if (++step.tries < TRIES) {
            later(BUSY) { go(step) }
        } else {
            came(step.key, null, "NetworkError: GATT operation failed.")
        }
    }

    companion object {
        /** Longer than the page waits for a step (STEP_MS in web/js/ble/sensors.js). */
        const val PATIENCE = 10_000L
        /** Android says it is busy, with an answer that came too late, say: asked again soon. */
        const val BUSY = 60L
        const val TRIES = 5
    }
}
