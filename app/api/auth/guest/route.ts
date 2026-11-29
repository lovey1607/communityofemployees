// POST /api/auth/guest — start planning without signing up.
//
// Creates a lightweight organiser account behind the scenes (no email, no
// password the person knows) and signs it in, so the party planner works
// from the first tap. The plan lives on this browser's session cookie.
// Guests can run open-link / QR votes; company-email voting needs a real
// work email, so it stays off for them.

import { db } from '@/lib/db';
import { corporateProfiles, users } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { generateToken, hashPassword, newId } from '@/lib/server/crypto';
import { createSession, getSessionContext, setSessionCookie } from '@/lib/server/session';
import { recordAudit } from '@/lib/server/audit';
import { RATE_LIMITS, enforceRateLimit } from '@/lib/server/ratelimit';
import { assertSameOrigin, clientIp, jsonOk, route } from '@/lib/server/http';
import { serializeCorporateProfile, serializeUser } from '@/lib/server/serialize';
import { GUEST_DOMAIN } from '@/lib/guest';


export const POST = route(async (request) => {
  assertSameOrigin(request);
  const ip = clientIp(request);

  const existing = await getSessionContext();
  if (existing) {
    const [cp] = await db.select().from(corporateProfiles).where(eq(corporateProfiles.userId, existing.user.id)).limit(1);
    return jsonOk({ user: serializeUser(existing.user), corporateProfile: cp ? serializeCorporateProfile(cp, existing.user) : null, vendorProfile: null });
  }

  await enforceRateLimit(RATE_LIMITS.guest, ip);
  const userId = newId('user');
  const email = `${userId}@${GUEST_DOMAIN}`;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId, email, emailNormalized: email, emailDomain: GUEST_DOMAIN, role: 'corporate',
      passwordHash: await hashPassword(generateToken(24)),
      emailVerifiedAt: now, approvalStatus: 'approved', approvedAt: now, approvedBy: 'auto:guest',
    });
    await tx.insert(corporateProfiles).values({ id: newId('cp'), userId, email, name: 'Guest organiser', submittedAt: now });
  });
  await recordAudit(null, { action: 'auth.guest', entityType: 'user', entityId: userId, ip });

  const { token, expiresAt } = await createSession(userId, { userAgent: request.headers.get('user-agent'), ip });
  await setSessionCookie(token, expiresAt);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const [cp] = await db.select().from(corporateProfiles).where(eq(corporateProfiles.userId, userId)).limit(1);
  return jsonOk({ user: serializeUser(user), corporateProfile: cp ? serializeCorporateProfile(cp, user) : null, vendorProfile: null }, { status: 201 });
});
