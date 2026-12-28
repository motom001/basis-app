/*
 * Tests the code kit inside the runner (src/runner/kit.test.ts). Built once per ABI, for `dms` with -DKIT_DMS.
 * The event names what to do: {"do": "json", "texts": ["…"]}.
 */
#include <stdlib.h>
#include <string.h>

#include "kit.h"

/* Every text read and written again, or null when the kit refuses it. */
static void json(const kit_json *e, kit_text *out) {
  kit_add(out, "[");
  const kit_json *texts = kit_json_get(e, "texts");
  for (const kit_json *x = kit_json_first(texts); x; x = kit_json_next(x)) {
    if (x != kit_json_first(texts)) kit_add(out, ",");
    const char *text = kit_json_text(x, "");
    kit_json *j = kit_json_read(text, strlen(text));
    kit_text one = kit_text_new(100000);
    if (j) kit_add_json(&one, j);
    if (j) kit_add_quoted(out, one.data);
    else kit_add(out, "null");
    kit_text_free(&one);
    kit_json_free(j);
  }
  kit_add(out, "]");
}

/* Lookups, each with a fallback for a missing value and one of another kind. */
static void look(const kit_json *e, kit_text *out) {
  const kit_json *v = kit_json_get(e, "value");
  kit_addf(out, "{\"name\":\"%s\",\"missing\":\"%s\",\"wrong\":\"%s\"", kit_json_text(kit_json_get(v, "name"), "?"),
           kit_json_text(kit_json_get(kit_json_get(v, "no"), "where"), "?"), kit_json_text(kit_json_get(v, "size"), "?"));
  kit_addf(out, ",\"size\":%g,\"huge\":%g", kit_json_number(kit_json_get(v, "size"), -1),
           kit_json_number(kit_json_get(v, "huge"), -1));
  kit_addf(out, ",\"on\":%d,\"notOn\":%d", kit_json_bool(kit_json_get(v, "on"), 0), kit_json_bool(kit_json_get(v, "name"), 7));
  kit_addf(out, ",\"of\":[\"%s\",\"%s\",%g,%g,%d,%d]", kit_text_of(v, "name", "?"), kit_text_of(v, "no", "?"),
           kit_number_of(v, "size", -1), kit_number_of(v, "name", -1), kit_bool_of(v, "on", 0), kit_bool_of(NULL, "on", 7));
  kit_addf(out, ",\"count\":%zu,\"last\":\"%s\",\"keys\":\"", kit_json_count(kit_json_get(v, "list")),
           kit_json_text(kit_json_get(v, "twice"), "?"));
  for (const kit_json *x = kit_json_first(v); x; x = kit_json_next(x)) kit_addf(out, "%s ", kit_json_key(x));
  kit_add(out, "\"}");
}

/* "text" added again and again with a limit, ended with "ending" if there is one. */
static void limit(const kit_json *e, kit_text *out) {
  kit_text t = kit_text_new((size_t)kit_json_number(kit_json_get(e, "max"), 0));
  for (int i = 0; i < 3; i++) kit_add(&t, kit_json_text(kit_json_get(e, "text"), ""));
  const char *ending = kit_text_of(e, "ending", NULL);
  if (ending) kit_end_cut(&t, ending);
  kit_add(out, "{\"text\":");
  kit_add_quoted(out, t.data);
  kit_addf(out, ",\"len\":%zu,\"cut\":%d}", t.len, t.cut);
  kit_text_free(&t);
}

KIT_EVENT(input, len) {
  kit_json *e = kit_json_read(input, len);
  const char *what = kit_json_text(kit_json_get(e, "do"), "");
  kit_text out = kit_text_new(KIT_RESULT_MAX);
  if (strcmp(what, "json") == 0) {
    json(e, &out);
  } else if (strcmp(what, "look") == 0) {
    look(e, &out);
  } else if (strcmp(what, "limit") == 0) {
    limit(e, &out);
#ifndef KIT_DMS
  } else if (strcmp(what, "failed") == 0) {
    return kit_result_failed("%s", kit_text_of(e, "text", ""));
#endif
  } else if (strcmp(what, "log") == 0) {
    kit_log(KIT_WARNING, "%s", kit_json_text(kit_json_get(e, "text"), ""));
  } else if (strcmp(what, "answer") == 0) {
    int32_t status = basis_api("{}", 2);
    kit_json *a = kit_answer_json();
    kit_addf(&out, "%d ", (int)status);
    if (a) kit_add_json(&out, a);
    else kit_add(&out, "no JSON");
  } else {
    return kit_fail(0, "unknown: %s", what);
  }
  if (out.cut) return kit_fail(9, "cut");
  kit_result(out.data);
  return 0;
}

KIT_ACTION(input, len) {
  kit_text out = kit_text_new(len);
  kit_add_bytes(&out, input, len);
  kit_result(out.data);
  return 0;
}
