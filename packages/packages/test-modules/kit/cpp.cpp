/* The kit used from C++. */
#include <string>

#include "kit.h"

KIT_EVENT(json, len) {
  kit_json *e = kit_json_read(json, len);
  std::string name = kit_json_text(kit_json_get(e, "name"), "");
  kit_result(("Hello " + name).c_str());
  return 0;
}
