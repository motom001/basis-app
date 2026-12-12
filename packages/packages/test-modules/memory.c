/* Wants far more memory than allowed: malloc fails, and the module says so with return code 2. */
#include "abi.h"

static char *volatile kept[64];

EXPORT("event") int32_t event(char *input, int32_t len) {
  for (int i = 0; i < 64; i++) {
    kept[i] = malloc(16 * 1024 * 1024);
    if (!kept[i]) return 2;
    kept[i][0] = 1;
  }
  return 0;
}
