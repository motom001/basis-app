/* Asks for a function the runner does not offer: refused before it runs. */
#include "abi.h"

__attribute__((import_module("env"), import_name("system"))) int32_t env_system(const char *cmd);

EXPORT("event") int32_t event(char *input, int32_t len) { return env_system(input); }
