import type { GuestLanguage, LoyaltyTier, Member, RoomType, StayPurpose } from '@hotelia/shared';

/**
 * Hand-written members of the demo scenarios (docs/FONCTIONNALITES.md). They all arrive at
 * AUR-LYS-01 (Marc's hotel) on day 0: the 7 a.m. briefing (2.1) and the overbooking plan (2.3)
 * always have them.
 */
export const STORY_MEMBERS: readonly Member[] = [
  {
    id: 'M00001',
    salutation: 'mr',
    firstName: 'Laurent',
    lastName: 'Durand',
    email: 'laurent.durand@courriel.example',
    phone: '+33 6 39 98 00 01',
    language: 'fr',
    tier: 'platinum',
    points: 48_200,
    memberSince: '2017-03-14',
    // « M. Durand, Platinum, 12e séjour, préfère un étage élevé, allergique aux plumes »
    pastStays: 11,
    preferences: ['highFloor', 'quietRoom'],
    allergies: ['feathers'],
    favouriteHotel: 'AUR-LYS-01',
  },
  {
    id: 'M00002',
    salutation: 'mrs',
    firstName: 'Hélène',
    lastName: 'Marchetti',
    email: 'helene.marchetti@messagerie.example',
    phone: '+33 6 39 98 00 02',
    language: 'fr',
    tier: 'diamond',
    points: 152_900,
    memberSince: '2012-09-02',
    pastStays: 34,
    preferences: ['kingBed', 'lateCheckOut', 'sparklingWater'],
    allergies: [],
    favouriteHotel: 'AUR-LYS-01',
  },
  {
    id: 'M00003',
    salutation: 'mr',
    firstName: 'Kenji',
    lastName: 'Watanabe',
    email: 'kenji.watanabe@inbox.example',
    phone: '+33 6 39 98 00 03',
    // The interpreter scenario (1.3): a guest who speaks neither French nor English.
    language: 'ja',
    tier: 'gold',
    points: 14_350,
    memberSince: '2023-05-21',
    pastStays: 4,
    preferences: ['highFloor', 'twinBeds'],
    allergies: ['shellfish'],
    favouriteHotel: null,
  },
];

/** Day-0 stays of the story members at AUR-LYS-01. */
export const STORY_STAYS: readonly {
  memberId: string;
  roomType: RoomType;
  minFloor: number;
  nights: number;
  adults: number;
  purpose: StayPurpose;
}[] = [
  {
    memberId: 'M00001',
    roomType: 'double',
    minFloor: 6,
    nights: 2,
    adults: 1,
    purpose: 'business',
  },
  { memberId: 'M00002', roomType: 'suite', minFloor: 1, nights: 3, adults: 2, purpose: 'leisure' },
  { memberId: 'M00003', roomType: 'twin', minFloor: 5, nights: 4, adults: 2, purpose: 'leisure' },
];

/** Marc's hotel, where Léa and Nadia work: most demo scenarios happen there. */
export const MARC_HOTEL = 'AUR-LYS-01';

/** Hotel overbooked in the demo: Marc's. */
export const OVERBOOKED_HOTEL = MARC_HOTEL;

/** A guest who has a booking but no room: who to relocate is the agent's call (2.3). */
export interface ExtraBooking {
  /** A member of this tier, or a guest without loyalty account (null). */
  tier: LoyaltyTier | null;
  language: GuestLanguage;
  roomType: RoomType;
  nights: number;
  adults: number;
  children: number;
  purpose: StayPurpose;
}

/**
 * Overbooked nights of AUR-LYS-01: day 0 (« 3 clients arrivent ce soir sans chambre »), day 1
 * and day 3. `extraBookings` is the number of guests without a room that night, carried-over
 * stays included; `arrivals` are the bookings that arrive that day without a room. Varied on
 * purpose: status, length of stay, party size.
 */
export const OVERBOOKING_PLAN: readonly {
  dayOffset: number;
  extraBookings: number;
  arrivals: readonly ExtraBooking[];
}[] = [
  {
    dayOffset: 0,
    extraBookings: 3,
    arrivals: [
      {
        tier: 'gold',
        language: 'fr',
        roomType: 'superior',
        nights: 2,
        adults: 2,
        children: 1,
        purpose: 'family',
      },
      {
        tier: null,
        language: 'en',
        roomType: 'double',
        nights: 1,
        adults: 1,
        children: 0,
        purpose: 'business',
      },
      {
        tier: 'silver',
        language: 'fr',
        roomType: 'double',
        nights: 1,
        adults: 2,
        children: 0,
        purpose: 'leisure',
      },
    ],
  },
  {
    dayOffset: 1,
    extraBookings: 2,
    arrivals: [
      {
        tier: null,
        language: 'de',
        roomType: 'twin',
        nights: 1,
        adults: 2,
        children: 0,
        purpose: 'leisure',
      },
    ],
  },
  {
    dayOffset: 3,
    extraBookings: 4,
    arrivals: [
      {
        tier: 'platinum',
        language: 'fr',
        roomType: 'double',
        nights: 1,
        adults: 1,
        children: 0,
        purpose: 'business',
      },
      {
        tier: 'member',
        language: 'es',
        roomType: 'double',
        nights: 1,
        adults: 2,
        children: 0,
        purpose: 'leisure',
      },
      {
        tier: null,
        language: 'fr',
        // AUR-LYS-01 sells no single room: a solo traveller books a double.
        roomType: 'double',
        nights: 1,
        adults: 1,
        children: 0,
        purpose: 'business',
      },
      {
        tier: null,
        language: 'it',
        roomType: 'twin',
        nights: 1,
        adults: 2,
        children: 0,
        purpose: 'leisure',
      },
    ],
  },
];
