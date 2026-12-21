package expo.modules.asyncstoragereader

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads a value from AsyncStorage's database in pieces. AsyncStorage reads a
 * value whole, and Android hands back no row over 2 MB, so a bigger value can
 * be written but never read.
 */
class AsyncStorageReaderModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() =
    ModuleDefinition {
      Name("AsyncStorageReader")

      AsyncFunction("readAsync") { key: String -> read(key) }
    }

  /** Null when there's no such value. */
  private fun read(key: String): String? {
    val path = context.getDatabasePath(DATABASE)
    if (!path.exists()) return null
    // Read-only, beside AsyncStorage's own connection.
    SQLiteDatabase.openDatabase(path.path, null, SQLiteDatabase.OPEN_READONLY).use { db ->
      val length = lengthOf(db, key) ?: return null
      val value = StringBuilder()
      var start = 1L
      while (start <= length) {
        db.rawQuery("SELECT substr($VALUE, $start, $PIECE) FROM $TABLE WHERE $KEY = ?", arrayOf(key)).use { cursor ->
          check(cursor.moveToFirst()) { "The value went while it was read" }
          value.append(cursor.getString(0))
        }
        start += PIECE
      }
      return value.toString()
    }
  }

  /** In characters, as substr counts them. */
  private fun lengthOf(
    db: SQLiteDatabase,
    key: String,
  ): Long? =
    db.rawQuery("SELECT length($VALUE) FROM $TABLE WHERE $KEY = ?", arrayOf(key)).use { cursor ->
      if (cursor.moveToFirst()) cursor.getLong(0) else null
    }

  companion object {
    // As @react-native-async-storage/async-storage names them.
    private const val DATABASE = "RKStorage"
    private const val TABLE = "catalystLocalStorage"
    private const val KEY = "key"
    private const val VALUE = "value"

    /** In characters. At four bytes a character at most, a piece is 1 MB or less. */
    private const val PIECE = 256 * 1024
  }
}
