/* Asks the app's API and hands back the answer as its result. */
#include "abi.h"

static char answer[4096];

EXPORT("event") int32_t event(char *input, int32_t len) {
  static const char q[] = "{\"method\":\"GET\",\"path\":\"/devices\"}";
  int32_t status = basis_api(q, sizeof q - 1);
  if (status != 200) return status;
  int32_t n = basis_answer_read(answer, sizeof answer);
  basis_result(answer, n);
  return 0;
}
