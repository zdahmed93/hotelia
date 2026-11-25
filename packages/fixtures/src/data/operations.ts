import type { Product, Supplier, TicketCategory, TicketPriority } from '@hotelia/shared';

/** Fictional suppliers of the group. Any resemblance to a real company is unintended. */
export const SUPPLIERS: readonly Supplier[] = [
  {
    id: 'SUP01',
    name: 'Crèmerie Valfleury',
    categories: ['dairy'],
    email: 'commandes@cremerie-valfleury.example',
    phone: '+33 1 99 00 10 01',
    leadTimeDays: 2,
  },
  {
    id: 'SUP02',
    name: 'Fournil Sarrasin',
    categories: ['bakery'],
    email: 'commandes@fournil-sarrasin.example',
    phone: '+33 1 99 00 10 02',
    leadTimeDays: 1,
  },
  {
    id: 'SUP03',
    name: 'Boissons Tilleul et Cie',
    categories: ['beverages'],
    email: 'commandes@boissons-tilleul.example',
    phone: '+33 1 99 00 10 03',
    leadTimeDays: 4,
  },
  {
    id: 'SUP04',
    name: 'Clarté Hygiène',
    categories: ['amenities'],
    email: 'commandes@clarte-hygiene.example',
    phone: '+33 1 99 00 10 04',
    leadTimeDays: 5,
  },
  {
    id: 'SUP05',
    name: 'Blanchisserie Azalée',
    categories: ['linen'],
    email: 'commandes@blanchisserie-azalee.example',
    phone: '+33 1 99 00 10 05',
    leadTimeDays: 2,
  },
  {
    id: 'SUP06',
    name: 'Droguerie Pivoine',
    categories: ['cleaning'],
    email: 'commandes@droguerie-pivoine.example',
    phone: '+33 1 99 00 10 06',
    leadTimeDays: 4,
  },
];

/** Product catalogue, with its daily use per 100 rooms (sizing of par levels, not exported). */
export const PRODUCTS: readonly (Product & { dailyUsePer100Rooms: number })[] = [
  {
    sku: 'P001',
    name: 'Lait demi-écrémé UHT',
    category: 'dairy',
    unit: 'carton',
    packaging: 'Carton de 6 × 1 L',
    supplier: 'SUP01',
    unitPriceEur: 5.4,
    dailyUsePer100Rooms: 3,
  },
  {
    sku: 'P002',
    name: 'Beurre doux en portions',
    category: 'dairy',
    unit: 'box',
    packaging: 'Boîte de 100 portions de 10 g',
    supplier: 'SUP01',
    unitPriceEur: 11.9,
    dailyUsePer100Rooms: 1,
  },
  {
    sku: 'P003',
    name: 'Yaourt nature',
    category: 'dairy',
    unit: 'pack',
    packaging: 'Pack de 12 pots de 125 g',
    supplier: 'SUP01',
    unitPriceEur: 3.2,
    dailyUsePer100Rooms: 2,
  },
  {
    sku: 'P004',
    name: 'Emmental en tranches',
    category: 'dairy',
    unit: 'pack',
    packaging: 'Paquet de 500 g',
    supplier: 'SUP01',
    unitPriceEur: 6.8,
    dailyUsePer100Rooms: 1,
  },
  {
    sku: 'P005',
    name: 'Croissants pur beurre surgelés',
    category: 'bakery',
    unit: 'carton',
    packaging: 'Carton de 60 pièces',
    supplier: 'SUP02',
    unitPriceEur: 21,
    dailyUsePer100Rooms: 1,
  },
  {
    sku: 'P006',
    name: 'Pains au chocolat surgelés',
    category: 'bakery',
    unit: 'carton',
    packaging: 'Carton de 60 pièces',
    supplier: 'SUP02',
    unitPriceEur: 23.4,
    dailyUsePer100Rooms: 0.7,
  },
  {
    sku: 'P007',
    name: 'Baguettes précuites',
    category: 'bakery',
    unit: 'carton',
    packaging: 'Carton de 30 pièces',
    supplier: 'SUP02',
    unitPriceEur: 12.6,
    dailyUsePer100Rooms: 0.8,
  },
  {
    sku: 'P008',
    name: 'Café en grains',
    category: 'beverages',
    unit: 'bag',
    packaging: 'Sac de 1 kg',
    supplier: 'SUP03',
    unitPriceEur: 16.5,
    dailyUsePer100Rooms: 0.6,
  },
  {
    sku: 'P009',
    name: "Jus d'orange",
    category: 'beverages',
    unit: 'carton',
    packaging: 'Carton de 6 × 1 L',
    supplier: 'SUP03',
    unitPriceEur: 10.2,
    dailyUsePer100Rooms: 2,
  },
  {
    sku: 'P010',
    name: 'Eau minérale 50 cl',
    category: 'beverages',
    unit: 'pack',
    packaging: 'Pack de 24 bouteilles',
    supplier: 'SUP03',
    unitPriceEur: 7.9,
    dailyUsePer100Rooms: 1.5,
  },
  {
    sku: 'P011',
    name: 'Thés assortis',
    category: 'beverages',
    unit: 'box',
    packaging: 'Boîte de 100 sachets',
    supplier: 'SUP03',
    unitPriceEur: 9.8,
    dailyUsePer100Rooms: 0.3,
  },
  {
    sku: 'P012',
    name: 'Savons 30 g',
    category: 'amenities',
    unit: 'carton',
    packaging: 'Carton de 500 pièces',
    supplier: 'SUP04',
    unitPriceEur: 42,
    dailyUsePer100Rooms: 0.15,
  },
  {
    sku: 'P013',
    name: 'Gel douche 30 ml',
    category: 'amenities',
    unit: 'carton',
    packaging: 'Carton de 300 flacons',
    supplier: 'SUP04',
    unitPriceEur: 54,
    dailyUsePer100Rooms: 0.25,
  },
  {
    sku: 'P014',
    name: 'Shampooing 30 ml',
    category: 'amenities',
    unit: 'carton',
    packaging: 'Carton de 300 flacons',
    supplier: 'SUP04',
    unitPriceEur: 51,
    dailyUsePer100Rooms: 0.22,
  },
  {
    sku: 'P015',
    name: 'Papier toilette',
    category: 'amenities',
    unit: 'pack',
    packaging: 'Colis de 96 rouleaux',
    supplier: 'SUP04',
    unitPriceEur: 38.5,
    dailyUsePer100Rooms: 0.4,
  },
  {
    sku: 'P016',
    name: 'Draps 160 × 300 cm',
    category: 'linen',
    unit: 'pack',
    packaging: 'Lot de 10 draps',
    supplier: 'SUP05',
    unitPriceEur: 64,
    dailyUsePer100Rooms: 1.2,
  },
  {
    sku: 'P017',
    name: 'Serviettes de bain',
    category: 'linen',
    unit: 'pack',
    packaging: 'Lot de 10 serviettes',
    supplier: 'SUP05',
    unitPriceEur: 39,
    dailyUsePer100Rooms: 1.5,
  },
  {
    sku: 'P018',
    name: "Taies d'oreiller",
    category: 'linen',
    unit: 'pack',
    packaging: 'Lot de 20 taies',
    supplier: 'SUP05',
    unitPriceEur: 28,
    dailyUsePer100Rooms: 0.8,
  },
  {
    sku: 'P019',
    name: 'Détergent multi-surfaces',
    category: 'cleaning',
    unit: 'can',
    packaging: 'Bidon de 5 L',
    supplier: 'SUP06',
    unitPriceEur: 14.9,
    dailyUsePer100Rooms: 0.25,
  },
  {
    sku: 'P020',
    name: 'Désinfectant sanitaires',
    category: 'cleaning',
    unit: 'can',
    packaging: 'Bidon de 5 L',
    supplier: 'SUP06',
    unitPriceEur: 18.6,
    dailyUsePer100Rooms: 0.2,
  },
  {
    sku: 'P021',
    name: 'Sacs poubelle 50 L',
    category: 'cleaning',
    unit: 'carton',
    packaging: 'Carton de 500 sacs',
    supplier: 'SUP06',
    unitPriceEur: 27.5,
    dailyUsePer100Rooms: 0.12,
  },
];

/**
 * Products below their reorder point at Marc's hotel on day 0 (3.2): towels, detergent and
 * bin bags (out of stock), from 2 suppliers. None of them is in a pending order.
 */
export const LOW_STOCK_SKUS: readonly string[] = ['P017', 'P019', 'P021'];

/** SKU whose stock is 0 at Marc's hotel. */
export const OUT_OF_STOCK_SKU = 'P021';

/**
 * Orders validated by Marc and awaiting delivery (3.5): the delivery notes of increment 7 are
 * checked against them (« 2 cartons de lait manquants, prix du beurre différent »).
 */
export const PENDING_ORDERS: readonly {
  supplier: string;
  orderedDaysAgo: number;
  lines: readonly { sku: string; quantity: number }[];
}[] = [
  {
    supplier: 'SUP01',
    orderedDaysAgo: 2,
    lines: [
      { sku: 'P001', quantity: 12 },
      { sku: 'P002', quantity: 4 },
      { sku: 'P003', quantity: 10 },
    ],
  },
  {
    supplier: 'SUP02',
    orderedDaysAgo: 1,
    lines: [
      { sku: 'P005', quantity: 4 },
      { sku: 'P006', quantity: 3 },
      { sku: 'P007', quantity: 4 },
    ],
  },
  {
    supplier: 'SUP03',
    orderedDaysAgo: 4,
    lines: [
      { sku: 'P008', quantity: 6 },
      { sku: 'P009', quantity: 8 },
      { sku: 'P010', quantity: 10 },
    ],
  },
  {
    supplier: 'SUP04',
    orderedDaysAgo: 5,
    lines: [
      { sku: 'P012', quantity: 1 },
      { sku: 'P013', quantity: 2 },
      { sku: 'P014', quantity: 2 },
      { sku: 'P015', quantity: 3 },
    ],
  },
];

/** Category, priority and title of the ticket of an out-of-order room, by its reason. */
export const OUT_OF_ORDER_TICKETS: Record<
  string,
  { category: TicketCategory; priority: TicketPriority; title: string }
> = {
  'Fuite sous le lavabo, plombier attendu': {
    category: 'plumbing',
    priority: 'high',
    title: 'Fuite sous le lavabo',
  },
  'Climatisation en panne': { category: 'hvac', priority: 'high', title: 'Climatisation en panne' },
  'Moquette à remplacer après un dégât des eaux': {
    category: 'decoration',
    priority: 'medium',
    title: 'Moquette à remplacer',
  },
  'Serrure électronique défectueuse': {
    category: 'locksmith',
    priority: 'high',
    title: 'Serrure électronique défectueuse',
  },
  'Travaux de peinture': { category: 'decoration', priority: 'low', title: 'Peinture à refaire' },
  'Store électrique bloqué': {
    category: 'electrical',
    priority: 'medium',
    title: 'Store électrique bloqué',
  },
};

/** Everyday tickets. `place` is set for problems outside a room; `needs` an amenity. */
export const TICKET_TEMPLATES: readonly {
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  description: string;
  place?: string;
  needs?: 'parking' | 'restaurant';
}[] = [
  {
    category: 'plumbing',
    priority: 'medium',
    title: "Chasse d'eau qui fuit",
    description: "La chasse d'eau coule en continu.",
  },
  {
    category: 'plumbing',
    priority: 'medium',
    title: 'Douche bouchée',
    description: "L'eau s'évacue très lentement dans la douche.",
  },
  {
    category: 'plumbing',
    priority: 'low',
    title: 'Robinet qui goutte',
    description: 'Le robinet du lavabo goutte même fermé.',
  },
  {
    category: 'plumbing',
    priority: 'urgent',
    title: 'Fuite au plafond',
    description: "De l'eau coule du plafond près de l'entrée.",
    place: "Hall d'accueil",
  },
  {
    category: 'electrical',
    priority: 'low',
    title: 'Ampoule de chevet grillée',
    description: "L'ampoule de la lampe de chevet gauche est grillée.",
  },
  {
    category: 'electrical',
    priority: 'medium',
    title: 'Prise électrique hors service',
    description: 'La prise près du bureau ne fonctionne plus.',
  },
  {
    category: 'electrical',
    priority: 'urgent',
    title: 'Ascenseur de service bloqué',
    description: "L'ascenseur de service est bloqué entre deux étages, personne à l'intérieur.",
    place: 'Ascenseur de service',
  },
  {
    category: 'hvac',
    priority: 'medium',
    title: 'Chauffage bruyant',
    description: 'Le radiateur fait un bruit de claquement toute la nuit.',
  },
  {
    category: 'hvac',
    priority: 'high',
    title: 'Radiateur froid',
    description: 'Le radiateur reste froid malgré le thermostat au maximum.',
  },
  {
    category: 'locksmith',
    priority: 'medium',
    title: 'Porte qui ferme mal',
    description: 'La porte de la chambre doit être poussée fort pour se verrouiller.',
  },
  {
    category: 'locksmith',
    priority: 'urgent',
    title: 'Coffre-fort bloqué',
    description: 'Le coffre-fort ne s’ouvre plus, les affaires du client sont dedans.',
  },
  {
    category: 'locksmith',
    priority: 'high',
    title: 'Barrière du parking bloquée',
    description: "La barrière de sortie du parking ne s'ouvre plus avec le ticket.",
    place: 'Parking',
    needs: 'parking',
  },
  {
    category: 'furniture',
    priority: 'low',
    title: 'Pied de chaise cassé',
    description: 'Un pied de la chaise du bureau est fendu.',
  },
  {
    category: 'furniture',
    priority: 'low',
    title: 'Tiroir de commode décroché',
    description: 'Le tiroir du haut de la commode sort de son rail.',
  },
  {
    category: 'furniture',
    priority: 'low',
    title: 'Sommier qui grince',
    description: 'Le sommier grince à chaque mouvement, plainte du client.',
  },
  {
    category: 'decoration',
    priority: 'low',
    title: 'Papier peint décollé',
    description: 'Le papier peint se décolle derrière la tête de lit.',
  },
  {
    category: 'decoration',
    priority: 'low',
    title: 'Joint de baignoire noirci',
    description: 'Le joint autour de la baignoire est noirci et à refaire.',
  },
  {
    category: 'appliance',
    priority: 'medium',
    title: "Télévision qui ne s'allume plus",
    description: "La télévision ne s'allume plus, même après débranchement.",
  },
  {
    category: 'appliance',
    priority: 'medium',
    title: 'Minibar qui ne refroidit plus',
    description: 'Le minibar reste à température ambiante.',
  },
  {
    category: 'appliance',
    priority: 'low',
    title: 'Sèche-cheveux en panne',
    description: 'Le sèche-cheveux mural ne démarre plus.',
  },
  {
    category: 'appliance',
    priority: 'high',
    title: 'Lave-vaisselle en panne',
    description: 'Le lave-vaisselle de la cuisine affiche une erreur et ne chauffe plus.',
    place: 'Cuisine du restaurant',
    needs: 'restaurant',
  },
  {
    category: 'it',
    priority: 'high',
    title: 'Borne Wi-Fi hors service',
    description: 'La borne Wi-Fi du couloir du 1er étage ne répond plus.',
    place: 'Couloir du 1er étage',
  },
  {
    category: 'it',
    priority: 'medium',
    title: 'Imprimante de la réception en panne',
    description: "L'imprimante de la réception n'imprime plus les factures.",
    place: 'Réception',
  },
];
