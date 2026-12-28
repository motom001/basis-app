# The code kit for packages with code

**English** · [Deutsch](code-kit.de.md)

A package with code needs the same groundwork every time: read and write JSON, build text, write to the log, set the result, read an answer. The code kit brings it once, as a few C sources in `@basis-app/packages` (folder `kit/`). They are compiled into the package's own module, so nothing is installed or loaded at run time and every module stays closed in itself. It works from C and C++, for the names of ABI 1 (`basis`) and for Ablago's (`dms`).

It is a kit, not a framework: use the parts you need. What a module does not use does not end up in it.

## Start

Copy [`kit/example`](../../packages/packages/kit/example/) (`main.c` and `build.sh`) into the `code/` folder of your package, name the module in the manifest (`code.module: code/package.wasm`) and build:

```sh
basis-registry build --out built packages/<id>
```

`basis-registry build` tells `code/build.sh` in `BASIS_KIT` where the kit lies. The build line needs two things more than before, the folder for the header and the sources:

```sh
"$WASI_SDK/bin/clang" --target=wasm32-wasip1 -O2 -mexec-model=reactor \
  -Wl,--import-memory -Wl,--strip-all -I "$BASIS_KIT" \
  -o code/package.wasm code/main.c "$BASIS_KIT"/*.c
```

In C++, name the kit last, as C: `clang++ … code/main.cpp -x c "$BASIS_KIT"/*.c`. Leave `-std=c++17` out: it would also apply to the kit's C sources and fail, and it is the compiler's default for C++ anyway. For Ablago's names add `-DKIT_DMS` to the same line. `--allow-undefined` is not needed.

If you build without `basis-registry build`, for example for tests inside the package folder, set `BASIS_KIT` yourself to `node_modules/@basis-app/packages/kit` (as an absolute path). In the shared registry workflow the kit needs `tools: "0.15.0"` or newer.

## What is in it

[`kit.h`](../../packages/packages/kit/kit.h) describes every function; this is the overview.

| Part   | Functions                                                                                                                           | Good to know                                                                                                                                                                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry  | `KIT_EVENT`, `KIT_ACTION`                                                                                                           | The exports of the ABI, the room for the input included. Return 0 or `kit_fail(…)`.                                                                                                                                                                           |
| Host   | `basis_api`, `basis_net` … (all of [ABI 1](../../packages/packages/ABI.md))                                                         | The calls as they are. With `KIT_DMS` the import names are German; the keys of the JSON (`methode`, `pfad`) stay up to you.                                                                                                                                   |
| Answer | `kit_answer`, `kit_answer_json`                                                                                                     | The answer of the last call, as bytes or read as JSON.                                                                                                                                                                                                        |
| Result | `kit_result`, `kit_result_failed`, `kit_log`, `kit_fail`                                                                            | `kit_fail` logs an error and returns a code that is never 0. `kit_result_failed` tells the assistant why the tool could not do its job and returns 0; Ablago does not have it. Pass foreign text only through `"%s"`.                                         |
| JSON   | `kit_json_read`, `kit_json_get`, `kit_json_first`, `kit_json_text`, `kit_text_of`, `kit_number_of`, `kit_bool_of`, `kit_add_json` … | A missing value is `NULL`, and every function takes it, so lookups can be chained with one fallback at the end. `kit_text_of(j, "name", "")` reads a key in one step. Loops take lists and objects alike; check `kit_json_kind_of` where only a list will do. |
| Text   | `kit_text_new`, `kit_add`, `kit_addf`, `kit_add_quoted`, `kit_end_cut`                                                              | Grows up to the limit you give, then sets `cut`. Check `cut` before you use JSON you built. `kit_end_cut` closes a cut text with a line such as "… (shortened)".                                                                                              |

```c
KIT_ACTION(json, len) {
  kit_json *call = kit_json_read(json, len);
  const kit_json *input = kit_json_get(call, "input");
  const char *name = kit_text_of(input, "name", "");
  if (!*name) return kit_fail(1, "no name");

  kit_text answer = kit_text_new(KIT_RESULT_MAX);
  kit_add(&answer, "{\"text\":");
  kit_add_quoted(&answer, name);
  kit_add(&answer, "}");
  if (answer.cut) return kit_fail(2, "the answer is too long");
  kit_result(answer.data);
  return 0;
}
```

- **Foreign JSON:** the reader is strict, refuses more than 64 levels and gives `NULL` for anything broken. A zero character in a text becomes `U+FFFD`, so a text never ends early. Numbers are written again exactly as they were read, so long ids lose no digit.
- **Memory:** every call runs in a fresh worker, so its memory ends with it. Free with `kit_json_free`, `kit_text_free` and `free` only where a call reads many or large answers.
- **Paths and addresses:** the kit does not check what you put into a path. Check foreign ids yourself before they become part of one.

## Moving a package

Move a package when you change it anyway; there is no need to convert them all. Take out its own `json.c` or `json.h`, its import lines and its export of the buffer, and run its tests before and after: they must say the same.

A new version of the kit does not rebuild published packages. A package gets it with its own next version, a security fix included.

## Tests

The kit's tests run in the real runner: `test-modules/build.sh` builds the test modules, `src/runner/kit.test.ts` runs them, in CI in the workflow "Runner modules". How to run them locally stands in [ABI.md](../../packages/packages/ABI.md#test-modules).

What is left out on purpose: a helper for `net` requests with a JSON answer, because the packages do it differently. If several packages turn out to need the same one, it can come later.
