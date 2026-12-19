// Types for the engine copy: it is plain JS from the backend, so only the parts the portal calls are described.
export type Entry = { pincode: number | string; zone: string; isOda?: boolean; odaTier?: number; opaTier?: number; noPickup?: boolean; noDelivery?: boolean };
export function computeCharges(pr: any, baseFreight: number, chargeableWeight: number, optKeys?: Set<string>, invoiceValue?: number, numBoxes?: number, distanceKm?: number): Record<string, number>;
export function computeSurchargeLines(surcharges: unknown, ctx: Record<string, unknown>): { total: number };
export function gstPercentOf(pr: any): number;
export function odaPlan(pr: any, origin: Entry | undefined, dest: Entry | undefined, reverse: boolean): { on: boolean; pr: any };
