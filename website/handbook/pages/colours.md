# Colours and type

All colours, the fonts, the rounding and the order of the layers are variables in one file, `@basis-app/ui/tokens.css`. In your own styles use the variables too, never a fixed colour. Then dark mode and the designs people choose in the Workbench work on your pages by themselves.

```css
.room {
  color: var(--ba-ink);
  background: var(--ba-surface);
  border: 1px solid var(--ba-line);
  border-radius: var(--ba-radius);
}
```

## Colours

This table is read from `tokens.css`, so it always shows what is there now.

<!-- colours -->

- **In pairs:** `--ba-good` on `--ba-good-soft`, `--ba-accent-ink` on `--ba-accent`. These pairs are easy to read in both schemes.
- **Light or dark** follows the device. An app that lets people choose sets `data-ba-scheme="light"` or `"dark"` on `<html>`.

## Type

The font is the one of the device (`--ba-font`), code uses `--ba-mono`. Nothing is loaded from elsewhere. Sizes are in `rem`, so everything grows when somebody sets a larger font. An app that scales its text itself sets `--ba-scale`.

## Layers

What lies over what is settled by `--ba-layer-…`, never by a number of your own: bars, menus, windows and tours then always lie in the right order.

How to write styles that can be mirrored one day is under [Styles of your own](../../../docs/guides/styles.md).
