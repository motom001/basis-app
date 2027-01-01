import { TREND_TEXTS_DE, TREND_TEXTS_EN, Trend, Trends } from "@basis-app/ui";
import type { Say } from "../example.js";

const room = [20.1, 20, 19.8, 19.9, 20.4, 21, 21.3, 21.2, 21.4, 21.5, 21.3, 21.5];
const roof = [0, 0, 120, 480, 1250, 2400, null, null, 3100, 2750, 1900, 2150];
const load = [6, 5, 7, 6, 31, 44, 38, 12, 7, 6, 8, 7];

export default function House({ say }: { readonly say: Say }) {
  const number = (value: number) => value.toLocaleString(say("de", "en"));
  const hours = (values: readonly (number | null)[]) =>
    values.map((value, hour) => ({ at: `${String(hour + 4).padStart(2, "0")}:00`, value }));
  const texts = say(TREND_TEXTS_DE, TREND_TEXTS_EN);
  return (
    <Trends>
      <Trend
        title={say("Wohnzimmer", "Living room")}
        points={hours(room)}
        format={(value) => `${number(value)} °C`}
        from={18}
        to={23}
        texts={texts}
      />
      <Trend
        title={say("Strom vom Dach", "Power from the roof")}
        points={hours(roof)}
        format={(value) => `${number(value)} W`}
        texts={texts}
      />
      <Trend
        title="CPU"
        points={hours(load)}
        format={(value) => `${number(value)} %`}
        to={100}
        texts={texts}
      >
        <p>{say("Anteil an 4 Kernen", "Share of 4 cores")}</p>
      </Trend>
    </Trends>
  );
}
