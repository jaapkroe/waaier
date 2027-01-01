package nl.yannie.waaier

import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.IOException

/** What the page shares or saves (app/bridge.js): a ride's FIT file, a backup, a link. */
class Files(private val context: Context) {
    private val folder = File(context.cacheDir, "share") // res/xml/files.xml

    init { folder.deleteRecursively() } // of the time before: who got them has had them

    private class Given(val name: String, val type: String, val data: ByteArray)

    private fun files(m: JSONObject) = m.optJSONArray("files").objects().map {
        Given(name(it.optString("name")), it.optString("type").ifEmpty { "application/octet-stream" }, Base64.decode(it.getString("data"), Base64.DEFAULT))
    }

    /** navigator.share: the share sheet, with the page's files written out under their names. */
    fun share(m: JSONObject): Intent {
        val files = files(m)
        val uris = ArrayList(files.map { f ->
            val to = File(folder, "${System.nanoTime()}").apply { mkdirs() }.resolve(f.name)
            to.writeBytes(f.data)
            FileProvider.getUriForFile(context, context.packageName + ".files", to)
        })
        val words = listOfNotNull(m.text("text") ?: m.text("title"), m.text("url")).joinToString("\n")
        val send = Intent(if (uris.size > 1) Intent.ACTION_SEND_MULTIPLE else Intent.ACTION_SEND)
        send.type = files.map { it.type }.distinct().singleOrNull() ?: if (files.isEmpty()) "text/plain" else "*/*"
        if (words.isNotEmpty()) send.putExtra(Intent.EXTRA_TEXT, words)
        m.text("title")?.let { send.putExtra(Intent.EXTRA_SUBJECT, it) }
        if (uris.size == 1) send.putExtra(Intent.EXTRA_STREAM, uris[0]) else if (uris.size > 1) send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
        if (uris.isNotEmpty()) {
            send.clipData = ClipData("", arrayOf(send.type), ClipData.Item(uris[0])).apply { for (u in uris.drop(1)) addItem(ClipData.Item(u)) }
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return Intent.createChooser(send, null)
    }

    /** What the page downloads, in the phone's Downloads. */
    fun save(m: JSONObject) {
        for (f in files(m)) {
            val about = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, f.name)
                put(MediaStore.Downloads.MIME_TYPE, f.type)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val to: Uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, about) ?: throw IOException("Downloads")
            context.contentResolver.openOutputStream(to)?.use { it.write(f.data) } ?: throw IOException("Downloads")
            context.contentResolver.update(to, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        }
    }

    companion object {
        /** A name for a file: the last part, nothing that climbs out of the folder. */
        fun name(asked: String): String =
            asked.substringAfterLast('/').substringAfterLast('\\').replace(':', '-').takeUnless { it.isEmpty() || it == "." || it == ".." } ?: "indoor-tourist"
    }
}
