/* Never ends: stopped at the time limit. */
#include "abi.h"

EXPORT("event") int32_t event(char *input, int32_t len) {
  volatile int32_t n = 0;
  for (;;) n++;
  return 0;
}
