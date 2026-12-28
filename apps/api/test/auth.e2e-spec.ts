import { PRIVACY_POLICY_VERSION } from '@stockwise/shared';
import {
  PASSWORD,
  addMember,
  auth,
  createTestApp,
  registerOwner,
  resetDatabase,
  type TestApp,
} from './utils';

describe('Auth & sessions (UC-01, UC-02)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase(t.prisma);
  });
  afterAll(() => t.close());

  const refreshCookieOf = (res: { headers: Record<string, unknown> }) =>
    (res.headers['set-cookie'] as string[])[0].split(';')[0];

  /** Moves the user's revoked tokens 5 minutes into the past, beyond the reuse grace window. */
  const agePresentedTokens = (userId: string) =>
    t.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: { not: null } },
      data: { revokedAt: new Date(Date.now() - 5 * 60_000) },
    });

  it('registers a business with a default warehouse and an Owner membership in one go', async () => {
    const owner = await registerOwner(t, 'Alimentation Kira');
    const me = await t.http().get('/api/v1/me').set(auth(owner)).expect(200);
    expect(me.body.business.name).toBe('Alimentation Kira');
    expect(me.body.business.currency).toBe('BIF');
    expect(me.body.role.key).toBe('OWNER');
    expect(me.body.permissions).toHaveLength(29);

    const warehouses = await t.http().get('/api/v1/warehouses').set(auth(owner)).expect(200);
    expect(warehouses.body.data).toHaveLength(1);
    expect(warehouses.body.data[0].isDefault).toBe(true);
    expect(owner.cookie).toMatch(/^sw_refresh=/);
  });

  it('rejects a duplicate email, a common password and invalid input', async () => {
    const owner = await registerOwner(t);
    const base = {
      fullName: 'Someone',
      businessName: 'Shop',
      password: PASSWORD,
      acceptPrivacyPolicy: true,
    };
    const dup = await t
      .http()
      .post('/api/v1/auth/register')
      .send({ ...base, email: owner.email.toUpperCase() })
      .expect(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    const weak = await t
      .http()
      .post('/api/v1/auth/register')
      .send({ ...base, email: 'weak@example.test', password: 'password123' })
      .expect(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');

    const bad = await t.http().post('/api/v1/auth/register').send({ email: 'nope' }).expect(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining([
        'email',
        'password',
        'fullName',
        'businessName',
        'acceptPrivacyPolicy',
      ]),
    );
  });

  it('requires consent to the privacy policy and records which version was accepted', async () => {
    const input = {
      fullName: 'Someone',
      businessName: 'Shop',
      password: PASSWORD,
      email: `consent-${Date.now()}@example.test`,
    };
    const refused = await t.http().post('/api/v1/auth/register').send(input).expect(400);
    expect(refused.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'acceptPrivacyPolicy' })]),
    );
    await t
      .http()
      .post('/api/v1/auth/register')
      .send({ ...input, acceptPrivacyPolicy: false })
      .expect(400);

    const ok = await t
      .http()
      .post('/api/v1/auth/register')
      .send({ ...input, acceptPrivacyPolicy: true })
      .expect(201);
    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: ok.body.user.id } });
    expect(user.privacyPolicyVersion).toBe(PRIVACY_POLICY_VERSION);
    expect(user.privacyPolicyAcceptedAt).toBeInstanceOf(Date);
  });

  it('rejects wrong credentials with the same error whether or not the email exists, and audits it', async () => {
    const owner = await registerOwner(t);
    const wrong = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: owner.email, password: 'not-the-password' })
      .expect(401);
    const unknown = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.test', password: 'whatever-123' })
      .expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');

    const failures = await t.prisma.auditLog.count({
      where: { action: 'auth.login_failed', userId: owner.userId },
    });
    expect(failures).toBe(1);
  });

  it('rotates refresh tokens and revokes the whole family when an old one is replayed', async () => {
    const owner = await registerOwner(t);
    const first = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(first.body.accessToken).toBeDefined();
    const rotated = (first.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    expect(rotated).not.toBe(owner.cookie);

    // Replayed after the grace window: an attacker, not a lost response.
    await agePresentedTokens(owner.userId);
    const replay = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('Cookie', owner.cookie)
      .expect(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // The legitimate successor is now revoked too.
    await t.http().post('/api/v1/auth/refresh').set('Cookie', rotated).expect(401);
  });

  it('accepts a just-rotated token again when the refresh response was lost', async () => {
    const owner = await registerOwner(t);
    // The server rotates, but the browser never receives the new cookie (flaky network)…
    await t.http().post('/api/v1/auth/refresh').set('Cookie', owner.cookie).expect(200);
    // …so it retries with the old one: that must not log the user out.
    const retry = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('Cookie', owner.cookie)
      .expect(200);
    const next = refreshCookieOf(retry);
    await t.http().post('/api/v1/auth/refresh').set('Cookie', next).expect(200);
  });

  it('keeps both tabs signed in when they refresh with the same cookie at the same time', async () => {
    const owner = await registerOwner(t);
    const results = await Promise.all(
      [1, 2, 3].map(() => t.http().post('/api/v1/auth/refresh').set('Cookie', owner.cookie)),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    for (const r of results) {
      await t.http().post('/api/v1/auth/refresh').set('Cookie', refreshCookieOf(r)).expect(200);
    }
  });

  it('gives no grace window to a token revoked by logout', async () => {
    const owner = await registerOwner(t);
    await t.http().post('/api/v1/auth/logout').set('Cookie', owner.cookie).expect(204);
    await t.http().post('/api/v1/auth/refresh').set('Cookie', owner.cookie).expect(401);
  });

  it('logs out by revoking the refresh token', async () => {
    const owner = await registerOwner(t);
    await t.http().post('/api/v1/auth/logout').set('Cookie', owner.cookie).expect(204);
    const after = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('Cookie', owner.cookie)
      .expect(401);
    expect(after.body.error.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('refuses cookie routes from a foreign Origin (CSRF)', async () => {
    const owner = await registerOwner(t);
    const res = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('Cookie', owner.cookie)
      .set('Origin', 'https://evil.example')
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('switches business only to one the user belongs to, with the role of that business', async () => {
    const a = await registerOwner(t, 'Shop A');
    const b = await registerOwner(t, 'Shop B');
    const employeeRole = await t.prisma.role.findFirstOrThrow({
      where: { businessId: null, key: 'EMPLOYEE' },
    });
    await t.prisma.businessMembership.create({
      data: { businessId: b.businessId, userId: a.userId, roleId: employeeRole.id },
    });

    const switched = await t
      .http()
      .post('/api/v1/auth/switch-business')
      .set(auth(a))
      .set('Cookie', a.cookie)
      .send({ businessId: b.businessId })
      .expect(200);
    expect(switched.body.activeBusinessId).toBe(b.businessId);
    const me = await t
      .http()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${switched.body.accessToken}`)
      .expect(200);
    expect(me.body.business.name).toBe('Shop B');
    expect(me.body.role.key).toBe('EMPLOYEE');
    expect(me.body.memberships).toHaveLength(2);

    const c = await registerOwner(t, 'Shop C');
    const denied = await t
      .http()
      .post('/api/v1/auth/switch-business')
      .set(auth(a))
      .send({ businessId: c.businessId })
      .expect(404);
    expect(denied.body.error.code).toBe('NOT_FOUND');
  });

  it('applies a suspension on the very next request, without waiting for the token to expire', async () => {
    const owner = await registerOwner(t);
    const employee = await addMember(t, owner.businessId, 'EMPLOYEE');
    await t.http().get('/api/v1/products').set(auth(employee)).expect(200);
    await t.prisma.businessMembership.update({
      where: { businessId_userId: { businessId: owner.businessId, userId: employee.userId } },
      data: { status: 'SUSPENDED' },
    });
    await t.http().get('/api/v1/products').set(auth(employee)).expect(403);
  });

  it('rejects missing, malformed and tampered access tokens', async () => {
    const owner = await registerOwner(t);
    expect((await t.http().get('/api/v1/products').expect(401)).body.error.code).toBe(
      'UNAUTHENTICATED',
    );
    await t.http().get('/api/v1/products').set('Authorization', 'Bearer nonsense').expect(401);
    const [h, p, s] = owner.token.split('.');
    const forged = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(p, 'base64url').toString()),
        bid: '00000000-0000-4000-8000-000000000000',
      }),
    ).toString('base64url');
    await t
      .http()
      .get('/api/v1/products')
      .set('Authorization', `Bearer ${h}.${forged}.${s}`)
      .expect(401);
  });

  it('changes the password and revokes other sessions', async () => {
    const owner = await registerOwner(t);
    const other = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: owner.email, password: PASSWORD })
      .expect(200);
    const otherCookie = (other.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    await t
      .http()
      .post('/api/v1/me/change-password')
      .set(auth(owner))
      .set('Cookie', owner.cookie)
      .send({ currentPassword: PASSWORD, newPassword: 'An0ther-Secret!' })
      .expect(204);

    await t.http().post('/api/v1/auth/refresh').set('Cookie', otherCookie).expect(401);
    await t.http().post('/api/v1/auth/refresh').set('Cookie', owner.cookie).expect(200);
    await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: owner.email, password: 'An0ther-Secret!' })
      .expect(200);
  });

  /** Access tokens carry iat in whole seconds: wait so "before the revocation" is unambiguous. */
  const nextSecond = () => new Promise((r) => setTimeout(r, 1100));

  it('ends every device at once on "log out everywhere", access tokens included', async () => {
    const owner = await registerOwner(t);
    const other = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: owner.email, password: PASSWORD })
      .expect(200);
    const otherToken = { Authorization: `Bearer ${other.body.accessToken}` };
    const otherCookie = refreshCookieOf(other);
    await t.http().get('/api/v1/me').set(otherToken).expect(200);
    await nextSecond();

    await t.http().post('/api/v1/auth/logout-all').set(auth(owner)).expect(204);

    // The stolen phone's access token stops working now, not in 15 minutes.
    const me = await t.http().get('/api/v1/me').set(otherToken).expect(401);
    expect(me.body.error.code).toBe('TOKEN_EXPIRED');
    await t.http().get('/api/v1/products').set(otherToken).expect(401);
    await t.http().post('/api/v1/auth/refresh').set('Cookie', otherCookie).expect(401);
    await t.http().get('/api/v1/me').set(auth(owner)).expect(401);
    expect(
      await t.prisma.auditLog.count({ where: { action: 'auth.logout_all', userId: owner.userId } }),
    ).toBe(1);

    // Signing in again works normally.
    const fresh = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: owner.email, password: PASSWORD })
      .expect(200);
    await t
      .http()
      .get('/api/v1/me')
      .set({ Authorization: `Bearer ${fresh.body.accessToken}` })
      .expect(200);
  });

  it('on a password change, cuts other devices at once and lets this one refresh', async () => {
    const owner = await registerOwner(t);
    const other = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: owner.email, password: PASSWORD })
      .expect(200);
    const otherToken = { Authorization: `Bearer ${other.body.accessToken}` };
    await nextSecond();

    await t
      .http()
      .post('/api/v1/me/change-password')
      .set(auth(owner))
      .set('Cookie', owner.cookie)
      .send({ currentPassword: PASSWORD, newPassword: 'An0ther-Secret!' })
      .expect(204);

    await t.http().get('/api/v1/me').set(otherToken).expect(401);
    // This device's old access token is refused too, but its refresh cookie still works,
    // and the new access token is accepted.
    const mine = await t.http().get('/api/v1/me').set(auth(owner)).expect(401);
    expect(mine.body.error.code).toBe('TOKEN_EXPIRED');
    const refreshed = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('Cookie', owner.cookie)
      .expect(200);
    await t
      .http()
      .get('/api/v1/me')
      .set({ Authorization: `Bearer ${refreshed.body.accessToken}` })
      .expect(200);
  });

  describe('account lockout (docs/01 §8)', () => {
    const login = (email: string, password: string) =>
      t.http().post('/api/v1/auth/login').send({ email, password });
    const failTimes = async (email: string, n: number) => {
      for (let k = 0; k < n; k++) await login(email, 'Wrong-password-1').expect(401);
    };
    afterEach(() => jest.restoreAllMocks());

    it('locks an account after 10 failed logins, even with the right password, then lifts', async () => {
      const owner = await registerOwner(t);
      await failTimes(owner.email, 10);

      const locked = await login(owner.email, PASSWORD).expect(429);
      expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
      expect(locked.body.error.details.retryAfterMinutes).toBeGreaterThanOrEqual(1);
      expect(locked.body.error.details.retryAfterMinutes).toBeLessThanOrEqual(15);
      // Refused attempts are not recorded, so the lock can't be extended forever.
      expect(
        await t.prisma.auditLog.count({
          where: { action: 'auth.login_failed', after: { path: ['email'], equals: owner.email } },
        }),
      ).toBe(10);

      // 16 minutes later the failures have left the window.
      const later = Date.now() + 16 * 60_000;
      jest.spyOn(Date, 'now').mockReturnValue(later);
      await login(owner.email, PASSWORD).expect(200);
    });

    it('locks unknown emails the same way, so the lock reveals nothing', async () => {
      const ghost = `ghost-${Date.now()}@example.test`;
      await failTimes(ghost, 10);
      const res = await login(ghost, 'Wrong-password-1').expect(429);
      expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    });

    it('starts counting again after a successful login', async () => {
      const owner = await registerOwner(t);
      await failTimes(owner.email, 9);
      await login(owner.email, PASSWORD).expect(200);
      await failTimes(owner.email, 9);
      await login(owner.email, PASSWORD).expect(200);
    });
  });
});
