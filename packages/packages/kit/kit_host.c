/* Talking to the app through ABI 1, see kit.h and ABI.md. */
#define _GNU_SOURCE /* vasprintf */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "kit.h"

/* Room for the input; the runner writes the JSON of the event or action there, once per call. */
KIT_EXPORT("buffer", "dms_puffer") char *kit_buffer(size_t len) {
  static char *input;
  free(input);
  input = len < SIZE_MAX ? malloc(len + 1) : NULL;
  if (input) input[len] = 0;
  return input;
}

static void log_line(kit_level level, const char *format, va_list values) {
  char line[KIT_LOG_MAX + 8]; /* longer than kept, so that kit_text cuts between characters */
  int len = vsnprintf(line, sizeof line, format, values);
  if (len < 0) return;
  kit_text t = kit_text_new(KIT_LOG_MAX);
  kit_add(&t, line);
  basis_log(level, t.data, t.len);
  kit_text_free(&t);
}

void kit_log(kit_level level, const char *format, ...) {
  va_list values;
  va_start(values, format);
  log_line(level, format, values);
  va_end(values);
}

int32_t kit_fail(int32_t code, const char *format, ...) {
  va_list values;
  va_start(values, format);
  log_line(KIT_ERROR, format, values);
  va_end(values);
  return code ? code : 1;
}

void kit_result(const char *text) { basis_result(text ? text : "", text ? strlen(text) : 0); }

#ifndef KIT_DMS
/* A character takes at most six bytes as JSON (\u001f). */
_Static_assert(KIT_FAILED_MAX * 6 + 100 <= KIT_RESULT_MAX, "a failed answer must fit into a result");

int32_t kit_result_failed(const char *format, ...) {
  va_list values;
  va_start(values, format);
  char *s = NULL;
  int len = vasprintf(&s, format, values);
  va_end(values);
  kit_text message = kit_text_new(KIT_FAILED_MAX);
  if (len >= 0) kit_add(&message, s);
  kit_end_cut(&message, "…");
  kit_text answer = kit_text_new(KIT_RESULT_MAX);
  kit_add(&answer, "{\"text\":");
  kit_add_quoted(&answer, message.data);
  kit_add(&answer, ",\"failed\":true}");
  /* Only without memory; never half a JSON, which would count as a plain, successful text. */
  kit_result(answer.cut ? "{\"text\":\"\",\"failed\":true}" : answer.data);
  kit_text_free(&answer);
  kit_text_free(&message);
  if (len >= 0) free(s);
  return 0;
}
#endif

char *kit_answer(size_t *len) {
  int32_t n = basis_answer_length();
  size_t size = n > 0 ? (size_t)n : 0;
  char *answer = malloc(size + 1);
  int32_t read = answer && size ? basis_answer_read(answer, size) : 0;
  size = read > 0 ? (size_t)read : 0;
  if (answer) answer[size] = 0;
  if (len) *len = answer ? size : 0;
  return answer;
}

kit_json *kit_answer_json(void) {
  size_t len;
  char *answer = kit_answer(&len);
  kit_json *j = kit_json_read(answer, len);
  free(answer);
  return j;
}
