#!/usr/bin/env python3
"""Make OpenAuto honour the phone when it hands the screen back.

Android Auto's Exit button is the phone saying "take your screen back".
It arrives as a VideoFocusRequest with focus_mode UNFOCUSED, and
upstream's handler is this, in full:

    void VideoService::onVideoFocusRequest(const VideoFocusRequest& request)
    {
        OPENAUTO_LOG(info) << "... focus mode: " << request.focus_mode();
        this->sendVideoFocusIndication();
        channel_->receive(this->shared_from_this());
    }

It logs the mode the phone asked for and then throws it away:
sendVideoFocusIndication always answers FOCUSED, unconditionally. On a
factory head unit UNFOCUSED is the cue to show the car's own display -
OpenAuto has nothing to show, so it keeps its window up, the phone
stops sending frames, and a black rectangle sits over a working
instrument cluster. Confirmed from the Pi's own log:

    video focus request, display index: 0, focus mode: 1   session start
    video focus request, display index: 0, focus mode: 2   Exit pressed

This changes two things:

  the reply carries the mode the phone asked for, rather than always
  claiming focus

  frank::setProjecting records which way it went, and
  openauto-launcher minimises or restores autoapp's windows to match

The window is not touched from here. Doing that would mean driving Qt
from the aasdk strand, marshalling onto the GUI thread, in code that
can only be compiled on the Pi. The launcher does it in shell with
xdotool, which was proven by hand before any of this was written, and
which can be tested.

    python3 openauto-bridge/patch_videofocus.py /opt/openauto/openauto
"""

import shutil
import sys
from pathlib import Path

BACKUP_SUFFIX = ".frank-backup"
MARKER = "frank::setProjecting"

HPP_BEFORE = "    void sendVideoFocusIndication();"
HPP_AFTER = ("    void sendVideoFocusIndication("
             "aasdk::proto::enums::VideoFocusMode::Enum mode);")

INCLUDE_BEFORE = '#include "openauto/Service/VideoService.hpp"'
INCLUDE_AFTER = ('#include "openauto/Service/VideoService.hpp"\n'
                 '#include "FrankScreen.hpp"')

# The initial indication, sent once the channel is set up. That one is
# genuinely "I have the screen", so it keeps FOCUSED - but the bind
# now has to pass it explicitly, because the function takes an
# argument. A default argument would not do: std::bind does not use
# them.
BIND_BEFORE = ("    promise->then(std::bind(&VideoService::sendVideoFocusIndication,"
               " this->shared_from_this()),")
BIND_AFTER = ("    promise->then(std::bind(&VideoService::sendVideoFocusIndication,"
              " this->shared_from_this(),\n"
              "                            aasdk::proto::enums::VideoFocusMode::FOCUSED),")

HANDLER_BEFORE = """    this->sendVideoFocusIndication();
    channel_->receive(this->shared_from_this());
}"""

HANDLER_AFTER = """    // FRANK: answer what was asked, not always FOCUSED.
    //
    // UNFOCUSED is the phone handing the screen back - its Exit
    // button. Upstream logs the mode and then replies FOCUSED
    // regardless, so the window stays up over the cluster showing
    // nothing. Record which way it went; openauto-launcher minimises
    // or restores the windows to match.
    const bool projecting =
        request.focus_mode() == aasdk::proto::enums::VideoFocusMode::FOCUSED;
    frank::setProjecting(projecting);

    this->sendVideoFocusIndication(request.focus_mode());
    channel_->receive(this->shared_from_this());
}"""

SEND_BEFORE = """void VideoService::sendVideoFocusIndication()
{
    OPENAUTO_LOG(info) << "[VideoService] video focus indication.";

    aasdk::proto::messages::VideoFocusIndication videoFocusIndication;
    videoFocusIndication.set_focus_mode(aasdk::proto::enums::VideoFocusMode::FOCUSED);
    videoFocusIndication.set_unrequested(false);"""

SEND_AFTER = """void VideoService::sendVideoFocusIndication(aasdk::proto::enums::VideoFocusMode::Enum mode)
{
    OPENAUTO_LOG(info) << "[VideoService] video focus indication, mode: " << mode;

    aasdk::proto::messages::VideoFocusIndication videoFocusIndication;
    videoFocusIndication.set_focus_mode(mode);
    videoFocusIndication.set_unrequested(false);"""


def patch(path: Path, pairs) -> bool:
    text = path.read_text()
    if MARKER in text or all(after in text for _, after in pairs):
        return False

    for before, after in pairs:
        if before not in text:
            sys.exit(f"{path}: cannot find the text to replace:\n  {before[:80]}")
        text = text.replace(before, after, 1)

    backup = path.with_suffix(path.suffix + BACKUP_SUFFIX)
    if not backup.exists():
        shutil.copy2(path, backup)
    path.write_text(text)
    return True


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: patch_videofocus.py <openauto-tree>")
    tree = Path(sys.argv[1])

    hpp = tree / "include" / "openauto" / "Service" / "VideoService.hpp"
    cpp = tree / "openauto" / "Service" / "VideoService.cpp"
    for p in (hpp, cpp):
        if not p.is_file():
            sys.exit(f"not an openauto tree: {p} missing")

    did_hpp = patch(hpp, [(HPP_BEFORE, HPP_AFTER)])
    did_cpp = patch(cpp, [
        (INCLUDE_BEFORE, INCLUDE_AFTER),
        (BIND_BEFORE, BIND_AFTER),
        (HANDLER_BEFORE, HANDLER_AFTER),
        (SEND_BEFORE, SEND_AFTER),
    ])

    if did_hpp or did_cpp:
        print("  video focus patched (Exit now hands the screen back)")
    else:
        print("  video focus already patched")


if __name__ == "__main__":
    main()
