// Run from mobile-app with Node 24: node --test tests/offline-ledgers.test.mjs
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { registerHooks } from 'node:module';
import { CREATE_TABLES_SQL } from '../src/db/schema.js';

// Use the production DAO modules and SQL, with an in-memory SQLite connection
// in place of Expo's native binding and no network scheduler.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '../database') return { shortCircuit: true, url: 'data:text/javascript,export const getDatabase=()=>globalThis.ledgerTestDb' };
    if (specifier.endsWith('/syncEngine')) return { shortCircuit: true, url: 'data:text/javascript,export const syncEngine={scheduleSync(){}}' };
    if (context.parentURL?.includes('/src/db/') && specifier.startsWith('.') && !specifier.endsWith('.js')) return next(specifier + '.js', context);
    return next(specifier, context);
  },
});
const { FinanceDao } = await import('../src/db/dao/FinanceDao.js');
const { PortfolioDao } = await import('../src/db/dao/PortfolioDao.js');
const { InvestmentDao } = await import('../src/db/dao/InvestmentDao.js');
const { SyncOutboxDao } = await import('../src/db/dao/SyncOutboxDao.js');
let db;
beforeEach(() => {
  db?.close();
  db = new DatabaseSync(':memory:');
  for (const sql of CREATE_TABLES_SQL) db.exec(sql);
  globalThis.ledgerTestDb = {
    getFirstAsync: (sql, args = []) => db.prepare(sql).get(...args),
    getAllAsync: (sql, args = []) => db.prepare(sql).all(...args),
    runAsync: (sql, args = []) => db.prepare(sql).run(...args),
  };
});
after(() => { hooks.deregister(); db.close(); delete globalThis.ledgerTestDb; });

test('deleting the displayed month preserves other months, its budget, and pending deletes', async () => {
  const entry = { type: 'expense', amount: 80, category: 'Food', date: '2026-12-01', paymentMode: 'Cash',
    notes: 'Breakfast', subItems: [{ name: 'Tea', amount: 20 }] };
  await FinanceDao.insertTransaction({ ...entry, _id: 'dec' }, true);
  await FinanceDao.insertTransaction({ ...entry, date: '2026-11-01', _id: 'nov' }, true);
  await FinanceDao.saveBudget({ month: '2026-12', monthlyIncome: 900, spendingLimit: 500, investmentTarget: 40 });
  const december = await FinanceDao.getTransactions({ month: '2026-12' });
  assert.deepEqual(december[0].subItems, entry.subItems);
  assert.equal(december[0].paymentMode, 'Cash');
  for (const row of december) await FinanceDao.deleteTransaction(row._id);
  await FinanceDao.insertTransaction({ ...entry, _id: 'dec' }, true);
  assert.equal((await FinanceDao.getMonthlySummary('2026-12')).totalExpense, 0);
  assert.equal((await FinanceDao.getMonthlySummary('2026-11')).totalExpense, 80);
  const budget = await FinanceDao.getBudget('2026-12');
  assert.deepEqual([budget.monthlyIncome, budget.spendingLimit, budget.investmentTarget], [900,500,40]);
  const deletion = (await SyncOutboxDao.getPendingMutations()).find((m) => m.action === 'DELETE');
  assert.equal(deletion.serverId, 'dec');
  assert.deepEqual(deletion.payload, {});
});

test('a server trade can be replayed and tombstoned without changing the holding', async () => {
  await InvestmentDao.saveHolding({ _id: 'stock', symbolOrCode: 'ABC', quantity: 5, averageBuyPrice: 20, latestPrice: 25 }, true);
  const trade = { _id: 'buy', holdingId: 'stock', units: 5, pricePerUnit: 20, date: '2026-12-01', type: 'BUY' };
  await InvestmentDao.executeTransaction(trade, true);
  await InvestmentDao.executeTransaction(trade, true);
  assert.equal((await InvestmentDao.getTransactions()).length, 1);
  assert.equal((await FinanceDao.getMonthlySummary('2026-12')).monthlyInvested, 100);
  await InvestmentDao.executeTransaction({ ...trade, isDeleted: true }, true);
  assert.equal((await InvestmentDao.getTransactions()).length, 0);
  assert.equal((await InvestmentDao.getHoldings())[0].quantity, 5);
  assert.equal((await InvestmentDao.computeSummary()).totalGain, 25);
});

test('portfolio editors preserve all images, metadata and pending offline changes', async () => {
  const fields = { _id: 'remote-blog', title: 'Title', slug: 'title', description: 'Body',
    images: ['a.png', 'b.jpg'], tags: ['js'], blogcategory: ['Web'], status: 'publish' };
  const id = await PortfolioDao.saveBlog(fields, true);
  await PortfolioDao.saveBlog({ ...fields, client_id: id, title: 'Offline title' });
  await PortfolioDao.saveBlog(fields, true);
  const [blog] = await PortfolioDao.getBlogs();
  assert.equal(blog.title, 'Offline title');
  assert.equal(blog.description, 'Body');
  assert.deepEqual(blog.images, fields.images);
  assert.deepEqual(blog.blogcategory, ['Web']);
  const project = { ...fields, _id: 'remote-project', projectcategory: ['App'], client: 'Acme', livepreview: 'https://example.org' };
  await PortfolioDao.saveProject(project, true);
  const [row] = await PortfolioDao.getProjects();
  for (const key of ['images', 'tags', 'projectcategory', 'client', 'livepreview', 'slug']) assert.deepEqual(row[key], project[key]);
  await PortfolioDao.deleteProject(row._id);
  await PortfolioDao.saveProject(project, true);
  assert.deepEqual(await PortfolioDao.getProjects(), []);
});

test('a valid market price of 500 is retained when live quotes are unavailable', async () => {
  const { createRequire } = await import('node:module');
  const market = createRequire(import.meta.url)('../server/services/marketDataService.js');
  const original = market.getLiveQuote;
  market.getLiveQuote = async () => ({ price: 0, isMarketOpen: false });
  try {
    const [holding] = await market.enrichHoldingsWithLiveData([
      { symbolOrCode: 'TEST', quantity: 2, averageBuyPrice: 300, latestPrice: 500 },
    ], true);
    assert.equal(holding.latestPrice, 500);
    assert.equal(holding.currentValue, 1000);
    assert.equal(holding.pnl, 400);
  } finally {
    market.getLiveQuote = original;
  }
});

test('a failed create prevents a later delete for the same record in a sync batch', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const Model = require('../server/models/FinanceTransaction');
  const originalFind = Model.findOne;
  const originalSave = Model.prototype.save;
  const originalUpdate = Model.findOneAndUpdate;
  let deletes = 0;
  Model.findOne = async () => null;
  Model.prototype.save = async () => { throw new Error('temporary failure'); };
  Model.findOneAndUpdate = async () => { deletes++; };
  try {
    const router = require('../server/routes/sync');
    const route = router.stack.find((entry) => entry.route?.path === '/push').route.stack[0].handle;
    let result;
    await route({ body: { mutations: [
      { mutationId: 'one', entity: 'finance_transaction', clientId: 'local-id', action: 'CREATE', payload: {} },
      { mutationId: 'two', entity: 'finance_transaction', clientId: 'local-id', action: 'DELETE', payload: {} },
    ] } }, { json: (value) => { result = value; } });
    assert.deepEqual(result.results.map((item) => item.status), ['error', 'error']);
    assert.equal(deletes, 0);
  } finally {
    Model.findOne = originalFind;
    Model.prototype.save = originalSave;
    Model.findOneAndUpdate = originalUpdate;
  }
});
