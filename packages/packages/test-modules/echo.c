/* Echoes the event as its result, writes a line to stdout and one to the package's log. */
#include <stdio.h>
#include <string.h>
#include "abi.h"

EXPORT("event") int32_t event(char *input, int32_t len) {
  printf("event of %d bytes\n", (int)len);
  fflush(stdout);
  basis_log(1, "hello from echo", 15);
  basis_result(input, len);
  return 0;
}
