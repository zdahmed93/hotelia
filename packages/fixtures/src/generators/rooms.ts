import type { BrandSegment, Hotel, Room, RoomType } from '@hotelia/shared';
import { BRANDS } from '../data/brands.js';
import { createRng } from '../random.js';

export const ROOM_CAPACITY: Record<RoomType, number> = {
  single: 1,
  double: 2,
  twin: 2,
  superior: 3,
  suite: 4,
};

/** Room mix of a regular floor. */
const MIX: Record<BrandSegment, readonly (readonly [RoomType, number])[]> = {
  economy: [
    ['single', 0.15],
    ['double', 0.55],
    ['twin', 0.3],
  ],
  midscale: [
    ['double', 0.5],
    ['twin', 0.27],
    ['superior', 0.23],
  ],
  luxury: [
    ['double', 0.45],
    ['superior', 0.45],
    ['suite', 0.1],
  ],
};

/** Suites on the top floor (none in the economy brand). */
const TOP_FLOOR_SUITES: Record<BrandSegment, number> = { economy: 0, midscale: 2, luxury: 3 };

export function generateRooms(seed: number, hotels: readonly Hotel[]): Room[] {
  const segment = new Map(BRANDS.map((b) => [b.code, b.segment]));
  const rooms: Room[] = [];
  for (const hotel of hotels) {
    const rng = createRng(seed, `rooms:${hotel.code}`);
    const brand = segment.get(hotel.brand);
    if (!brand) throw new Error(`Unknown brand ${hotel.brand}`);
    for (let floor = 1; floor <= hotel.floors; floor++) {
      for (let n = 1; n <= hotel.roomsPerFloor; n++) {
        const suite = floor === hotel.floors && n <= TOP_FLOOR_SUITES[brand];
        const type: RoomType = suite ? 'suite' : rng.weighted(MIX[brand]);
        rooms.push({
          hotel: hotel.code,
          number: `${floor}${String(n).padStart(2, '0')}`,
          floor,
          type,
          capacity: ROOM_CAPACITY[type],
        });
      }
    }
  }
  return rooms;
}
