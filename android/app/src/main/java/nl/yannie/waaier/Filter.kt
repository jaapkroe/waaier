package nl.yannie.waaier

/** One of requestDevice's filters: every service in it announced, and the name or its start if it gives one. */
class Filter(services: List<String>, private val name: String?, private val prefix: String?) {
    private val services = services.map { it.lowercase() }

    fun matches(name: String?, services: Set<String>): Boolean =
        this.services.all { it in services } && (this.name == null || name == this.name) && (prefix == null || (name ?: "").startsWith(prefix))
}
