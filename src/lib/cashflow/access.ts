import "server-only";

import { prisma } from "@/lib/prisma";

/** Thrown for both "missing" and "not yours", so a caller cannot probe which business ids exist. */
export class BusinessNotFoundError extends Error {
  constructor() {
    super("Business not found");
  }
}

/** Every server action that touches a business starts here. The owner id comes from the session, never the request. */
export async function requireOwnedBusiness(userId: string, businessId: string) {
  if (!userId || !businessId) throw new BusinessNotFoundError();
  const business = await prisma.business.findFirst({ where: { id: businessId, ownerId: userId } });
  if (!business) throw new BusinessNotFoundError();
  return business;
}

export interface ConsentQuery {
  businessId: string;
  recipient: string;
  scope: string;
  now?: Date;
}

/** True only for a grant that names this recipient and scope, has not expired and has not been revoked. */
export async function hasActiveConsent({ businessId, recipient, scope, now = new Date() }: ConsentQuery): Promise<boolean> {
  const grant = await prisma.consentGrant.findFirst({
    where: { businessId, recipient, scopes: { has: scope }, revokedAt: null, expiresAt: { gt: now } },
    select: { id: true },
  });
  return grant !== null;
}

/** The grant a file may be produced from: this business, not expired, not revoked. Null otherwise. */
export async function getActiveConsent(args: { businessId: string; consentId: string; now?: Date }) {
  const now = args.now ?? new Date();
  return prisma.consentGrant.findFirst({
    where: { id: args.consentId, businessId: args.businessId, revokedAt: null, expiresAt: { gt: now } },
    select: { id: true, recipient: true, scopes: true, expiresAt: true },
  });
}
