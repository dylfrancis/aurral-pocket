package expo.modules.screenfade

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.View
import android.view.animation.DecelerateInterpolator
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val DURATION_MS = 300L

/** A picture JS never reveals, as after a reload, fades by itself. */
private const val LONGEST_COVER_MS = 1000L

/**
 * Fades the whole screen, native bars and controls included, from how it
 * looked to how it looks once JS has redrawn it.
 */
class ScreenFadeModule : Module() {
  /** Drawn over the window's content, outside its layout and its touches. */
  private class Picture(private val view: View, bitmap: Bitmap) {
    private val drawable =
      BitmapDrawable(view.resources, bitmap).apply { setBounds(0, 0, view.width, view.height) }
    private var fade: ValueAnimator? = null

    val isFading: Boolean
      get() = fade != null

    init {
      view.overlay.add(drawable)
    }

    fun fadeOut(onEnd: () -> Unit) {
      fade =
        ValueAnimator.ofInt(255, 0).apply {
          duration = DURATION_MS
          interpolator = DecelerateInterpolator()
          addUpdateListener { drawable.alpha = it.animatedValue as Int }
          addListener(
            object : AnimatorListenerAdapter() {
              override fun onAnimationEnd(animation: Animator) {
                view.overlay.remove(drawable)
                onEnd()
              }
            }
          )
          start()
        }
    }

    fun remove() {
      fade?.cancel()
      view.overlay.remove(drawable)
    }
  }

  private val handler = Handler(Looper.getMainLooper())

  /** Main thread only, as the rest is. */
  private var picture: Picture? = null

  override fun definition() =
    ModuleDefinition {
      Name("ScreenFade")

      AsyncFunction("cover") { promise: Promise -> cover(promise) }.runOnQueue(Queues.MAIN)

      AsyncFunction("reveal") { reveal() }.runOnQueue(Queues.MAIN)
    }

  private fun cover(promise: Promise) {
    val window = appContext.currentActivity?.window
    val view = window?.peekDecorView()
    if (
      // PixelCopy and the animation setting are both Android 8's.
      Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
        window == null ||
        view == null ||
        !view.isShown ||
        view.width == 0 ||
        !ValueAnimator.areAnimatorsEnabled()
    ) {
      promise.resolve(false)
      return
    }
    val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
    try {
      // What's on screen now, so a fade that's still running goes on from
      // where it got to.
      PixelCopy.request(
        window,
        bitmap,
        { result ->
          val copied = result == PixelCopy.SUCCESS && view.isAttachedToWindow
          if (copied) lay(Picture(view, bitmap))
          promise.resolve(copied)
        },
        handler,
      )
    } catch (_: IllegalArgumentException) {
      // The window has nothing drawn, as while the app is being closed.
      promise.resolve(false)
    }
  }

  private fun lay(next: Picture) {
    picture?.remove()
    picture = next
    handler.postDelayed({ if (picture === next) reveal() }, LONGEST_COVER_MS)
  }

  private fun reveal() {
    val fading = picture?.takeUnless { it.isFading } ?: return
    // Let go of after, as its bitmap is the size of the screen.
    fading.fadeOut { if (picture === fading) picture = null }
  }
}
