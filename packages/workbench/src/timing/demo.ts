/** Made-up timings of the demo house, for tests, screenshots and the README: no real data. */
import type { Measurement, PageTiming } from "./measurement.js";

export const DEMO_PAGE_TIMING: PageTiming = {
  path: "/rooms/living-room",
  start: 0,
  untilShown: 184.6,
  requests: [
    {
      nr: 1,
      method: "GET",
      url: "/api/rooms/3f9c2a1d-0b7e-44aa-9a51-1c2d3e4f5a6b",
      status: 200,
      total: 121.4,
      waitBrowser: 0.8,
      line: 9.6,
      waitServer: 0.4,
      rights: 3.1,
      store: 62.5,
      storeCount: 7,
      processing: 21.2,
      json: 1.9,
      transfer: 2.3,
      parse: 1.1,
      paint: 18.2,
    },
    {
      nr: 2,
      method: "GET",
      url: "/api/weather/today",
      status: 504,
      total: 152.0,
      waitBrowser: 4.2,
      line: 11.0,
      waitServer: 0.3,
      rights: 0.9,
      store: 2.1,
      storeCount: 1,
      processing: 128.4,
      json: 0.2,
      transfer: 0.6,
      parse: 0.4,
      paint: 12.0,
    },
  ],
};

/** A measurement that only shows the demo page. */
export function demoMeasurement(page: PageTiming = DEMO_PAGE_TIMING): Measurement {
  return {
    on: true,
    setOn() {},
    page,
    newPage() {},
    subscribe: () => () => {},
    fetch: (...a) => fetch(...a),
  };
}
