// Spec 07: tonight's low for Delhi from Open-Meteo. Never guesses: anything missing or odd throws.
export const DELHI = { lat: 28.6139, lng: 77.209 };
export const OPEN_METEO_URL = `https://api.open-meteo.com/v1/forecast?latitude=${DELHI.lat}&longitude=${DELHI.lng}&hourly=temperature_2m&timezone=Asia%2FKolkata&past_days=1&forecast_days=2`; // past_days: a run after midnight still sees 6 PM onwards

export interface Low {
  minTempC: number;
  minAt: string; // local IST hour, e.g. "2026-12-20T06:00"
}

/** Lowest hourly temperature from 18:00 on `night` to 08:00 the next day (15 hours, IST). */
export function tonightsLow(body: unknown, night: string): Low {
  const h = (body as { hourly?: { time?: unknown; temperature_2m?: unknown } })?.hourly;
  if (!h || !Array.isArray(h.time) || !Array.isArray(h.temperature_2m) || h.time.length !== h.temperature_2m.length) throw new Error("forecast: unexpected shape");
  const next = new Date(Date.parse(`${night}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const from = `${night}T18:00`;
  const to = `${next}T08:00`;
  let low: Low | null = null;
  let hours = 0;
  for (let i = 0; i < h.time.length; i++) {
    const t = h.time[i];
    const v = h.temperature_2m[i];
    if (typeof t !== "string" || t < from || t > to) continue;
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`forecast: no value for ${t}`);
    hours++;
    if (!low || v < low.minTempC) low = { minTempC: v, minAt: t };
  }
  if (hours !== 15 || !low) throw new Error(`forecast: ${hours} of 15 night hours`);
  return low;
}

export const isCold = (minTempC: number, thresholdC: number) => minTempC <= thresholdC;

/** "6 AM" from "2026-12-20T06:00". */
export const hourLabel = (minAt: string) => {
  const h = Number(minAt.slice(11, 13));
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;
};
