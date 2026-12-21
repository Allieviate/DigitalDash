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
 * WHY HEADER-ONLY
 *
 * Its one caller is VideoService.cpp, which belongs to the openauto
 * *library* target, not the autoapp executable. The first version of
 * this shipped a .cpp alongside FrankNavBridge in autoapp/ and added
 * it to autoapp's CMakeLists - and the build died at
 *
 *     openauto/Service/VideoService.cpp:21:10: fatal error:
 *     FrankScreen.hpp: No such file or directory
 *
 * because the library target cannot see autoapp's sources. It can see
 * ${CMAKE_SOURCE_DIR}/include, which it is given explicitly, so the
 * header lives there and carries its own implementation. No second
 * target to add, no CMakeLists for the library to patch, and nothing
 * to go wrong at link time.
 *
 * So this stays deliberately dull: one word, atomically, no Qt, no
 * boost, no threads, nothing that can throw into a protocol callback.
 */

#include <cstdio>      // rename
#include <cstdlib>
#include <cstring>

#include <fcntl.h>
#include <unistd.h>

namespace frank {
namespace detail {

inline const char* statePath()
{
    const char* fromEnv = std::getenv("FRANK_OPENAUTO_FOCUS");
    return (fromEnv != nullptr && *fromEnv != '\0')
        ? fromEnv
        : "/tmp/frank-openauto.focus";
}

/* Write, then rename.
 *
 * The launcher polls this file once a second and acts on it by
 * minimising or restoring the window the driver is looking at. A
 * partially written file read at the wrong moment would be a word
 * neither side meant, so the rename makes the change atomic: a reader
 * sees the old contents or the new ones and never a half of either. */
inline bool writeAtomically(const char* path, const char* word,
                            std::size_t length)
{
    char temporary[512];
    const std::size_t pathLength = std::strlen(path);
    if (pathLength + 5 >= sizeof(temporary)) {
        return false;
    }
    std::memcpy(temporary, path, pathLength);
    std::memcpy(temporary + pathLength, ".tmp", 5);

    const int fd = ::open(temporary, O_WRONLY | O_CREAT | O_TRUNC, 0644);
    if (fd < 0) {
        return false;
    }

    std::size_t written = 0;
    while (written < length) {
        const ssize_t n = ::write(fd, word + written, length - written);
        if (n <= 0) {
            ::close(fd);
            ::unlink(temporary);
            return false;
        }
        written += static_cast<std::size_t>(n);
    }

    ::close(fd);
    if (::rename(temporary, path) != 0) {
        ::unlink(temporary);
        return false;
    }
    return true;
}

}  // namespace detail

/**
 * Record whether the phone is projecting.
 *
 * Safe to call from any thread and never throws: a failure to write
 * leaves the screen as it is, which is the same as doing nothing.
 */
inline void setProjecting(bool projecting)
{
    /* No logging and no throwing. This runs inside a protocol
     * callback on the aasdk strand, where an exception would take the
     * video channel down with it - and losing the screen is a far
     * worse outcome than a window that failed to minimise. */
    static const char kProjecting[] = "projecting\n";
    static const char kBackground[] = "background\n";

    const char* word = projecting ? kProjecting : kBackground;
    const std::size_t length = projecting
        ? sizeof(kProjecting) - 1
        : sizeof(kBackground) - 1;

    (void)detail::writeAtomically(detail::statePath(), word, length);
}

}  // namespace frank
