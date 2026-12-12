/* basis-app package ABI 1 for the runner's test modules. Made-up modules only; no real package. */
#include <stdint.h>
#include <stdlib.h>

#define IMPORT(name) __attribute__((import_module("basis"), import_name(name)))
#define EXPORT(name) __attribute__((export_name(name)))

IMPORT("api") int32_t basis_api(const char *json, int32_t len);
IMPORT("answer_read") int32_t basis_answer_read(char *to, int32_t max);
IMPORT("result") int32_t basis_result(const char *text, int32_t len);
IMPORT("log") int32_t basis_log(int32_t level, const char *text, int32_t len);

/* Room for the input; the runner writes the JSON of the event there. */
EXPORT("buffer") void *buffer(int32_t len) { return malloc((size_t)len + 1); }
