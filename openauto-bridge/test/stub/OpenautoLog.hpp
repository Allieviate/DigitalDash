#pragma once
#include <iostream>
namespace stublog { enum Level { info, warning, error }; }
using namespace stublog;
#define OPENAUTO_LOG(lvl) std::cerr << "[" #lvl "] "
