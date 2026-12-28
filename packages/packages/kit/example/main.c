/* Example: the tool "devices.list" reads the app's devices and answers with their names. */
#include <string.h>

#include "kit.h"

static int32_t list_devices(void) {
  static const char request[] = "{\"method\":\"GET\",\"path\":\"/devices\"}";
  int32_t status = basis_api(request, sizeof request - 1);
  if (status != 200) return kit_result_failed("The devices could not be read (HTTP %d).", (int)status);
  kit_json *devices = kit_answer_json();
  if (kit_json_kind_of(devices) != KIT_JSON_LIST) return kit_fail(2, "devices: no list");

  kit_text names = kit_text_new(8000);
  for (const kit_json *d = kit_json_first(devices); d; d = kit_json_next(d))
    kit_addf(&names, "- %s\n", kit_text_of(d, "name", "(no name)"));
  kit_end_cut(&names, "\n… (shortened)");

  kit_text answer = kit_text_new(KIT_RESULT_MAX);
  kit_add(&answer, "{\"text\":");
  kit_add_quoted(&answer, names.data);
  kit_addf(&answer, ",\"data\":{\"count\":%zu}}", kit_json_count(devices));
  if (answer.cut) return kit_fail(3, "the answer is too long");
  kit_result(answer.data);
  return 0; /* the memory ends with the call */
}

KIT_EVENT(json, len) {
  (void)json;
  (void)len;
  return 0;
}

KIT_ACTION(json, len) {
  kit_json *call = kit_json_read(json, len);
  const char *tool = kit_text_of(call, "tool", "");
  if (strcmp(tool, "devices.list") == 0) return list_devices();
  return kit_fail(1, "unknown tool \"%s\"", tool);
}
