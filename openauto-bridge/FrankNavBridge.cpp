#include "FrankNavBridge.hpp"

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <unistd.h>

#include <cstdint>
#include <cstdio>
#include <utility>

#include "OpenautoLog.hpp"

namespace frank {
namespace {

/* A street name is capped well below anything a real road needs.
 * FRANK's backend caps again at 120 characters; this one is about
 * what crosses the wire, not what is displayed. */
constexpr std::size_t STREET_LIMIT = 256;

/* Track, artist and album names, capped the same way and for the same
 * reason: this is about what crosses the wire, not what is shown. The
 * backend caps again before anything reaches the cluster. */
constexpr std::size_t MEDIA_TEXT_LIMIT = 256;

/* How long the same failure stays quiet before it is logged again. */
constexpr auto ERROR_REPEAT_AFTER = std::chrono::seconds(300);

/* Loopback answers at once or refuses at once, so this is not a
 * latency budget. It exists so that a wedged backend - accepting the
 * connection and then never replying - cannot pin the worker thread
 * forever. */
constexpr int SOCKET_TIMEOUT_SECONDS = 2;

/**
 * Keep only well-formed UTF-8, and only so much of it.
 *
 * The name comes off a USB cable and goes into a JSON body. A single
 * malformed byte makes the whole document unparseable, and the
 * symptom of that is not a crash or a log line - it is navigation
 * quietly never working, for one driver, on one route, with nothing
 * anywhere pointing at a street sign as the cause.
 *
 * Whole characters only, so the length cap can never cut one in half
 * and manufacture the exact problem this is here to prevent.
 */
std::string sanitizeUtf8(const std::string& in, std::size_t limit)
{
    std::string out;
    out.reserve(in.size() < limit ? in.size() : limit);

    const auto* p = reinterpret_cast<const unsigned char*>(in.data());
    const std::size_t n = in.size();
    std::size_t i = 0;

    while (i < n && out.size() < limit) {
        const unsigned char c = p[i];
        std::size_t len;
        std::uint32_t cp;

        if (c < 0x80)                { len = 1; cp = c; }
        else if ((c & 0xE0) == 0xC0) { len = 2; cp = c & 0x1Fu; }
        else if ((c & 0xF0) == 0xE0) { len = 3; cp = c & 0x0Fu; }
        else if ((c & 0xF8) == 0xF0) { len = 4; cp = c & 0x07u; }
        else { ++i; continue; }           // stray continuation byte, or 0xF8+

        if (i + len > n) break;           // truncated at the end of the buffer
        if (out.size() + len > limit) break;

        bool ok = true;
        for (std::size_t k = 1; k < len; ++k) {
            const unsigned char cc = p[i + k];
            if ((cc & 0xC0) != 0x80) { ok = false; break; }
            cp = (cp << 6) | (cc & 0x3Fu);
        }
        if (!ok) { ++i; continue; }

        const bool overlong = (len == 2 && cp < 0x80) ||
                              (len == 3 && cp < 0x800) ||
                              (len == 4 && cp < 0x10000);
        const bool surrogate = cp >= 0xD800 && cp <= 0xDFFF;
        if (overlong || surrogate || cp > 0x10FFFF) { i += len; continue; }

        out.append(reinterpret_cast<const char*>(p + i), len);
        i += len;
    }
    return out;
}

/** A JSON string literal, quotes included. */
std::string jsonString(const std::string& s)
{
    std::string out;
    out.reserve(s.size() + 2);
    out += '"';
    for (const unsigned char c : s) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b";  break;
            case '\f': out += "\\f";  break;
            case '\n': out += "\\n";  break;
            case '\r': out += "\\r";  break;
            case '\t': out += "\\t";  break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof buf, "\\u%04x", c);
                    out += buf;
                } else {
                    out += static_cast<char>(c);
                }
        }
    }
    out += '"';
    return out;
}

}  // namespace

NavBridge::NavBridge(std::string host, int port)
    : host_(std::move(host)), port_(port)
{
    thread_ = std::thread(&NavBridge::worker, this);
    OPENAUTO_LOG(info) << "[FrankNavBridge] posting to " << host_ << ":" << port_;
}

NavBridge::~NavBridge()
{
    {
        std::lock_guard<std::mutex> lock(mutex_);
        stop_ = true;
    }
    cv_.notify_all();
    if (thread_.joinable()) thread_.join();
}

void NavBridge::note(const char* what)
{
    const auto now = std::chrono::steady_clock::now();
    if (lastError_ == what && now - lastErrorAt_ < ERROR_REPEAT_AFTER) return;
    lastError_ = what;
    lastErrorAt_ = now;
    OPENAUTO_LOG(warning) << "[FrankNavBridge] " << what << " failed ("
                          << host_ << ":" << port_
                          << ") - further identical failures quiet for 5 min";
}

void NavBridge::clearNote()
{
    if (!lastError_.empty()) {
        OPENAUTO_LOG(info) << "[FrankNavBridge] backend reachable again";
        lastError_.clear();
    }
}

void NavBridge::post(const char* path, const std::string& body)
{
    const int fd = ::socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) { note("socket"); return; }

    timeval tv{};
    tv.tv_sec = SOCKET_TIMEOUT_SECONDS;
    ::setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof tv);
    ::setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(static_cast<std::uint16_t>(port_));
    if (::inet_pton(AF_INET, host_.c_str(), &addr.sin_addr) != 1) {
        ::close(fd);
        note("address");
        return;
    }

    if (::connect(fd, reinterpret_cast<sockaddr*>(&addr), sizeof addr) != 0) {
        ::close(fd);
        note("connect");   // normal for a few seconds after boot
        return;
    }

    std::string request;
    request.reserve(body.size() + 192);
    request += "POST ";
    request += path;
    request += " HTTP/1.1\r\nHost: ";
    request += host_;
    request += "\r\nContent-Type: application/json\r\nContent-Length: ";
    request += std::to_string(body.size());
    request += "\r\nConnection: close\r\n\r\n";
    request += body;

    std::size_t sent = 0;
    while (sent < request.size()) {
        /* MSG_NOSIGNAL: without it, a backend that closes early
         * delivers SIGPIPE, whose default action would take down
         * the whole Android Auto process. */
        const ssize_t n = ::send(fd, request.data() + sent,
                                 request.size() - sent, MSG_NOSIGNAL);
        if (n <= 0) { ::close(fd); note("send"); return; }
        sent += static_cast<std::size_t>(n);
    }

    /* Drain the reply, not out of any interest in it, but so the
     * close is clean: closing with data still unread sends an RST,
     * which the server logs as a broken connection on every single
     * distance event. */
    char sink[512];
    while (::recv(fd, sink, sizeof sink, 0) > 0) {}
    ::close(fd);

    clearNote();
}

void NavBridge::worker()
{
    for (;;) {
        std::string status, turn, distance, metadata, playback;
        {
            std::unique_lock<std::mutex> lock(mutex_);
            cv_.wait(lock, [this] {
                return stop_ || haveStatus_ || haveTurn_ || haveDistance_
                       || haveMetadata_ || havePlayback_;
            });
            if (haveStatus_)   { status   = std::move(status_);   haveStatus_   = false; }
            if (haveTurn_)     { turn     = std::move(turn_);     haveTurn_     = false; }
            if (haveDistance_) { distance = std::move(distance_); haveDistance_ = false; }
            if (haveMetadata_) { metadata = std::move(metadata_); haveMetadata_ = false; }
            if (havePlayback_) { playback = std::move(playback_); havePlayback_ = false; }
            if (stop_ && status.empty() && turn.empty() && distance.empty()
                && metadata.empty() && playback.empty()) return;
        }

        /* Order is not cosmetic. The backend drops any held distance
         * when a new turn arrives, so that a fresh arrow can never
         * wear a stale number. Posting distance first would hand it a
         * number and have it thrown away a millisecond later. */
        if (!status.empty())   post("/api/navigation/status", status);
        if (!turn.empty())     post("/api/navigation/turn", turn);
        if (!distance.empty()) post("/api/navigation/distance", distance);

        /* Metadata before playback, for the same reason turn goes
         * before distance: a track change arrives as a playback
         * state of TRACK_CHANGE followed by the new metadata, and
         * posting the state first would briefly describe the old
         * track as changing to itself. */
        if (!metadata.empty()) post("/api/media/metadata", metadata);
        if (!playback.empty()) post("/api/media/playback", playback);
    }
}

void NavBridge::navigationStatusUpdate(
    const aasdk::proto::messages::NavigationStatus& navStatus)
{
    std::string body = "{\"status\":" + std::to_string(navStatus.status()) + "}";
    {
        std::lock_guard<std::mutex> lock(mutex_);
        status_ = std::move(body);
        haveStatus_ = true;
        /* A status change outranks whatever was queued behind it.
         * Navigation ending means the pending turn is no longer
         * going to happen. */
        haveTurn_ = false;
        haveDistance_ = false;
    }
    cv_.notify_one();
}

void NavBridge::navigationTurnEvent(
    const aasdk::proto::messages::NavigationTurnEvent& turnEvent)
{
    /* turnEvent.turnimage() is a 256x256 bitmap the phone renders for
     * us, and it is ignored: FRANK draws its own arrows so that a
     * turn looks like the rest of the cluster rather than like a
     * screenshot pasted into it. */
    const std::string street = sanitizeUtf8(turnEvent.street_name(), STREET_LIMIT);

    std::string body = "{\"maneuver_type\":";
    body += std::to_string(static_cast<int>(turnEvent.maneuvertype()));
    body += ",\"maneuver_direction\":";
    body += std::to_string(static_cast<int>(turnEvent.maneuverdirection()));
    body += ",\"roundabout_exit\":";
    body += std::to_string(turnEvent.roundaboutexitnumber());
    body += ",\"street_name\":";
    body += jsonString(street);
    body += "}";

    {
        std::lock_guard<std::mutex> lock(mutex_);
        turn_ = std::move(body);
        haveTurn_ = true;
        /* Same reasoning as the backend's: the distance we were
         * holding belonged to the turn this one replaces. */
        haveDistance_ = false;
    }
    cv_.notify_one();
}

void NavBridge::navigationDistanceEvent(
    const aasdk::proto::messages::NavigationDistanceEvent& distanceEvent)
{
    std::string body = "{\"meters\":";
    body += std::to_string(distanceEvent.meters());
    body += ",\"seconds\":";
    body += std::to_string(distanceEvent.timetostepseconds());
    body += ",\"unit\":";
    body += std::to_string(static_cast<int>(distanceEvent.distanceunit()));
    body += "}";

    {
        std::lock_guard<std::mutex> lock(mutex_);
        distance_ = std::move(body);
        haveDistance_ = true;
    }
    cv_.notify_one();
}

void NavBridge::mediaPlaybackUpdate(
    const aasdk::proto::messages::MediaInfoChannelPlaybackData& playback)
{
    /* The raw enum goes over, not a boolean. The backend decides what
     * PLAY, PAUSE, TRACK_CHANGE and NONE mean for the cluster, the
     * same way it owns the meaning of the navigation status enum.
     *
     * track_progress is deliberately left here. It is the one field
     * in either message that is only true at the instant it was sent:
     * a song plays for minutes without another update, so a position
     * forwarded now would be read as current long after it stopped
     * being so. Nothing on the cluster draws a progress bar, and the
     * day something does it will want its own clock rather than a
     * number that quietly ages. */
    std::string body = "{\"state\":";
    body += std::to_string(static_cast<int>(playback.playback_state()));
    body += ",\"source\":";
    body += jsonString(sanitizeUtf8(playback.media_source(), MEDIA_TEXT_LIMIT));
    body += "}";

    {
        std::lock_guard<std::mutex> lock(mutex_);
        playback_ = std::move(body);
        havePlayback_ = true;
    }
    cv_.notify_one();
}

void NavBridge::mediaMetadataUpdate(
    const aasdk::proto::messages::MediaInfoChannelMetadataData& metadata)
{
    /* artist_name and album_name are optional in the message, and a
     * protobuf hands back an empty string for an absent optional
     * rather than failing - so an unset artist and an artist the app
     * genuinely sent as "" are the same thing here. Both are nothing
     * worth drawing, so neither is treated as a value.
     *
     * album_art is skipped; see the header. */
    const std::string title =
        sanitizeUtf8(metadata.track_name(), MEDIA_TEXT_LIMIT);
    const std::string artist = metadata.has_artist_name()
        ? sanitizeUtf8(metadata.artist_name(), MEDIA_TEXT_LIMIT) : std::string();
    const std::string album = metadata.has_album_name()
        ? sanitizeUtf8(metadata.album_name(), MEDIA_TEXT_LIMIT) : std::string();

    std::string body = "{\"title\":";
    body += jsonString(title);
    body += ",\"artist\":";
    body += jsonString(artist);
    body += ",\"album\":";
    body += jsonString(album);
    body += "}";

    {
        std::lock_guard<std::mutex> lock(mutex_);
        metadata_ = std::move(body);
        haveMetadata_ = true;
    }
    cv_.notify_one();
}

}  // namespace frank
