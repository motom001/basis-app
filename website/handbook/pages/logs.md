# Logs

Every log looks the same, whether it belongs to the app, to a package or to the calls of an assistant: the newest line on top, the filters above.

## Lines and filters

<!-- example: log -->

- **First line:** time, level and where it comes from. **Second line:** what happened, as a sentence. **Third line:** who.
- Only warnings and errors get a bar on the left (`tone`), so they stand out while scrolling.
- `logTime` leaves out the date for today and shows it for every other day.
- With `href` a line has an address and can be sent to somebody.

## Live

`LiveSwitch` turns it on, `useLive` fetches: it calls your function every two seconds, as long as "Live" is on and the browser tab is in sight.

```tsx
useLive(load, { on: live });
```

The Workbench already has the area for the log of the app: [README](../../../packages/workbench/README.md). What belongs in it, on which level, is in the [guide](../../../docs/guides/build-an-app.md#what-belongs-in-the-log).
