#include "FrankScreen.hpp"

#include <cstdio>      // rename
#include <cstdlib>
#include <cstring>

#include <fcntl.h>
#include <unistd.h>

namespace {

const char* statePath()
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
bool writeAtomically(const char* path, const char* word, std::size_t length)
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

}  // namespace

namespace frank {

void setProjecting(bool projecting)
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

    (void)writeAtomically(statePath(), word, length);
}

}  // namespace frank
