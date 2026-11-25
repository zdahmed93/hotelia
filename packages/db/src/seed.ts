import { BRANDS, HOTELS, OWNER_PORTFOLIO } from '@hotelia/fixtures/catalog';
import type { HotelCode } from '@hotelia/shared';
import { sql } from 'drizzle-orm';
import type { Db } from './client.js';
import { hashPassword } from './password.js';
import { hotels, ownerHotels, users, type UserRole } from './schema.js';

/**
 * Demo data: the 12 fictional hotels of packages/fixtures and the 5 demo accounts of
 * docs/FONCTIONNALITES.md. The rest of the fictional dataset is loaded by the phases that use it.
 * Everything here is fictional; e-mails use the reserved `.example` domain.
 */
const brandName = new Map(BRANDS.map((b) => [b.code, b.name]));

export const DEMO_HOTELS = HOTELS.map((h) => {
  const brand = brandName.get(h.brand);
  if (!brand) throw new Error(`Seed: unknown brand ${h.brand} for ${h.code}`);
  return { code: h.code, name: h.name, brand, city: h.city };
});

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
  { email: 'nadia@hotelia.example', displayName: 'Nadia', role: 'staff', hotel: 'AUR-LYS-01' },
  { email: 'marc@hotelia.example', displayName: 'Marc', role: 'gm', hotel: 'AUR-LYS-01' },
  {
    email: 'sophie@hotelia.example',
    displayName: 'Sophie',
    role: 'owner',
    portfolio: OWNER_PORTFOLIO,
  },
  { email: 'admin@hotelia.example', displayName: 'Admin', role: 'admin' },
];

/** Idempotent: upserts hotels and accounts (the password hash follows DEMO_PASSWORD). */
export async function seedDemoData(db: Db, options: { password: string }): Promise<void> {
  const passwordHash = await hashPassword(options.password);
  await db.transaction(async (tx) => {
    const hotelRows = await tx
      .insert(hotels)
      .values(DEMO_HOTELS)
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
