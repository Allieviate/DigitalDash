#include "FrankNavBridge.hpp"
#include <chrono>
#include <thread>
#include <iostream>
using namespace aasdk::proto::messages;
static void settle(int ms=400){ std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
int main(int argc, char** argv) {
    int port = argc > 1 ? atoi(argv[1]) : 8099;
    frank::NavBridge b("127.0.0.1", port);

    NavigationStatus st; st.status_ = 1; b.navigationStatusUpdate(st); settle();

    NavigationTurnEvent t;
    t.mt_ = 4; t.md_ = 1; t.ren_ = 0; t.street_name_ = "Main St";
    b.navigationTurnEvent(t); settle();

    NavigationDistanceEvent d; d.meters_ = 402; d.secs_ = 48; d.unit_ = 6;
    b.navigationDistanceEvent(d); settle();

    // nasty: quotes, backslash, newline, tab, NUL
    NavigationTurnEvent t2; t2.mt_ = 4; t2.md_ = 2;
    t2.street_name_ = std::string("He said \"go\"\\ now\n\tX") + '\0' + "Y";
    b.navigationTurnEvent(t2); settle();

    // valid UTF-8 with accents
    NavigationTurnEvent t3; t3.mt_ = 4; t3.md_ = 1;
    t3.street_name_ = "Calle Peñasco / Café Münster 日本";
    b.navigationTurnEvent(t3); settle();

    // invalid UTF-8: lone continuation, truncated 3-byte, overlong, surrogate
    NavigationTurnEvent t4; t4.mt_ = 4; t4.md_ = 1;
    t4.street_name_ = std::string("A\x80" "B\xE2\x82" "C\xC0\xAF" "D\xED\xA0\x80" "E");
    b.navigationTurnEvent(t4); settle();

    // very long
    NavigationTurnEvent t5; t5.mt_ = 4; t5.md_ = 1;
    t5.street_name_ = std::string(5000, 'Z');
    b.navigationTurnEvent(t5); settle();

    // flood: 500 distance events as fast as possible. must not block.
    auto t0 = std::chrono::steady_clock::now();
    for (int i = 0; i < 500; ++i) { d.meters_ = 1000 - i; b.navigationDistanceEvent(d); }
    auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::steady_clock::now() - t0).count();
    std::cout << "FLOOD_MS=" << ms << std::endl;
    settle(1500);

    // ordering: turn then distance in one go
    NavigationTurnEvent t6; t6.mt_ = 8; t6.md_ = 2; t6.street_name_ = "Exit 147";
    NavigationDistanceEvent d6; d6.meters_ = 3620; d6.secs_ = 190; d6.unit_ = 5;
    b.navigationTurnEvent(t6); b.navigationDistanceEvent(d6);
    settle(900);
    std::cout << "DONE" << std::endl;
    return 0;
}
