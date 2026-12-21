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

HPP_INCLUDE_BEFORE = "#include <memory>"
HPP_INCLUDE_AFTER = ("#include <csignal>\n"
                     "#include <memory>\n"
                     "#include <boost/asio/signal_set.hpp>")

HPP_BEFORE = "    void sendVideoFocusIndication();"
HPP_AFTER = (
    "    // unrequested marks a change the head unit started itself,\n"
    "    // rather than one the phone asked for. That is how FRANK's\n"
    "    // Android Auto button takes the screen back: the phone let go\n"
    "    // and is not sending frames, so showing the window again\n"
    "    // would only show a frozen one until this says otherwise.\n"
    "    void sendVideoFocusIndication("
    "aasdk::proto::enums::VideoFocusMode::Enum mode, bool unrequested);\n"
    "    void waitForScreenRequest();")

# Declared last so the constructor's initialiser list stays in member
# order - the compiler warns otherwise, and openauto builds warnings-hot.
HPP_MEMBER_BEFORE = "    int32_t session_;"
HPP_MEMBER_AFTER = ("    int32_t session_;\n"
                    "    boost::asio::signal_set focusSignals_;")

INCLUDE_BEFORE = '#include "openauto/Service/VideoService.hpp"'
# Not "FrankScreen.hpp". VideoService.cpp belongs to the openauto
# *library* target, which cannot see autoapp's sources - the first
# version of this put the header there and the build died with
# "FrankScreen.hpp: No such file or directory". The library is given
# ${CMAKE_SOURCE_DIR}/include explicitly, so that is where it goes.
INCLUDE_AFTER = ('#include "openauto/Service/VideoService.hpp"\n'
                 '#include "openauto/FrankScreen.hpp"')

# The initial indication, sent once the channel is set up. That one is
# genuinely "I have the screen", so it keeps FOCUSED - but the bind
# now has to pass it explicitly, because the function takes an
# argument. A default argument would not do: std::bind does not use
# them.
BIND_BEFORE = ("    promise->then(std::bind(&VideoService::sendVideoFocusIndication,"
               " this->shared_from_this()),")
BIND_AFTER = ("    promise->then(std::bind(&VideoService::sendVideoFocusIndication,"
              " this->shared_from_this(),\n"
              "                            aasdk::proto::enums::VideoFocusMode::FOCUSED,"
              " false),")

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

    this->sendVideoFocusIndication(request.focus_mode(), false);
    channel_->receive(this->shared_from_this());
}"""

SEND_BEFORE = """void VideoService::sendVideoFocusIndication()
{
    OPENAUTO_LOG(info) << "[VideoService] video focus indication.";

    aasdk::proto::messages::VideoFocusIndication videoFocusIndication;
    videoFocusIndication.set_focus_mode(aasdk::proto::enums::VideoFocusMode::FOCUSED);
    videoFocusIndication.set_unrequested(false);"""

SEND_AFTER = """void VideoService::waitForScreenRequest()
{
    // FRANK: SIGUSR1 means "the driver pressed the Android Auto
    // button on the cluster".
    //
    // aasdk's video channel can only send an indication, never a
    // request - there is no sendVideoFocusRequest - so taking the
    // screen back is announced rather than asked for, which is what
    // the unrequested flag is for.
    //
    // A signal rather than a polled file because the io_service can
    // wait on one without a timer, and openauto-launcher already
    // knows autoapp's pid. Re-armed after every press.
    focusSignals_.async_wait(strand_.wrap(
        [this, self = this->shared_from_this()]
        (const boost::system::error_code& error, int) {
            if (error) {
                return;
            }
            OPENAUTO_LOG(info) << "[VideoService] FRANK: taking the screen back";
            this->sendVideoFocusIndication(
                aasdk::proto::enums::VideoFocusMode::FOCUSED, true);
            frank::setProjecting(true);
            this->waitForScreenRequest();
        }));
}

void VideoService::sendVideoFocusIndication(aasdk::proto::enums::VideoFocusMode::Enum mode, bool unrequested)
{
    OPENAUTO_LOG(info) << "[VideoService] video focus indication, mode: " << mode
                       << ", unrequested: " << unrequested;

    aasdk::proto::messages::VideoFocusIndication videoFocusIndication;
    videoFocusIndication.set_focus_mode(mode);
    videoFocusIndication.set_unrequested(unrequested);"""

# The constructor gains the signal set, and start() arms it.
CTOR_BEFORE = """    , videoOutput_(std::move(videoOutput))
    , session_(-1)"""
CTOR_AFTER = """    , videoOutput_(std::move(videoOutput))
    , session_(-1)
    , focusSignals_(ioService, SIGUSR1)"""

START_BEFORE = """        OPENAUTO_LOG(info) << "[VideoService] start.";
        channel_->receive(this->shared_from_this());"""
START_AFTER = """        OPENAUTO_LOG(info) << "[VideoService] start.";
        this->waitForScreenRequest();
        channel_->receive(this->shared_from_this());"""


def patch(path: Path, pairs) -> bool:
    """Apply every replacement, always starting from the pristine file.

    Working from the backup rather than from whatever the last run
    left is what makes this re-runnable. Matching is on the text
    upstream ships, so once a run has replaced a line a second run
    would find nothing to match - and a correction made here would
    never reach the Pi.

    That is not hypothetical: the first version of this wrote the
    wrong include path, and a tree already carrying it could not be
    fixed by running the script again.
    """
    backup = path.with_suffix(path.suffix + BACKUP_SUFFIX)
    source = backup if backup.exists() else path
    text = source.read_text()

    for before, after in pairs:
        if before not in text:
            sys.exit(f"{path}: cannot find the text to replace:\n  {before[:80]}")
        text = text.replace(before, after, 1)

    if not backup.exists():
        shutil.copy2(path, backup)
    if text == path.read_text():
        return False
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

    did_hpp = patch(hpp, [
        (HPP_INCLUDE_BEFORE, HPP_INCLUDE_AFTER),
        (HPP_BEFORE, HPP_AFTER),
        (HPP_MEMBER_BEFORE, HPP_MEMBER_AFTER),
    ])
    did_cpp = patch(cpp, [
        (INCLUDE_BEFORE, INCLUDE_AFTER),
        (CTOR_BEFORE, CTOR_AFTER),
        (START_BEFORE, START_AFTER),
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
