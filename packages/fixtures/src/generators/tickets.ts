import type { Hotel, Room, RoomStatus, Ticket } from '@hotelia/shared';
import { OUT_OF_ORDER_TICKETS, TICKET_TEMPLATES } from '../data/operations.js';
import { MARC_HOTEL } from '../data/story.js';
import { addDays } from '../dates.js';
import { createRng } from '../random.js';
import { byCodeUnit } from '../compare.js';

export const TICKET_COUNT = 40;
/** Everyday tickets of Marc's hotel, on top of its out-of-order rooms. */
const MARC_TICKETS = 7;
/** Room 312 of Marc's hotel is left for the voice report example (3.4). */
const KEPT_ROOM = '312';

type Draft = Omit<Ticket, 'id'>;

/**
 * 40 tickets: one open ticket per out-of-order room, then everyday tickets over the last 45 days,
 * Marc's hotel first. Old ones are mostly resolved.
 */
export function generateTickets(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
  rooms: readonly Room[],
  roomStatuses: readonly RoomStatus[],
): Ticket[] {
  const rng = createRng(seed, 'tickets');
  const drafts = new Map<string, Draft[]>(hotels.map((h) => [h.code, []]));
  const add = (draft: Draft) => drafts.get(draft.hotel)?.push(draft);

  const outOfOrder = roomStatuses.filter((s) => s.housekeeping === 'outOfOrder');
  for (const room of outOfOrder) {
    const reason = room.outOfOrderReason ?? '';
    const kind = OUT_OF_ORDER_TICKETS[reason];
    if (!kind) throw new Error(`No ticket for the out-of-order reason "${reason}"`);
    add({
      hotel: room.hotel,
      roomNumber: room.number,
      place: null,
      ...kind,
      description: reason,
      source: rng.chance(0.7) ? 'staff' : 'inspection',
      status: rng.chance(0.5) ? 'open' : 'inProgress',
      createdOn: addDays(anchorDate, -rng.int(1, 3)),
      resolvedOn: null,
    });
  }

  const everyday = Math.max(0, TICKET_COUNT - outOfOrder.length);
  const others = hotels.filter((h) => h.code !== MARC_HOTEL);
  const blocked = new Set(outOfOrder.map((s) => `${s.hotel}/${s.number}`));
  for (let i = 0; i < everyday; i++) {
    const hotel =
      i < MARC_TICKETS ? hotels.find((h) => h.code === MARC_HOTEL) : others[i % others.length];
    if (!hotel) throw new Error(`Hotel ${MARC_HOTEL} is missing`);
    const isMarc = hotel.code === MARC_HOTEL;
    const templates = TICKET_TEMPLATES.filter((t) => !t.needs || hotel.amenities.includes(t.needs));
    const template = rng.pick(templates);
    // Marc's first two tickets: one resolved long ago, one opened yesterday.
    const daysAgo = isMarc && i === 0 ? 20 : isMarc && i === 1 ? 1 : rng.int(0, 45);
    const createdOn = addDays(anchorDate, -daysAgo);
    const resolved = isMarc && i < 2 ? i === 0 : daysAgo > 4 && rng.chance(0.75);
    const free = rooms.filter(
      (r) =>
        r.hotel === hotel.code &&
        !blocked.has(`${r.hotel}/${r.number}`) &&
        !(isMarc && r.number === KEPT_ROOM),
    );
    add({
      hotel: hotel.code,
      roomNumber: template.place ? null : rng.pick(free).number,
      place: template.place ?? null,
      category: template.category,
      priority: template.priority,
      title: template.title,
      description: template.description,
      source: template.place
        ? 'staff'
        : rng.weighted([
            ['staff', 0.6],
            ['guest', 0.3],
            ['inspection', 0.1],
          ] as const),
      status: resolved ? 'resolved' : rng.chance(0.5) ? 'open' : 'inProgress',
      createdOn,
      resolvedOn: resolved ? addDays(createdOn, rng.int(0, Math.min(4, daysAgo))) : null,
    });
  }

  const tickets: Ticket[] = [];
  for (const hotel of hotels) {
    const own = [...(drafts.get(hotel.code) ?? [])].sort((a, b) =>
      byCodeUnit(a.createdOn, b.createdOn),
    );
    const prefix = `T${hotel.code.replaceAll('-', '')}`;
    own.forEach((d, i) => tickets.push({ id: `${prefix}${String(i + 1).padStart(3, '0')}`, ...d }));
  }
  return tickets;
}
