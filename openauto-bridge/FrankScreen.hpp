#pragma once

/*
 * Who has the screen.
 *
 * Android Auto's own Exit button is the phone saying "take your screen
 * back" - it sends a VideoFocusRequest with focus_mode UNFOCUSED. On a
 * factory head unit that is the cue to show the car's own display.
 * OpenAuto has nothing to show, so upstream ignores the mode, replies
 * FOCUSED regardless, and leaves its window up. The phone stops
 * sending frames and the screen goes black over a perfectly good
 * instrument cluster.
 *
 * FRANK has something to show. This records which way the phone has
 * asked, and openauto-launcher minimises or restores autoapp's windows
 * to match - so pressing Exit drops you onto the cluster with the
 * session still live, media and turn-by-turn still arriving.
 *
 * WHY A FILE AND NOT A QT CALL
 *
 * Hiding the window from in here would mean touching Qt from the aasdk
 * strand, marshalling onto the GUI thread, and getting it right in
 * code that cannot be compiled or run anywhere but the Pi itself.
 * Minimising from the launcher is the same effect in shell that can be
 * tested, and was proven by hand before a line of this was written.
 *
 * So this stays deliberately dull: one word, atomically, no Qt, no
 * boost, no threads, nothing that can throw into a protocol callback.
 */

namespace frank {

/**
 * Record whether the phone is projecting.
 *
 * Safe to call from any thread and never throws: a failure to write
 * leaves the screen as it is, which is the same as doing nothing.
 */
void setProjecting(bool projecting);

}  // namespace frank
