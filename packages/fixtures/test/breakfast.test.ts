import type { BreakfastDay, Booking } from '@hotelia/shared';
import { describe, expect, it } from 'vitest';
import { addDays, dayOfWeek } from '../src/dates.js';
import { BREAKFAST_HISTORY_DAYS, generateDataset, WEATHER_FORECAST_DAYS } from '../src/index.js';

const dataset = generateDataset();
const day0 = dataset.meta.anchorDate;
const cities = [...new Set(dataset.hotels.map((h) => h.city))];
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const month = (iso: string) => Number(iso.slice(5, 7));

const daysOf = (hotel: string): BreakfastDay[] =>
  dataset.breakfast.filter((d) => d.hotel === hotel);
const qty = (day: BreakfastDay, item: string, field: 'prepared' | 'consumed' | 'wasted') =>
  day.items.find((i) => i.item === item)?.[field] ?? 0;

describe('weather', () => {
  it('covers every city from day -365 to day +7, observed before day 0 and forecast after', () => {
    for (const city of cities) {
      const own = dataset.weather.filter((w) => w.city === city);
      expect(own).toHaveLength(BREAKFAST_HISTORY_DAYS + WEATHER_FORECAST_DAYS + 1);
      own.forEach((w, i) => {
        expect(w.date).toBe(addDays(day0, i - BREAKFAST_HISTORY_DAYS));
        expect(w.kind).toBe(w.date < day0 ? 'observed' : 'forecast');
      });
    }
  });

  it('is warmer in summer than in winter, and in Nice than in Lille', () => {
    const tmax = (city: string, months: number[]) =>
      mean(
        dataset.weather
          .filter((w) => w.city === city && months.includes(month(w.date)))
          .map((w) => w.tempMaxC),
      );
    for (const city of cities)
      expect(tmax(city, [7, 8]), city).toBeGreaterThan(tmax(city, [1, 2]) + 8);
    const all = [...Array(12).keys()].map((m) => m + 1);
    expect(tmax('Nice', all)).toBeGreaterThan(tmax('Lille', all) + 2);
  });

  it('rains more in Lille than in Marseille, and snows only when it is cold', () => {
    const rainy = (city: string) =>
      dataset.weather.filter((w) => w.city === city && w.precipitationMm > 0).length;
    expect(rainy('Lille')).toBeGreaterThan(rainy('Marseille') * 1.4);
    for (const w of dataset.weather.filter((x) => x.condition === 'snow')) {
      expect(w.tempMaxC).toBeLessThan(4);
    }
  });
});

describe('breakfast history', () => {
  it('has the 365 mornings before day 0 for every hotel', () => {
    expect(dataset.breakfastItems).toHaveLength(6);
    for (const hotel of dataset.hotels) {
      const own = daysOf(hotel.code);
      expect(own).toHaveLength(BREAKFAST_HISTORY_DAYS);
      own.forEach((d, i) => expect(d.date).toBe(addDays(day0, i - BREAKFAST_HISTORY_DAYS)));
    }
  });

  it('matches the bookings on the last 29 mornings', () => {
    const inHouse = (b: Booking, morning: string) =>
      b.roomNumber !== null && b.arrival < morning && b.departure >= morning;
    for (const hotel of dataset.hotels) {
      const own = dataset.bookings.filter((b) => b.hotel === hotel.code);
      for (const d of daysOf(hotel.code).slice(-29)) {
        const guests = own.filter((b) => inHouse(b, d.date));
        expect(d.guestsInHouse, `${hotel.code} ${d.date}`).toBe(
          guests.reduce((s, b) => s + b.adults + b.children, 0),
        );
        expect(d.breakfastIncludedGuests).toBe(
          guests.filter((b) => b.breakfastIncluded).reduce((s, b) => s + b.adults + b.children, 0),
        );
      }
    }
  });

  it('sums the waste of the items in kg and euros', () => {
    const items = new Map(dataset.breakfastItems.map((i) => [i.code, i]));
    for (const d of dataset.breakfast.slice(0, 500)) {
      const kg = d.items.reduce((s, i) => s + i.wasted * (items.get(i.item)?.unitWeightKg ?? 0), 0);
      const eur = d.items.reduce((s, i) => s + i.wasted * (items.get(i.item)?.unitCostEur ?? 0), 0);
      expect(d.wasteKg).toBeCloseTo(kg, 2);
      expect(d.wasteEur).toBeCloseTo(eur, 1);
    }
  });

  it('wastes 10 to 35 % of the pastries, and sometimes runs out of croissants', () => {
    for (const item of ['croissant', 'painAuChocolat']) {
      const prepared = dataset.breakfast.reduce((s, d) => s + qty(d, item, 'prepared'), 0);
      const wasted = dataset.breakfast.reduce((s, d) => s + qty(d, item, 'wasted'), 0);
      expect(wasted / prepared, item).toBeGreaterThan(0.1);
      expect(wasted / prepared, item).toBeLessThan(0.35);
    }
    const soldOut = dataset.breakfast.filter(
      (d) => qty(d, 'croissant', 'prepared') > 0 && qty(d, 'croissant', 'wasted') === 0,
    ).length;
    expect(soldOut / dataset.breakfast.length).toBeGreaterThan(0.01);
    expect(soldOut / dataset.breakfast.length).toBeLessThan(0.15);
  });

  it('fills business hotels on weekdays and leisure hotels in summer', () => {
    const marc = daysOf('AUR-LYS-01').slice(0, -29);
    const weekday = marc.filter((d) => [2, 3, 4].includes(dayOfWeek(d.date)));
    const weekend = marc.filter((d) => [0, 6].includes(dayOfWeek(d.date)));
    expect(mean(weekday.map((d) => d.guestsInHouse))).toBeGreaterThan(
      mean(weekend.map((d) => d.guestsInHouse)),
    );
    expect(mean(weekday.map((d) => d.businessShare))).toBeGreaterThan(0.5);

    const nice = daysOf('OMB-NCE-01');
    const summer = nice.filter((d) => [7, 8].includes(month(d.date)));
    const winter = nice.filter((d) => [1, 2].includes(month(d.date)));
    expect(mean(summer.map((d) => d.guestsInHouse))).toBeGreaterThan(
      mean(winter.map((d) => d.guestsInHouse)) * 1.15,
    );
  });

  it('serves more breakfasts per guest on rainy days (guests stay in)', () => {
    const weather = new Map(dataset.weather.map((w) => [`${w.city}/${w.date}`, w]));
    const city = new Map(dataset.hotels.map((h) => [h.code, h.city]));
    const rate = (condition: string) =>
      mean(
        dataset.breakfast
          .filter((d) => weather.get(`${city.get(d.hotel)}/${d.date}`)?.condition === condition)
          .map((d) => d.covers / Math.max(1, d.guestsInHouse)),
      );
    expect(rate('rain')).toBeGreaterThan(rate('sunny') + 0.02);
  });
});

describe('forecastability (acceptance of 3.3)', () => {
  /**
   * A simple forecast that uses what is known the evening before (guests in house, day of week),
   * fitted on the first 9 months, against the naive mean of the last 28 days, on the last 3.
   */
  it('lets a simple model beat a 28-day moving average by a wide margin, but not perfectly', () => {
    let modelError = 0;
    let naiveError = 0;
    let total = 0;
    for (const hotel of dataset.hotels) {
      const own = daysOf(hotel.code);
      const train = own.slice(0, -90);
      const test = own.slice(-90);
      for (const item of dataset.breakfastItems.map((i) => i.code)) {
        const perGuest = [0, 1, 2, 3, 4, 5, 6].map((dow) => {
          const days = train.filter((d) => dayOfWeek(d.date) === dow);
          const eaten = days.reduce((s, d) => s + qty(d, item, 'consumed'), 0);
          return (
            eaten /
            Math.max(
              1,
              days.reduce((s, d) => s + d.guestsInHouse, 0),
            )
          );
        });
        for (const d of test) {
          const index = own.indexOf(d);
          const actual = qty(d, item, 'consumed');
          const model = (perGuest[dayOfWeek(d.date)] ?? 0) * d.guestsInHouse;
          const naive = mean(own.slice(index - 28, index).map((x) => qty(x, item, 'consumed')));
          modelError += Math.abs(model - actual);
          naiveError += Math.abs(naive - actual);
          total += actual;
        }
      }
    }
    expect(modelError).toBeLessThan(naiveError * 0.75);
    expect(modelError / total).toBeGreaterThan(0.04);
  });

  it('changes with the seed', () => {
    const other = generateDataset({ seed: 1 });
    expect(other.breakfast.map((d) => d.covers)).not.toEqual(
      dataset.breakfast.map((d) => d.covers),
    );
    expect(other.weather.map((w) => w.tempMaxC)).not.toEqual(
      dataset.weather.map((w) => w.tempMaxC),
    );
  });
});
