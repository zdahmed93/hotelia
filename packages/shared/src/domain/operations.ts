import { z } from 'zod';
import { hotelCodeSchema } from './hotel.js';
import { roomNumberSchema } from './stay.js';

export const ticketCategorySchema = z.enum([
  'plumbing',
  'electrical',
  'hvac',
  'locksmith',
  'furniture',
  'decoration',
  'appliance',
  'it',
]);
export type TicketCategory = z.infer<typeof ticketCategorySchema>;

export const ticketPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);
export type TicketPriority = z.infer<typeof ticketPrioritySchema>;

export const ticketStatusSchema = z.enum(['open', 'inProgress', 'resolved']);
export type TicketStatus = z.infer<typeof ticketStatusSchema>;

/** Who reported the problem. */
export const ticketSourceSchema = z.enum(['staff', 'guest', 'inspection']);
export type TicketSource = z.infer<typeof ticketSourceSchema>;

/** Maintenance ticket (3.1 photo, 3.4 voice report, MCP `tickets.*`). */
export const ticketSchema = z
  .object({
    /** `T<hotel without dashes><nnn>`. */
    id: z.string().regex(/^T[A-Z]{6}\d{2}\d{3}$/),
    hotel: hotelCodeSchema,
    roomNumber: roomNumberSchema.nullable(),
    /** Where the problem is when not in a room (French). */
    place: z.string().min(1).nullable(),
    category: ticketCategorySchema,
    priority: ticketPrioritySchema,
    /** Short French title, e.g. « Fuite sous le lavabo ». */
    title: z.string().min(1),
    description: z.string().min(1),
    source: ticketSourceSchema,
    status: ticketStatusSchema,
    createdOn: z.iso.date(),
    resolvedOn: z.iso.date().nullable(),
  })
  .refine((t) => (t.roomNumber === null) !== (t.place === null), {
    message: 'a ticket is either in a room or in a place',
    path: ['place'],
  })
  .refine((t) => (t.status === 'resolved') === (t.resolvedOn !== null), {
    message: 'resolvedOn must be set exactly when the ticket is resolved',
    path: ['resolvedOn'],
  })
  .refine((t) => t.resolvedOn === null || t.resolvedOn >= t.createdOn, {
    message: 'a ticket cannot be resolved before it is created',
    path: ['resolvedOn'],
  });
export type Ticket = z.infer<typeof ticketSchema>;

export const stockCategorySchema = z.enum([
  'dairy',
  'bakery',
  'beverages',
  'amenities',
  'linen',
  'cleaning',
]);
export type StockCategory = z.infer<typeof stockCategorySchema>;

/** `SUP01`. */
export const supplierIdSchema = z.string().regex(/^SUP\d{2}$/);

export const supplierSchema = z.object({
  id: supplierIdSchema,
  name: z.string().min(1),
  categories: z.array(stockCategorySchema).min(1),
  /** Always in the reserved `.example` domain. */
  email: z.email().endsWith('.example'),
  /** In the landline range reserved for fiction by the French regulator (+33 1 99 00 xx xx). */
  phone: z.string().regex(/^\+33 1 99 00 \d{2} \d{2}$/),
  /** Days between the order and the delivery. */
  leadTimeDays: z.number().int().min(1).max(14),
});
export type Supplier = z.infer<typeof supplierSchema>;

/** `P001`. */
export const skuSchema = z.string().regex(/^P\d{3}$/);

/** Unit in which a product is counted, ordered and invoiced. */
export const stockUnitSchema = z.enum(['carton', 'pack', 'bag', 'box', 'can', 'piece']);
export type StockUnit = z.infer<typeof stockUnitSchema>;

export const productSchema = z.object({
  sku: skuSchema,
  /** French name, as printed on the delivery notes (3.5). */
  name: z.string().min(1),
  category: stockCategorySchema,
  unit: stockUnitSchema,
  /** French description of one unit, e.g. « Carton de 6 × 1 L ». */
  packaging: z.string().min(1),
  supplier: supplierIdSchema,
  unitPriceEur: z.number().positive(),
});
export type Product = z.infer<typeof productSchema>;

/** Stock of one product in one hotel on the morning of day 0 (3.2). */
export const stockItemSchema = z
  .object({
    hotel: hotelCodeSchema,
    sku: skuSchema,
    onHand: z.number().int().nonnegative(),
    /** Below this level a restocking order is due. */
    reorderPoint: z.number().int().positive(),
    /** Level a restocking order brings the stock back to. */
    parLevel: z.number().int().positive(),
    lastCountedOn: z.iso.date(),
  })
  .refine((s) => s.reorderPoint < s.parLevel, {
    message: 'the reorder point must be below the par level',
    path: ['reorderPoint'],
  });
export type StockItem = z.infer<typeof stockItemSchema>;

export const purchaseOrderStatusSchema = z.enum(['validated', 'delivered']);
export type PurchaseOrderStatus = z.infer<typeof purchaseOrderStatusSchema>;

/** A restocking order validated by a manager (3.2), checked against its delivery note (3.5). */
export const purchaseOrderSchema = z
  .object({
    /** `PO<hotel without dashes><nnn>`. */
    id: z.string().regex(/^PO[A-Z]{6}\d{2}\d{3}$/),
    hotel: hotelCodeSchema,
    supplier: supplierIdSchema,
    status: purchaseOrderStatusSchema,
    orderedOn: z.iso.date(),
    /** E-mail of the manager who validated the order. */
    validatedBy: z.email().endsWith('.example'),
    expectedOn: z.iso.date(),
    deliveredOn: z.iso.date().nullable(),
    lines: z
      .array(
        z.object({
          sku: skuSchema,
          quantity: z.number().int().positive(),
          unitPriceEur: z.number().positive(),
        }),
      )
      .min(1),
    totalEur: z.number().positive(),
  })
  .refine((o) => (o.status === 'delivered') === (o.deliveredOn !== null), {
    message: 'deliveredOn must be set exactly when the order is delivered',
    path: ['deliveredOn'],
  })
  .refine((o) => o.expectedOn > o.orderedOn, {
    message: 'an order is delivered after it is placed',
    path: ['expectedOn'],
  })
  .refine(
    (o) =>
      Math.abs(o.totalEur - o.lines.reduce((sum, l) => sum + l.quantity * l.unitPriceEur, 0)) <
      0.005,
    { message: 'totalEur must be the sum of the lines', path: ['totalEur'] },
  );
export type PurchaseOrder = z.infer<typeof purchaseOrderSchema>;
