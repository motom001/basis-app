/** Made-up reported errors of the demo house, for tests, screenshots and the README: no real data. */
import type { ErrorGroup } from "./errors.js";

export const DEMO_ERRORS: readonly ErrorGroup[] = [
  {
    id: "a1b2c3d4e5f60718",
    source: "browser",
    name: "TypeError",
    message: "Cannot read properties of undefined (reading 'floor')",
    stack: "at RoomCard (/assets/rooms.js:1:2301)\nat renderWithHooks (/assets/vendor.js:1:40210)",
    count: 14,
    first: "2026-12-10T18:02:00Z",
    last: "2026-12-12T09:41:00Z",
    versions: ["0.41.0", "0.42.0"],
    areas: ["rooms"],
    done: null,
    doneBy: null,
  },
  {
    id: "0f1e2d3c4b5a6978",
    source: "server",
    name: "Error",
    message: "connect ECONNREFUSED <ip>:<n>",
    stack: "at TCPConnectWrap.afterConnect (node:net:1:1)\nat sendMail (/app/server/mail.js:1:812)",
    count: 3,
    first: "2026-12-12T07:15:00Z",
    last: "2026-12-12T09:40:00Z",
    versions: ["0.42.0"],
    areas: ["backup"],
    done: null,
    doneBy: null,
  },
];
