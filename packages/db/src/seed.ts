import { sql } from 'drizzle-orm';
import type { Db } from './client.js';
import { hashPassword } from './password.js';
import { hotels, ownerHotels, users, type UserRole } from './schema.js';

/**
 * Minimal demo data for phase 0: 2 fictional hotels and the 4 demo accounts of
 * docs/FONCTIONNALITES.md. Phase 1 (packages/fixtures) adds the full fictional dataset.
 * Everything here is fictional; e-mails use the reserved `.example` domain.
 */
export const DEMO_HOTELS = [
  { code: 'AUR-LYS-01', name: 'Aurore Lyon Part-Dieu', brand: 'Aurore', city: 'Lyon' },
  { code: 'AUR-LYS-02', name: 'Aurore Lyon Confluence', brand: 'Aurore', city: 'Lyon' },
] as const;

type HotelCode = (typeof DEMO_HOTELS)[number]['code'];

export interface DemoAccount {
  email: string;
  displayName: string;
  role: UserRole;
  /** Hotel of a staff member or GM. */
  hotel?: HotelCode;
  /** Portfolio of an owner. */
  portfolio?: readonly HotelCode[];
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { email: 'lea@hotelia.example', displayName: 'Léa', role: 'staff', hotel: 'AUR-LYS-01' },
  { email: 'marc@hotelia.example', displayName: 'Marc', role: 'gm', hotel: 'AUR-LYS-01' },
  {
    email: 'sophie@hotelia.example',
    displayName: 'Sophie',
    role: 'owner',
    portfolio: ['AUR-LYS-01', 'AUR-LYS-02'],
  },
  { email: 'admin@hotelia.example', displayName: 'Admin', role: 'admin' },
];

/** Idempotent: upserts hotels and accounts (the password hash follows DEMO_PASSWORD). */
export async function seedDemoData(db: Db, options: { password: string }): Promise<void> {
  const passwordHash = await hashPassword(options.password);
  await db.transaction(async (tx) => {
    const hotelRows = await tx
      .insert(hotels)
      .values([...DEMO_HOTELS])
      .onConflictDoUpdate({
        target: hotels.code,
        set: { name: sql`excluded.name`, brand: sql`excluded.brand`, city: sql`excluded.city` },
      })
      .returning({ id: hotels.id, code: hotels.code });
    const hotelId = new Map(hotelRows.map((h) => [h.code, h.id]));
    const idOf = (code: HotelCode): string => {
      const id = hotelId.get(code);
      if (!id) throw new Error(`Seed: hotel ${code} missing`);
      return id;
    };

    for (const account of DEMO_ACCOUNTS) {
      const values = {
        email: account.email,
        displayName: account.displayName,
        role: account.role,
        hotelId: account.hotel ? idOf(account.hotel) : null,
        passwordHash,
      };
      const [user] = await tx
        .insert(users)
        .values(values)
        .onConflictDoUpdate({
          target: users.email,
          set: {
            displayName: values.displayName,
            role: values.role,
            hotelId: values.hotelId,
            passwordHash: values.passwordHash,
          },
        })
        .returning({ id: users.id });
      if (!user) throw new Error(`Seed: account ${account.email} not written`);
      for (const code of account.portfolio ?? []) {
        await tx
          .insert(ownerHotels)
          .values({ ownerId: user.id, hotelId: idOf(code) })
          .onConflictDoNothing();
      }
    }
  });
}
