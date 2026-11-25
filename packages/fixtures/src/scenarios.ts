import { hotelCodeSchema } from '@hotelia/shared';
import { z } from 'zod';

/**
 * Ground truth of an overbooked night, for the overbooking agent (2.3) and its evals: who has no
 * room, and how many rooms are free in the neighbouring hotels of the group.
 */
export const overbookingScenarioSchema = z.object({
  hotel: hotelCodeSchema,
  /** The overbooked night. */
  date: z.iso.date(),
  /** Bookings of that night without a room (arrivals of the day and carried-over stays). */
  overbookedBy: z.number().int().positive(),
  unassignedBookingIds: z.array(z.string()).min(1),
  neighbours: z
    .array(
      z.object({
        hotel: hotelCodeSchema,
        distanceKm: z.number().nonnegative(),
        /** Sellable rooms not booked that night, all types together. */
        freeRooms: z.number().int().nonnegative(),
      }),
    )
    .min(1),
});
export type OverbookingScenario = z.infer<typeof overbookingScenarioSchema>;
