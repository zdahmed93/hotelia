import type { BreakdownPhoto, RoomPhoto } from '../scenarios.js';

const pexels = (photoId: string, author: string | null) => ({
  provider: 'Pexels' as const,
  photoId,
  url: `https://www.pexels.com/photo/${photoId}/`,
  author,
});

/**
 * Breakdown photos (3.1): free stock photos from Pexels, re-encoded without metadata. Priority
 * follows the maintenance procedure (signalement-maintenance.pdf).
 */
export const BREAKDOWN_PHOTOS: readonly BreakdownPhoto[] = [
  {
    id: 'BD01',
    file: 'photos/breakdowns/leaking-pipe.jpg',
    description: 'Canalisation qui fuit au niveau d’un raccord, eau qui goutte.',
    expected: {
      category: 'plumbing',
      priority: 'high',
      mentions: ['fuite', 'canalisation', 'tuyau'],
    },
    source: pexels('15206136', 'Swastik Arora'),
  },
  {
    id: 'BD02',
    file: 'photos/breakdowns/broken-bulb.jpg',
    description: 'Culot d’ampoule cassée, le verre a disparu.',
    expected: { category: 'electrical', priority: 'low', mentions: ['ampoule'] },
    source: pexels('128665', null),
  },
  {
    id: 'BD03',
    file: 'photos/breakdowns/peeling-paint.jpg',
    description: 'Mur dont la peinture s’écaille par plaques.',
    expected: { category: 'decoration', priority: 'low', mentions: ['peinture', 'mur'] },
    source: pexels('18841688', null),
  },
  {
    id: 'BD04',
    file: 'photos/breakdowns/broken-chair.jpg',
    description: 'Chaise dont le dossier est cassé, morceaux au sol.',
    expected: { category: 'furniture', priority: 'low', mentions: ['chaise'] },
    source: pexels('13251157', 'Ashlyn Miller'),
  },
];

/**
 * Room photos inspected against the Escale checklist (3.6): 3 rooms ready to sell, 3 with a
 * clear non-conformity. Free stock photos only showed unmade beds clearly (decision of the
 * developer, phase 1 increment 8): the non-conformities are about the bed, and the floor once.
 */
export const ROOM_PHOTOS: readonly RoomPhoto[] = [
  {
    id: 'RM01',
    file: 'photos/rooms/room-01.jpg',
    brand: 'ESC',
    description: 'Chambre prête : lit fait, oreillers en place, bureau rangé.',
    expected: { compliant: ['ESC-01'], nonCompliant: [] },
    source: pexels('19988067', 'Uyohoini Solomon'),
  },
  {
    id: 'RM02',
    file: 'photos/rooms/room-02.jpg',
    brand: 'ESC',
    description: 'Chambre prête : lit fait, couette rabattue, parquet dégagé.',
    expected: { compliant: ['ESC-01', 'ESC-07'], nonCompliant: [] },
    source: pexels('6186819', 'Max Vakhtbovych'),
  },
  {
    id: 'RM03',
    file: 'photos/rooms/room-03.jpg',
    brand: 'ESC',
    description:
      'Chambre prête : lit fait avec plaid et coussins, moquette propre. La couette garde quelques plis : le lit n’est pas jugé par les évals.',
    expected: { compliant: ['ESC-07'], nonCompliant: [] },
    source: pexels('14580368', null),
  },
  {
    id: 'RM04',
    file: 'photos/rooms/room-04.jpg',
    brand: 'ESC',
    description: 'Lit défait : draps froissés, oreillers en désordre.',
    expected: {
      compliant: [],
      nonCompliant: [
        { criterion: 'ESC-01', reason: 'Lit défait : draps froissés, oreillers en désordre.' },
      ],
    },
    source: pexels('9320534', null),
  },
  {
    id: 'RM05',
    file: 'photos/rooms/room-05.jpg',
    brand: 'ESC',
    description: 'Lit défait : drap repoussé, couette en boule.',
    expected: {
      compliant: [],
      nonCompliant: [{ criterion: 'ESC-01', reason: 'Lit défait : drap et couette en désordre.' }],
    },
    source: pexels('5628406', 'Edgard Motta'),
  },
  {
    id: 'RM06',
    file: 'photos/rooms/room-06.jpg',
    brand: 'ESC',
    description: 'Lit défait et magazines laissés au sol.',
    expected: {
      compliant: [],
      nonCompliant: [
        { criterion: 'ESC-01', reason: 'Lit défait : couette rejetée sur le côté.' },
        { criterion: 'ESC-07', reason: 'Magazines et objets laissés au sol.' },
      ],
    },
    source: pexels('20390778', null),
  },
];
