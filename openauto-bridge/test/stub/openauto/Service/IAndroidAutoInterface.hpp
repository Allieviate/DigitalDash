#pragma once
// Minimal stand-ins matching the real accessor names exactly, so the
// bridge compiles against the same call shapes it will see on the Pi.
#include <cstdint>
#include <memory>
#include <string>
namespace aasdk { namespace proto {
namespace enums {
  namespace ManeuverType { enum Enum { UNKNOWN=0, TURN=4, OFF_RAMP=8, DESTINATION=19 }; }
  namespace ManeuverDirection { enum Enum { UNKNOWN=0, LEFT=1, RIGHT=2, UNSPECIFIED=3 }; }
  namespace DistanceUnit { enum Enum { UNKNOWN=0, METERS=1, FEET=6 }; }
}
namespace messages {
  struct MediaInfoChannelPlaybackData {
    // MediaInfoChannelPlaybackData.proto: the enum is nested in the
    // message, so PlaybackState is scoped here rather than in enums.
    enum PlaybackState { NONE=0, TRACK_CHANGE=1, PLAY=2, PAUSE=3 };
    int state_ = 0; std::string media_source_;
    int track_progress_ = 0;
    PlaybackState playback_state() const { return (PlaybackState)state_; }
    const std::string& media_source() const { return media_source_; }
    int track_progress() const { return track_progress_; }
  };
  struct MediaInfoChannelMetadataData {
    // artist_name, album_name and album_art are optional in the
    // proto, so the generated class has has_* for them and not for
    // track_name. Mirrored here, or the bridge would compile against
    // accessors the real build does not offer.
    std::string track_name_, artist_name_, album_name_;
    bool has_artist_ = false, has_album_ = false;
    int track_length_ = 0;
    const std::string& track_name() const { return track_name_; }
    const std::string& artist_name() const { return artist_name_; }
    const std::string& album_name() const { return album_name_; }
    bool has_artist_name() const { return has_artist_; }
    bool has_album_name() const { return has_album_; }
    int track_length() const { return track_length_; }
  };
  struct NavigationStatus {
    int status_ = 0; int status() const { return status_; }
  };
  struct NavigationTurnEvent {
    std::string street_name_; std::string turnimage_;
    int mt_ = 0, md_ = 0; std::uint32_t ren_ = 0;
    const std::string& street_name() const { return street_name_; }
    const std::string& turnimage() const { return turnimage_; }
    enums::ManeuverType::Enum maneuvertype() const { return (enums::ManeuverType::Enum)mt_; }
    enums::ManeuverDirection::Enum maneuverdirection() const { return (enums::ManeuverDirection::Enum)md_; }
    std::uint32_t roundaboutexitnumber() const { return ren_; }
  };
  struct NavigationDistanceEvent {
    std::uint32_t meters_ = 0, secs_ = 0; int unit_ = 0;
    std::uint32_t meters() const { return meters_; }
    std::uint32_t timetostepseconds() const { return secs_; }
    enums::DistanceUnit::Enum distanceunit() const { return (enums::DistanceUnit::Enum)unit_; }
  };
}}}
namespace openauto { namespace service {
class IAndroidAutoInterface : public std::enable_shared_from_this<IAndroidAutoInterface> {
public:
  virtual ~IAndroidAutoInterface() = default;
  virtual void mediaPlaybackUpdate(const aasdk::proto::messages::MediaInfoChannelPlaybackData&) = 0;
  virtual void mediaMetadataUpdate(const aasdk::proto::messages::MediaInfoChannelMetadataData&) = 0;
  virtual void navigationStatusUpdate(const aasdk::proto::messages::NavigationStatus&) = 0;
  virtual void navigationTurnEvent(const aasdk::proto::messages::NavigationTurnEvent&) = 0;
  virtual void navigationDistanceEvent(const aasdk::proto::messages::NavigationDistanceEvent&) = 0;
};
}}
