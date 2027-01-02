/*
 * The code kit of @basis-app/packages: the groundwork a package's code needs, as C sources that are compiled
 * into the package. Nothing is installed or loaded at run time. Usable from C and C++.
 *
 *   text    build text with a size limit                       kit_text.c
 *   JSON    read it, look things up, write it again            kit_json.c
 *   host    the calls of ABI 1 (ABI.md), log, result, answer   kit_host.c
 *
 * Guide: docs/guides/code-kit.md in basis-app. For Ablago's names (host module `dms`) build everything with
 * -DKIT_DMS. A module contains only the functions it uses and imports only what it calls.
 */
#ifndef BASIS_KIT_H
#define BASIS_KIT_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
#define KIT_C extern "C"
extern "C" {
#else
#define KIT_C
#endif

#define KIT_PRINTF(at, first) __attribute__((format(printf, at, first)))

/* ---------- Text ---------- */

/*
 * Text that grows up to `max` bytes. What does not fit is left out, never half a character, and `cut` is set
 * (also when the memory runs out); from then on nothing more is added. JSON that was cut is broken: check
 * `cut` before using it.
 */
typedef struct {
  const char *data; /* always ends with a zero byte; never NULL */
  size_t len;
  size_t max;
  size_t room; /* internal: bytes allocated */
  int cut;
} kit_text;

kit_text kit_text_new(size_t max);
void kit_add(kit_text *t, const char *s); /* NULL adds nothing */
void kit_add_bytes(kit_text *t, const char *s, size_t len);
void kit_addf(kit_text *t, const char *format, ...) KIT_PRINTF(2, 3);
void kit_add_quoted(kit_text *t, const char *s); /* as a JSON string with its quotes; NULL is "" */
/*
 * Ends a text that was cut with `ending`, such as "\n… (shortened)", within the limit: as many characters as
 * needed go. Call it once, after the last kit_add; `cut` stays set. Does nothing when the text is complete or
 * `ending` alone is over the limit.
 */
void kit_end_cut(kit_text *t, const char *ending);
void kit_text_free(kit_text *t);

/* ---------- JSON ---------- */

/*
 * A value of a JSON document. Every function takes NULL ("not there"), so lookups can be chained:
 * kit_json_text(kit_json_get(kit_json_get(j, "input"), "name"), "").
 */
typedef struct kit_json kit_json;

typedef enum {
  KIT_JSON_NONE, /* not there */
  KIT_JSON_NULL,
  KIT_JSON_BOOL,
  KIT_JSON_NUMBER,
  KIT_JSON_TEXT,
  KIT_JSON_LIST,
  KIT_JSON_OBJECT
} kit_json_kind;

/* Deeper nesting is refused, so that a foreign answer cannot use up the stack. */
#define KIT_JSON_DEPTH 64

/*
 * Reads a whole document; NULL when it is broken, nested too deeply or too large for the memory. Strict, with
 * one exception: line breaks and other control characters inside a text are taken as they are, because some
 * services send them. A zero character (\u0000) and half a surrogate pair become U+FFFD, so a text never ends
 * early. `text` is not needed afterwards.
 */
kit_json *kit_json_read(const char *text, size_t len);
void kit_json_free(kit_json *document); /* what kit_json_read returned, with everything in it */

kit_json_kind kit_json_kind_of(const kit_json *j);
/* The value of a key; NULL when it is missing or `j` is no object. The last one counts if a key comes twice. */
const kit_json *kit_json_get(const kit_json *j, const char *key);
/*
 * Entries of a list or an object: for (e = kit_json_first(j); e; e = kit_json_next(e)). Where only a list will
 * do, check kit_json_kind_of(j) == KIT_JSON_LIST first.
 */
const kit_json *kit_json_first(const kit_json *j);
const kit_json *kit_json_next(const kit_json *j);
size_t kit_json_count(const kit_json *j);
const char *kit_json_key(const kit_json *j); /* the key of an entry of an object, else "" */

/* The value, or `otherwise` when it is missing or of another kind. Texts live as long as the document. */
const char *kit_json_text(const kit_json *j, const char *otherwise);
double kit_json_number(const kit_json *j, double otherwise);
int kit_json_bool(const kit_json *j, int otherwise);

/* The same for a key of an object in one step: kit_text_of(device, "name", "?"). */
const char *kit_text_of(const kit_json *j, const char *key, const char *otherwise);
double kit_number_of(const kit_json *j, const char *key, double otherwise);
int kit_bool_of(const kit_json *j, const char *key, int otherwise);

/* Writes a value without spaces; numbers exactly as they were read, NULL as null. */
void kit_add_json(kit_text *t, const kit_json *j);

/* ---------- Host: what the app offers, see ABI.md ---------- */

#ifdef KIT_DMS
#define KIT_HOST(basis, dms) __attribute__((import_module("dms"), import_name(dms)))
#define KIT_EXPORT(basis, dms) __attribute__((export_name(dms)))
#else
#define KIT_HOST(basis, dms) __attribute__((import_module("basis"), import_name(basis)))
#define KIT_EXPORT(basis, dms) __attribute__((export_name(basis)))
#endif

/* The calls of ABI 1 as they are. In Ablago the keys of the JSON are German, too (methode, pfad …). */
KIT_HOST("api", "api") int32_t basis_api(const char *json, size_t len);
KIT_HOST("api_binary", "api_binaer")
int32_t basis_api_binary(const char *json, size_t len, const void *body, size_t body_len);
KIT_HOST("net", "netz")
int32_t basis_net(const char *json, size_t len, const void *body, size_t body_len);
KIT_HOST("net_stream", "netz_strom")
int32_t basis_net_stream(const char *json, size_t len, const void *body, size_t body_len);
KIT_HOST("net_next", "netz_weiter") int32_t basis_net_next(void);
KIT_HOST("net_header", "netz_kopf") int32_t basis_net_header(const char *name, size_t len);
KIT_HOST("part", "teil") int32_t basis_part(const char *text, size_t len);
KIT_HOST("file", "datei") int32_t basis_file(const char *name, size_t len);
KIT_HOST("answer_length", "antwort_laenge") int32_t basis_answer_length(void);
KIT_HOST("answer_read", "antwort_lesen") int32_t basis_answer_read(void *to, size_t max);
KIT_HOST("result", "ergebnis") int32_t basis_result(const char *text, size_t len);
KIT_HOST("log", "log") int32_t basis_log(int32_t level, const char *text, size_t len);
KIT_HOST("store_read", "speicher_lesen") int32_t basis_store_read(const char *key, size_t len);
KIT_HOST("store_write", "speicher_schreiben")
int32_t basis_store_write(const char *key, size_t len, const void *value, size_t value_len);
#ifndef KIT_DMS
KIT_HOST("net_ws", "")
int32_t basis_net_ws(const char *json, size_t len, const void *body, size_t body_len);
KIT_HOST("net_tls", "")
int32_t basis_net_tls(const char *json, size_t len, const void *body, size_t body_len);
KIT_HOST("net_open", "") int32_t basis_net_open(const char *json, size_t len);
KIT_HOST("net_send", "") int32_t basis_net_send(const void *bytes, size_t len);
KIT_HOST("net_receive", "") int32_t basis_net_receive(int32_t ms);
#endif

/*
 * What the app calls. The kit brings the room for the input (export `buffer`), the package writes
 *
 *   KIT_EVENT(json, len) { … return 0; }
 *   KIT_ACTION(json, len) { … return 0; }     only if it has actions or tools
 *
 * with `const char *json` and `size_t len`. 0 is success; end with kit_fail for everything else.
 */
#define KIT_EVENT(json, len) \
  KIT_C KIT_EXPORT("event", "dms_ereignis") int32_t kit_on_event(const char *json, size_t len)
#define KIT_ACTION(json, len) \
  KIT_C KIT_EXPORT("action", "dms_aktion") int32_t kit_on_action(const char *json, size_t len)

typedef enum { KIT_DEBUG, KIT_INFO, KIT_WARNING, KIT_ERROR } kit_level;

/* The app keeps this many characters of a result. */
#define KIT_RESULT_MAX 64000
/* A line of the log is cut after this many bytes. */
#define KIT_LOG_MAX 2000

/* A line in the package's log. Foreign text only through "%s"; no secrets. */
void kit_log(kit_level level, const char *format, ...) KIT_PRINTF(2, 3);
/* Logs an error and returns `code` (1 instead of 0): return kit_fail(3, "page %d: HTTP %d", page, status); */
int32_t kit_fail(int32_t code, const char *format, ...) KIT_PRINTF(2, 3);
/* Sets the result of the call. */
void kit_result(const char *text);
#ifndef KIT_DMS
/* A message of kit_result_failed is cut after this many bytes, so that it always fits into a result. */
#define KIT_FAILED_MAX 10000
/*
 * Sets an answer that says why the tool could not do its job, marked as failed (ABI.md), and returns 0, because
 * the call itself worked: return kit_result_failed("The service answered with HTTP %d.", status);
 */
int32_t kit_result_failed(const char *format, ...) KIT_PRINTF(1, 2);
#endif

/*
 * The answer of the last call that returned data. `len` may be NULL; a zero byte follows the answer. NULL when
 * the memory runs out. To be freed with free().
 */
char *kit_answer(size_t *len);
/* The same read as JSON, NULL when it is none. To be freed with kit_json_free. */
kit_json *kit_answer_json(void);

#ifdef __cplusplus
}
#endif
#endif
