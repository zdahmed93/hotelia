import type { Hotel, WeatherDay } from '@hotelia/shared';
import { CLIMATE } from '../data/breakfast.js';
import { addDays, dayOfYear } from '../dates.js';
import { createRng } from '../random.js';

/** Mornings of breakfast history before day 0 (and days of observed weather). */
export const BREAKFAST_HISTORY_DAYS = 365;
/** Days of forecast after day 0 (`weather.forecast` event of 6.2). */
export const WEATHER_FORECAST_DAYS = 7;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Daily weather of each city of the group, from day -365 to day +7: a seasonal curve plus
 * autocorrelated anomalies, and rain that tends to last several days.
 */
export function generateWeather(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
): WeatherDay[] {
  const cities = [...new Set(hotels.map((h) => h.city))];
  const days: WeatherDay[] = [];
  for (const city of cities) {
    const climate = CLIMATE[city];
    if (!climate) throw new Error(`No climate for ${city}`);
    const rng = createRng(seed, `weather:${city}`);
    let anomaly = 0;
    let rainedYesterday = false;
    for (let offset = -BREAKFAST_HISTORY_DAYS; offset <= WEATHER_FORECAST_DAYS; offset++) {
      const date = addDays(anchorDate, offset);
      // Warmest around July 20 (day 201).
      const season = Math.cos((2 * Math.PI * (dayOfYear(date) - 201)) / 365);
      anomaly = 0.7 * anomaly + rng.normal(0, 2);
      const tempMaxC = round1(climate.meanMaxC + climate.amplitudeC * season + anomaly);
      const tempMinC = round1(tempMaxC - rng.int(5, 10) - rng.float());
      // A bit wetter in winter, and wet spells.
      const rainChance = climate.rain * (1 - 0.25 * season) + (rainedYesterday ? 0.15 : 0);
      const wet = rng.chance(rainChance);
      rainedYesterday = wet;
      const precipitationMm = wet ? Math.max(0.2, round1(Math.exp(rng.normal(1.2, 0.8)))) : 0;
      days.push({
        city,
        date,
        kind: offset < 0 ? 'observed' : 'forecast',
        condition: wet
          ? tempMaxC < 3
            ? 'snow'
            : 'rain'
          : rng.chance(climate.sun)
            ? 'sunny'
            : 'cloudy',
        tempMinC,
        tempMaxC,
        precipitationMm,
      });
    }
  }
  return days;
}
