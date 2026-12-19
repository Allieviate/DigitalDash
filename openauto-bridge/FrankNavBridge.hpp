/*
 * FRANK's side of Android Auto.
 *
 * openDsh's OpenAuto already decodes channel 11 and hands every
 * navigation event to an IAndroidAutoInterface. That interface is a
 * supported extension point, not a seam to be prised open, so nothing
 * inside OpenAuto is modified here: this implements the interface and
 * posts what arrives to FRANK's backend, which already knows what to
 * do with it.
 *
 * Two constraints shape everything below.
 *
 * These callbacks run on OpenAuto's io_service strand - the same one
 * carrying video and audio for the projected session. Blocking in one
 * of them stalls Android Auto itself. So nothing here does any I/O on
 * the calling thread; a worker does it.
 *
 * And the street name arrives over a USB cable from a device we do
 * not control, on its way into a JSON body. It is sanitised before it
 * goes anywhere near one.
 */

#pragma once

#include <chrono>
#include <condition_variable>
#include <mutex>
#include <string>
#include <thread>

#include "openauto/Service/IAndroidAutoInterface.hpp"

namespace frank {

class NavBridge : public openauto::service::IAndroidAutoInterface
{
public:
    explicit NavBridge(std::string host = "127.0.0.1", int port = 8001);
    ~NavBridge() override;

    NavBridge(const NavBridge&) = delete;
    NavBridge& operator=(const NavBridge&) = delete;

    /* Media comes down the same interface as navigation, on its own
     * channel. metadata carries the track, playback carries whether
     * it is playing and which app it came from.
     *
     * album_art is not forwarded. It is a bitmap the phone encodes
     * per track, the cluster shows the title and artist as text in
     * its own type, and pushing an image through a JSON POST on the
     * thread that also carries turn arrows is a cost with nothing on
     * the other side of it. */
    void mediaPlaybackUpdate(
        const aasdk::proto::messages::MediaInfoChannelPlaybackData& playback) override;
    void mediaMetadataUpdate(
        const aasdk::proto::messages::MediaInfoChannelMetadataData& metadata) override;

    void navigationStatusUpdate(
        const aasdk::proto::messages::NavigationStatus& navStatus) override;
    void navigationTurnEvent(
        const aasdk::proto::messages::NavigationTurnEvent& turnEvent) override;
    void navigationDistanceEvent(
        const aasdk::proto::messages::NavigationDistanceEvent& distanceEvent) override;

private:
    void worker();
    void post(const char* path, const std::string& body);
    void note(const char* what);
    void clearNote();

    const std::string host_;
    const int port_;

    std::mutex mutex_;
    std::condition_variable cv_;
    bool stop_ = false;

    /* One slot per event type rather than a queue, and the newest
     * value wins.
     *
     * Distance events arrive about once a second, so a queue would
     * normally never grow. The case that matters is the backend
     * being slow or down: a queue would then accumulate turns that
     * are already in the past, and drain them onto the dash in
     * sequence once it recovered. These slots cannot do that. They
     * are bounded by construction, and what survives a stall is the
     * only thing worth showing - the latest. */
    bool haveStatus_ = false;
    bool haveTurn_ = false;
    bool haveDistance_ = false;
    bool haveMetadata_ = false;
    bool havePlayback_ = false;
    std::string status_;
    std::string turn_;
    std::string distance_;
    std::string metadata_;
    std::string playback_;

    /* An unreachable backend is normal for the first few seconds
     * after boot, and would otherwise fill the journal at 1Hz for as
     * long as it stayed down. */
    std::string lastError_;
    std::chrono::steady_clock::time_point lastErrorAt_{};

    std::thread thread_;
};

}  // namespace frank
