/* Text with a size limit, see kit.h. */
#define _GNU_SOURCE /* vasprintf */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "kit.h"

kit_text kit_text_new(size_t max) {
  kit_text t = {"", 0, max, 0, 0};
  return t;
}

/* Makes room for `need` more bytes and the zero byte; `need` fits into `max`. */
static char *grow(kit_text *t, size_t need) {
  char *old = t->room ? (char *)t->data : NULL;
  if (t->room > t->len + need) return old;
  size_t room = t->room ? t->room : 64;
  while (room <= t->len + need) room = room > SIZE_MAX / 2 ? t->len + need + 1 : room * 2;
  char *data = realloc(old, room);
  if (data) {
    t->data = data;
    t->room = room;
  }
  return data;
}

void kit_add_bytes(kit_text *t, const char *s, size_t len) {
  if (t->cut || !len) return;
  /* One byte is kept for the zero byte, also with the largest `max`. */
  size_t max = t->max < SIZE_MAX ? t->max : SIZE_MAX - 1;
  size_t fits = max - t->len;
  int cut = len > fits;
  if (cut) {
    len = fits;
    /* Not into the middle of a UTF-8 character (at most three bytes back). */
    for (int i = 0; i < 3 && len && ((unsigned char)s[len] & 0xc0) == 0x80; i++) len--;
  }
  char *data = len ? grow(t, len) : NULL;
  if (data) {
    memcpy(data + t->len, s, len);
    t->len += len;
    data[t->len] = 0;
  } else if (len) {
    cut = 1;
  }
  t->cut = cut;
}

void kit_add(kit_text *t, const char *s) {
  if (s) kit_add_bytes(t, s, strlen(s));
}

void kit_addf(kit_text *t, const char *format, ...) {
  va_list values;
  va_start(values, format);
  char *s = NULL;
  int len = vasprintf(&s, format, values);
  va_end(values);
  if (len < 0) {
    t->cut = 1;
    return;
  }
  kit_add_bytes(t, s, (size_t)len);
  free(s);
}

void kit_add_quoted(kit_text *t, const char *s) {
  static const char hex[] = "0123456789abcdef";
  kit_add(t, "\"");
  const char *from = s ? s : "";
  const char *p = from;
  for (; *p; p++) {
    unsigned char c = (unsigned char)*p;
    if (c >= 0x20 && c != '"' && c != '\\') continue;
    kit_add_bytes(t, from, (size_t)(p - from));
    from = p + 1;
    if (c == '"' || c == '\\') {
      char escape[2] = {'\\', (char)c};
      kit_add_bytes(t, escape, 2);
    } else if (c == '\n') {
      kit_add(t, "\\n");
    } else {
      char escape[6] = {'\\', 'u', '0', '0', hex[c >> 4], hex[c & 15]};
      kit_add_bytes(t, escape, 6);
    }
  }
  kit_add_bytes(t, from, (size_t)(p - from));
  kit_add(t, "\"");
}

void kit_end_cut(kit_text *t, const char *ending) {
  size_t need = strlen(ending);
  if (!t->cut || need > t->max) return;
  size_t keep = t->max - need;
  if (t->len > keep) {
    while (keep && ((unsigned char)t->data[keep] & 0xc0) == 0x80) keep--;
    t->len = keep;
    ((char *)t->data)[keep] = 0;
  }
  t->cut = 0;
  kit_add_bytes(t, ending, need);
  t->cut = 1;
}

void kit_text_free(kit_text *t) {
  if (t->room) free((char *)t->data);
  *t = kit_text_new(t->max);
}
