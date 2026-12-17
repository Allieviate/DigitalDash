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
  struct MediaInfoChannelPlaybackData {};
  struct MediaInfoChannelMetadataData {};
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
