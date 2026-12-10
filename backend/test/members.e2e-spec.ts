import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { money, toMoneyString } from '../src/common/money/money.js';
import { MembersService } from './../src/modules/members/members.service.js';
import { readMemberTiers } from './member-tiers.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

interface MemberBody {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  levelId: string | null;
  level: { id: string; name: string; minTotalSpend: string } | null;
  visitCount: number;
  totalSpend: string;
  debtBalance: string;
  createdBy: string | null;
}

interface MemberDetailBody extends MemberBody {
  sales: unknown[];
  debtPayments: unknown[];
}

interface ListBody {
  items: MemberBody[];
  meta: { total: number };
}

// Requires the migrated + seeded database (npm run db:up, migration:run, seed).
describe('Members (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let membersService: MembersService;
  let adminCookie: string;
  let cashierCookie: string;
  const run = Date.now();
  const suffix = String(run).slice(-6);

  const http = () => request(app.getHttpServer());
  const create = (body: Record<string, unknown>, cookie = cashierCookie) =>
    http().post('/api/members').set('Cookie', cookie).send(body);
  const audits = (id: string) =>
    db.query(
      `SELECT action, before, after FROM audit_log
       WHERE entity = 'member' AND entity_id = $1 ORDER BY id`,
      [id],
    ) as Promise<
      Array<{
        action: string;
        before: Record<string, unknown> | null;
        after: Record<string, unknown> | null;
      }>
    >;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
    db = app.get(DataSource);
    membersService = app.get(MembersService);

    const login = await http()
      .post('/api/auth/login')
      .send({
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD,
      })
      .expect(200);
    adminCookie = cookieHeader(login.headers['set-cookie']);

    const username = `e2e_members_cashier_${run}`;
    await http()
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({
        username,
        fullName: 'Members Cashier',
        password: 'Cashier123!',
        role: 'CASHIER',
      })
      .expect(201);
    const cashierLogin = await http()
      .post('/api/auth/login')
      .send({ username, password: 'Cashier123!' })
      .expect(200);
    cashierCookie = cookieHeader(cashierLogin.headers['set-cookie']);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('rejects unauthenticated requests', async () => {
    await http().get('/api/members').expect(401);
    await http().post('/api/members').send({ name: 'Walkin' }).expect(401);
  });

  it('lets a cashier register a member with an auto-generated sequence code and audit row', async () => {
    const phone = `010${suffix}01`;
    const first = (
      await create({ name: `  សុខ វិបុល ${run}  `, phone }).expect(201)
    ).body as MemberBody;

    expect(first.code).toMatch(/^MBR-\d{5,}$/);
    expect(first.name).toBe(`សុខ វិបុល ${run}`);
    expect(first.phone).toBe(phone);
    expect(first.visitCount).toBe(0);
    expect(first.totalSpend).toBe('0.00');
    expect(first.debtBalance).toBe('0.00');
    expect(first.level).toBeNull();

    const second = (
      await create({ name: `Sokha ${run}` }, adminCookie).expect(201)
    ).body as MemberBody;
    expect(second.phone).toBeNull();
    expect(second.code).not.toBe(first.code);

    const third = (
      await create({ name: `Narith ${run}` }).expect(201)
    ).body as MemberBody;
    expect(third.phone).toBeNull();

    const rows = await audits(first.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe('CREATE');
    expect(rows[0]!.after).toMatchObject({
      code: first.code,
      name: first.name,
      phone,
    });
  });

  it('rejects duplicate phone numbers (409) and invalid bodies (400)', async () => {
    const phone = `011${suffix}02`;
    await create({ name: `Member One ${run}`, phone }).expect(201);

    await create({ name: `Member Two ${run}`, phone }).expect(409);
    await create({ name: '   ' }).expect(400);
    await create({ name: `Null Phone ${run}`, phone: null }).expect(400);
    await create({ name: `Empty Phone ${run}`, phone: '   ' }).expect(400);
  });

  it('searches by Khmer name, English name, phone, and code', async () => {
    const phone = `012${suffix}03`;
    const khmer = (
      await create({ name: `ចន្ទ្រា ${run}`, phone }).expect(201)
    ).body as MemberBody;
    const english = (
      await create({
        name: `Dara ${run}`,
        phone: `012${suffix}04`,
      }).expect(201)
    ).body as MemberBody;

    const byKhmer = (
      await http()
        .get('/api/members')
        .query({ search: `ចន្ទ្រា ${run}` })
        .set('Cookie', cashierCookie)
        .expect(200)
    ).body as ListBody;
    expect(byKhmer.items.map((m) => m.id)).toEqual([khmer.id]);

    const byPhone = (
      await http()
        .get('/api/members')
        .query({ search: phone })
        .set('Cookie', cashierCookie)
        .expect(200)
    ).body as ListBody;
    expect(byPhone.items.map((m) => m.id)).toEqual([khmer.id]);

    const byCode = (
      await http()
        .get('/api/members')
        .query({ search: khmer.code })
        .set('Cookie', cashierCookie)
        .expect(200)
    ).body as ListBody;
    expect(byCode.items.map((m) => m.id)).toEqual([khmer.id]);

    const both = (
      await http()
        .get('/api/members')
        .query({ search: String(run) })
        .set('Cookie', cashierCookie)
        .expect(200)
    ).body as ListBody;
    expect(both.items.some((m) => m.id === khmer.id)).toBe(true);
    expect(both.items.some((m) => m.id === english.id)).toBe(true);
  });

  it('restricts PATCH to ADMIN and audits updates', async () => {
    const member = (
      await create({
        name: `Edit Target ${run}`,
        phone: `016${suffix}05`,
      }).expect(201)
    ).body as MemberBody;

    await http()
      .patch(`/api/members/${member.id}`)
      .set('Cookie', cashierCookie)
      .send({ name: 'Cashier Edit' })
      .expect(403);

    const updated = (
      await http()
        .patch(`/api/members/${member.id}`)
        .set('Cookie', adminCookie)
        .send({ name: `Edited ${run}`, phone: `016${suffix}06` })
        .expect(200)
    ).body as MemberBody;
    expect(updated.name).toBe(`Edited ${run}`);
    expect(updated.phone).toBe(`016${suffix}06`);

    const detail = (
      await http()
        .get(`/api/members/${member.id}`)
        .set('Cookie', cashierCookie)
        .expect(200)
    ).body as MemberDetailBody;
    expect(detail.sales).toEqual([]);
    expect(detail.debtPayments).toEqual([]);

    await http()
      .get('/api/members/999999999')
      .set('Cookie', cashierCookie)
      .expect(404);

    const rows = await audits(member.id);
    expect(rows.map((r) => r.action)).toEqual(['CREATE', 'UPDATE']);
  });

  it('updates visitCount, totalSpend, and levelId via recordSale inside a transaction', async () => {
    const member = (
      await create({ name: `VIP ${run}`, phone: `017${suffix}07` }).expect(201)
    ).body as MemberBody;

    const { silver, gold, diamond } = await readMemberTiers(db);
    const afterFirst = await db.transaction((manager) =>
      membersService.recordSale(manager, member.id, silver.minTotalSpend),
    );
    expect(afterFirst.visitCount).toBe(1);
    expect(afterFirst.totalSpend).toBe(silver.minTotalSpend);
    expect(afterFirst.level?.name).toBe('Silver');

    const afterSecond = await db.transaction((manager) =>
      membersService.recordSale(
        manager,
        member.id,
        toMoneyString(money(gold.minTotalSpend).minus(silver.minTotalSpend)),
      ),
    );
    expect(afterSecond.visitCount).toBe(2);
    expect(afterSecond.totalSpend).toBe(gold.minTotalSpend);
    expect(afterSecond.level?.name).toBe('Gold');

    const afterThird = await db.transaction((manager) =>
      membersService.recordSale(
        manager,
        member.id,
        toMoneyString(money(diamond.minTotalSpend).minus(gold.minTotalSpend)),
      ),
    );
    expect(afterThird.visitCount).toBe(3);
    expect(afterThird.totalSpend).toBe(diamond.minTotalSpend);
    expect(afterThird.level?.name).toBe('Diamond');
  });

  it('allows ADMIN to delete a member only when debtBalance is 0', async () => {
    const member = (
      await create({
        name: `Delete Target ${run}`,
        phone: `018${suffix}08`,
      }).expect(201)
    ).body as MemberBody;

    await http()
      .delete(`/api/members/${member.id}`)
      .set('Cookie', cashierCookie)
      .expect(403);

    // Give the member unpaid debt -> deletion is refused with 409.
    await db.query(`UPDATE members SET debt_balance = 25.50 WHERE id = $1`, [
      member.id,
    ]);

    await http()
      .delete(`/api/members/${member.id}`)
      .set('Cookie', adminCookie)
      .expect(409);

    // Clear debt -> deletion succeeds and hides the member.
    await db.query(`UPDATE members SET debt_balance = 0.00 WHERE id = $1`, [
      member.id,
    ]);

    await http()
      .delete(`/api/members/${member.id}`)
      .set('Cookie', adminCookie)
      .expect(204);

    await http()
      .get(`/api/members/${member.id}`)
      .set('Cookie', adminCookie)
      .expect(404);

    const rows = await audits(member.id);
    expect(rows.map((r) => r.action)).toEqual(['CREATE', 'DELETE']);
  });

  it('lists member levels, validates tier order, audits updates, and recomputes member levels', async () => {
    await http().get('/api/member-levels').expect(401);

    const levelsRes = await http()
      .get('/api/member-levels')
      .set('Cookie', cashierCookie)
      .expect(200);
    const levels = levelsRes.body as Array<{
      id: string;
      name: string;
      minTotalSpend: string;
      sortOrder: number;
    }>;
    expect(levels.map((l) => l.name)).toEqual(['Silver', 'Gold', 'Diamond']);
    const [silver, gold, diamond] = levels as [
      (typeof levels)[number],
      (typeof levels)[number],
      (typeof levels)[number],
    ];

    await http()
      .patch(`/api/member-levels/${silver.id}`)
      .set('Cookie', cashierCookie)
      .send({ minTotalSpend: '5000.00' })
      .expect(403);

    await http()
      .patch(`/api/member-levels/${silver.id}`)
      .set('Cookie', adminCookie)
      .send({ minTotalSpend: 5000 })
      .expect(400);

    await http()
      .patch('/api/member-levels/999999999')
      .set('Cookie', adminCookie)
      .send({ minTotalSpend: '5000.00' })
      .expect(404);

    await http()
      .patch(`/api/member-levels/${silver.id}`)
      .set('Cookie', adminCookie)
      .send({ minTotalSpend: gold.minTotalSpend })
      .expect(400);

    await http()
      .patch(`/api/member-levels/${gold.id}`)
      .set('Cookie', adminCookie)
      .send({ minTotalSpend: diamond.minTotalSpend })
      .expect(400);

    const member = (
      await create({
        name: `Threshold Member ${run}`,
        phone: `019${suffix}09`,
      }).expect(201)
    ).body as MemberBody;

    const initialSpend = toMoneyString(
      money(silver.minTotalSpend).plus('5000.00'),
    );
    const afterSale = await db.transaction((manager) =>
      membersService.recordSale(manager, member.id, initialSpend),
    );
    expect(afterSale.level?.name).toBe('Silver');

    const loweredGold = toMoneyString(
      money(silver.minTotalSpend).plus('1000.00'),
    );
    const raisedGold = toMoneyString(money(initialSpend).plus('5000.00'));
    const raisedSilver = toMoneyString(money(initialSpend).plus('1000.00'));

    try {
      const goldRes = await http()
        .patch(`/api/member-levels/${gold.id}`)
        .set('Cookie', adminCookie)
        .send({ minTotalSpend: loweredGold })
        .expect(200);
      expect((goldRes.body as { minTotalSpend: string }).minTotalSpend).toBe(
        loweredGold,
      );

      const promoted = (
        await http()
          .get(`/api/members/${member.id}`)
          .set('Cookie', adminCookie)
          .expect(200)
      ).body as MemberBody;
      expect(promoted.level?.name).toBe('Gold');

      await http()
        .patch(`/api/member-levels/${gold.id}`)
        .set('Cookie', adminCookie)
        .send({ minTotalSpend: raisedGold })
        .expect(200);

      await http()
        .patch(`/api/member-levels/${silver.id}`)
        .set('Cookie', adminCookie)
        .send({ minTotalSpend: raisedSilver })
        .expect(200);

      const demoted = (
        await http()
          .get(`/api/members/${member.id}`)
          .set('Cookie', adminCookie)
          .expect(200)
      ).body as MemberBody;
      expect(demoted.levelId).toBeNull();
      expect(demoted.level).toBeNull();

      const levelAudits = (await db.query(
        `SELECT action, before, after FROM audit_log
         WHERE entity = 'member_level' AND entity_id = $1 ORDER BY id`,
        [silver.id],
      )) as Array<{
        action: string;
        before: { minTotalSpend: string };
        after: { minTotalSpend: string };
      }>;
      expect(levelAudits.length).toBeGreaterThanOrEqual(1);
      expect(levelAudits.at(-1)?.after.minTotalSpend).toBe(raisedSilver);
    } finally {
      await http()
        .patch(`/api/member-levels/${silver.id}`)
        .set('Cookie', adminCookie)
        .send({ minTotalSpend: silver.minTotalSpend });
      await http()
        .patch(`/api/member-levels/${gold.id}`)
        .set('Cookie', adminCookie)
        .send({ minTotalSpend: gold.minTotalSpend });
    }
  });
});
