/*
 * JSON, see kit.h. It reads answers of foreign services: every read is checked against the end, the depth is
 * limited, and a document that does not fit into the memory is refused.
 *
 * All values and texts of a document lie in a few blocks that are freed together.
 */
#include <stdlib.h>
#include <string.h>

#include "kit.h"

struct kit_json {
  kit_json_kind kind;
  int yes;              /* BOOL */
  const char *key;      /* entry of an object, else NULL */
  const char *text;     /* TEXT, and NUMBER as it was written */
  struct kit_json *first; /* LIST, OBJECT */
  struct kit_json *next;
};

typedef struct block {
  struct block *next;
  size_t used, size;
  char data[];
} block;

/* The root comes first, so a pointer to it is a pointer to the document. */
typedef struct {
  struct kit_json root;
  block *blocks;
} document;

typedef struct {
  const char *p, *end;
  document *doc;
  int depth;
} reader;

#define BLOCK_SIZE 16000

static void *take(document *doc, size_t size, size_t align) {
  block *b = doc->blocks;
  size_t at = b ? (b->used + align - 1) / align * align : 0;
  if (!b || at > b->size || size > b->size - at) {
    size_t room = size > BLOCK_SIZE ? size : BLOCK_SIZE;
    if (room > SIZE_MAX - sizeof(block)) return NULL;
    b = malloc(sizeof(block) + room);
    if (!b) return NULL;
    b->next = doc->blocks;
    b->size = room;
    doc->blocks = b;
    at = 0;
  }
  b->used = at + size;
  return b->data + at;
}

static void skip_space(reader *r) {
  while (r->p < r->end && (*r->p == ' ' || *r->p == '\n' || *r->p == '\r' || *r->p == '\t')) r->p++;
}

/* Takes the character if it comes next. */
static int next_is(reader *r, char c) {
  if (r->p >= r->end || *r->p != c) return 0;
  r->p++;
  return 1;
}

/* Four hex digits after \u; -1 when they are none. */
static int32_t hex4(const char *p, const char *end) {
  if (end - p < 4) return -1;
  int32_t v = 0;
  for (int i = 0; i < 4; i++) {
    char c = p[i];
    int digit = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
    if (digit < 0) return -1;
    v = v * 16 + digit;
  }
  return v;
}

static char *put_utf8(char *to, int32_t c) {
  if (c < 0x80) {
    *to++ = (char)c;
  } else if (c < 0x800) {
    *to++ = (char)(0xc0 | c >> 6);
    *to++ = (char)(0x80 | (c & 0x3f));
  } else if (c < 0x10000) {
    *to++ = (char)(0xe0 | c >> 12);
    *to++ = (char)(0x80 | (c >> 6 & 0x3f));
    *to++ = (char)(0x80 | (c & 0x3f));
  } else {
    *to++ = (char)(0xf0 | c >> 18);
    *to++ = (char)(0x80 | (c >> 12 & 0x3f));
    *to++ = (char)(0x80 | (c >> 6 & 0x3f));
    *to++ = (char)(0x80 | (c & 0x3f));
  }
  return to;
}

/* The character of a \u escape; `p` stands behind the u and moves behind the escape. -1: broken. */
static int32_t unicode_escape(const char **p, const char *end) {
  int32_t c = hex4(*p, end);
  if (c < 0) return -1;
  *p += 4;
  if (c >= 0xd800 && c < 0xdc00 && end - *p >= 6 && (*p)[0] == '\\' && (*p)[1] == 'u') {
    int32_t low = hex4(*p + 2, end);
    if (low >= 0xdc00 && low < 0xe000) {
      *p += 6;
      return 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00);
    }
  }
  return c == 0 || (c >= 0xd800 && c < 0xe000) ? 0xfffd : c;
}

/* A text in quotes; NULL when it is broken. */
static const char *read_text(reader *r) {
  if (!next_is(r, '"')) return NULL;
  const char *end = r->p;
  while (end < r->end && *end != '"') end += *end == '\\' ? 2 : 1;
  if (end >= r->end) return NULL;
  /* No escape is shorter than what it stands for, so the raw length is enough. */
  char *text = take(r->doc, (size_t)(end - r->p) + 1, 1);
  if (!text) return NULL;
  char *to = text;
  const char *p = r->p;
  while (p < end) {
    char c = *p++;
    if (c == 0) return NULL;
    if (c == '\\') {
      static const char escapes[] = "\"\\/bfnrt", values[] = "\"\\/\b\f\n\r\t";
      c = *p++;
      if (c == 'u') {
        int32_t u = unicode_escape(&p, end);
        if (u < 0) return NULL;
        to = put_utf8(to, u);
        continue;
      }
      const char *e = c ? strchr(escapes, c) : NULL;
      if (!e) return NULL;
      c = values[e - escapes];
    }
    *to++ = c;
  }
  *to = 0;
  r->p = end + 1;
  return text;
}

static int digits(reader *r) {
  const char *from = r->p;
  while (r->p < r->end && *r->p >= '0' && *r->p <= '9') r->p++;
  return r->p > from;
}

/* A number, kept as it was written, so that long ids lose no digit. */
static const char *read_number(reader *r) {
  const char *from = r->p;
  next_is(r, '-');
  if (!next_is(r, '0') && !digits(r)) return NULL;
  if (next_is(r, '.') && !digits(r)) return NULL;
  if (next_is(r, 'e') || next_is(r, 'E')) {
    if (!next_is(r, '+')) next_is(r, '-');
    if (!digits(r)) return NULL;
  }
  size_t len = (size_t)(r->p - from);
  char *text = take(r->doc, len + 1, 1);
  if (!text) return NULL;
  memcpy(text, from, len);
  text[len] = 0;
  return text;
}

static int word(reader *r, const char *w) {
  size_t len = strlen(w);
  if ((size_t)(r->end - r->p) < len || memcmp(r->p, w, len) != 0) return 0;
  r->p += len;
  return 1;
}

static int read_value(reader *r, struct kit_json *to);

/* The entries of a list or an object up to `close`; the opening bracket is already taken. */
static int read_entries(reader *r, struct kit_json *to, char close) {
  struct kit_json **last = &to->first;
  skip_space(r);
  if (next_is(r, close)) return 1;
  for (;;) {
    struct kit_json *entry = take(r->doc, sizeof *entry, sizeof(void *));
    if (!entry) return 0;
    memset(entry, 0, sizeof *entry);
    if (close == '}') {
      skip_space(r);
      entry->key = read_text(r);
      if (!entry->key) return 0;
      skip_space(r);
      if (!next_is(r, ':')) return 0;
    }
    if (!read_value(r, entry)) return 0;
    *last = entry;
    last = &entry->next;
    skip_space(r);
    if (next_is(r, close)) return 1;
    if (!next_is(r, ',')) return 0;
  }
}

static int read_value(reader *r, struct kit_json *to) {
  skip_space(r);
  if (r->p >= r->end) return 0;
  char c = *r->p;
  if (c == '{' || c == '[') {
    if (r->depth == KIT_JSON_DEPTH) return 0;
    r->depth++;
    r->p++;
    to->kind = c == '{' ? KIT_JSON_OBJECT : KIT_JSON_LIST;
    int ok = read_entries(r, to, c == '{' ? '}' : ']');
    r->depth--;
    return ok;
  }
  if (c == '"') {
    to->kind = KIT_JSON_TEXT;
    return (to->text = read_text(r)) != NULL;
  }
  if (c == 't' || c == 'f') {
    to->kind = KIT_JSON_BOOL;
    to->yes = c == 't';
    return word(r, c == 't' ? "true" : "false");
  }
  if (c == 'n') {
    to->kind = KIT_JSON_NULL;
    return word(r, "null");
  }
  to->kind = KIT_JSON_NUMBER;
  return (to->text = read_number(r)) != NULL;
}

kit_json *kit_json_read(const char *text, size_t len) {
  if (!text) return NULL;
  document *doc = calloc(1, sizeof *doc);
  if (!doc) return NULL;
  reader r = {text, text + len, doc, 0};
  if (read_value(&r, &doc->root)) {
    skip_space(&r);
    if (r.p == r.end) return &doc->root;
  }
  kit_json_free(&doc->root);
  return NULL;
}

void kit_json_free(kit_json *j) {
  if (!j) return;
  document *doc = (document *)j;
  for (block *b = doc->blocks; b;) {
    block *next = b->next;
    free(b);
    b = next;
  }
  free(doc);
}

kit_json_kind kit_json_kind_of(const kit_json *j) { return j ? j->kind : KIT_JSON_NONE; }

const kit_json *kit_json_first(const kit_json *j) { return j ? j->first : NULL; }

const kit_json *kit_json_next(const kit_json *j) { return j ? j->next : NULL; }

const char *kit_json_key(const kit_json *j) { return j && j->key ? j->key : ""; }

const kit_json *kit_json_get(const kit_json *j, const char *key) {
  const kit_json *found = NULL;
  if (kit_json_kind_of(j) != KIT_JSON_OBJECT) return NULL;
  for (const kit_json *e = j->first; e; e = e->next)
    if (strcmp(e->key, key) == 0) found = e;
  return found;
}

size_t kit_json_count(const kit_json *j) {
  size_t n = 0;
  for (const kit_json *e = kit_json_first(j); e; e = e->next) n++;
  return n;
}

const char *kit_json_text(const kit_json *j, const char *otherwise) {
  return kit_json_kind_of(j) == KIT_JSON_TEXT ? j->text : otherwise;
}

double kit_json_number(const kit_json *j, double otherwise) {
  if (kit_json_kind_of(j) != KIT_JSON_NUMBER) return otherwise;
  double v = strtod(j->text, NULL);
  return __builtin_isfinite(v) ? v : otherwise; /* 1e999 */
}

int kit_json_bool(const kit_json *j, int otherwise) {
  return kit_json_kind_of(j) == KIT_JSON_BOOL ? j->yes : otherwise;
}

const char *kit_text_of(const kit_json *j, const char *key, const char *otherwise) {
  return kit_json_text(kit_json_get(j, key), otherwise);
}

double kit_number_of(const kit_json *j, const char *key, double otherwise) {
  return kit_json_number(kit_json_get(j, key), otherwise);
}

int kit_bool_of(const kit_json *j, const char *key, int otherwise) {
  return kit_json_bool(kit_json_get(j, key), otherwise);
}

void kit_add_json(kit_text *t, const kit_json *j) {
  int object = 0;
  switch (kit_json_kind_of(j)) {
    case KIT_JSON_NONE:
    case KIT_JSON_NULL:
      kit_add(t, "null");
      return;
    case KIT_JSON_BOOL:
      kit_add(t, j->yes ? "true" : "false");
      return;
    case KIT_JSON_NUMBER:
      kit_add(t, j->text);
      return;
    case KIT_JSON_TEXT:
      kit_add_quoted(t, j->text);
      return;
    case KIT_JSON_OBJECT:
      object = 1;
      break;
    case KIT_JSON_LIST:
      break;
  }
  kit_add(t, object ? "{" : "[");
  for (const kit_json *e = j->first; e && !t->cut; e = e->next) {
    if (e != j->first) kit_add(t, ",");
    if (object) {
      kit_add_quoted(t, e->key);
      kit_add(t, ":");
    }
    kit_add_json(t, e);
  }
  kit_add(t, object ? "}" : "]");
}
