import { getDatabase } from '../database';
import { generateUUID } from '../../utils/uuid';
import { SyncOutboxDao } from './SyncOutboxDao';

export const FinanceDao = {
  // ================= Transactions =================

  async getTransactions(filters = {}) {
    const db = await getDatabase();
    let sql = `SELECT * FROM finance_transactions WHERE is_deleted = 0`;
    const params = [];

    if (filters.month) {
      sql += ` AND month = ?`;
      params.push(filters.month);
    }
    if (filters.category && filters.category !== 'All') {
      sql += ` AND category = ?`;
      params.push(filters.category);
    }
    if (filters.type && filters.type !== 'all') {
      sql += ` AND type = ?`;
      params.push(filters.type);
    }
    if (filters.search && filters.search.trim()) {
      sql += ` AND (description LIKE ? OR category LIKE ?)`;
      params.push(`%${filters.search.trim()}%`, `%${filters.search.trim()}%`);
    }

    sql += ` ORDER BY date DESC, created_at DESC`;
    const rows = await db.getAllAsync(sql, params);
    return rows.map((r) => ({
      _id: r.server_id || r.client_id,
      client_id: r.client_id,
      server_id: r.server_id,
      type: r.type,
      amount: r.amount,
      category: r.category,
      notes: r.description,
      subItems: JSON.parse(r.sub_items || '[]'),
      paymentMode: r.payment_method,
      description: r.description,
      date: r.date,
      month: r.month,
      paymentMethod: r.payment_method,
      syncStatus: r.sync_status,
      createdAt: r.created_at,
    }));
  },

  async insertTransaction(txData, isSyncPull = false) {
    const db = await getDatabase();
    const clientId = txData.client_id || txData.clientId || generateUUID();
    const serverId = txData.server_id || txData.serverId || txData._id || null;
    const now = new Date().toISOString();
    const dateStr = txData.date ? new Date(txData.date).toISOString() : now;
    const month = txData.month || dateStr.substring(0, 7);

    const existing = await db.getFirstAsync(
      `SELECT client_id FROM finance_transactions
       WHERE client_id = ? OR (server_id IS NOT NULL AND server_id = ?)`,
      [clientId, serverId]
    );
    if (isSyncPull && existing && await SyncOutboxDao.hasPending('finance_transaction', existing.client_id)) return existing.client_id;
    const values = [
      serverId,
      txData.type || 'expense',
      Number(txData.amount || 0),
      txData.category || 'General',
      txData.notes ?? txData.description ?? '',
      dateStr,
      month,
      txData.paymentMode || txData.paymentMethod || txData.payment_method || 'UPI',
      JSON.stringify(txData.subItems || []),
      isSyncPull ? 'SYNCED' : 'PENDING_CREATE',
      txData.isDeleted ? 1 : 0,
    ];

    if (existing) {
      await db.runAsync(
        `UPDATE finance_transactions SET
          server_id = COALESCE(?, server_id), type = ?, amount = ?, category = ?,
          description = ?, date = ?, month = ?, payment_method = ?,
          sub_items = ?, sync_status = ?, is_deleted = ?, updated_at = ?
         WHERE client_id = ?`,
        [...values, now, existing.client_id]
      );
    } else {
      await db.runAsync(
        `INSERT INTO finance_transactions (
          client_id, server_id, type, amount, category, description,
          date, month, payment_method, sub_items, sync_status, is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [clientId, ...values, now, now]
      );
    }

    if (!isSyncPull && !existing) {
      await SyncOutboxDao.enqueueMutation('finance_transaction', 'CREATE', clientId, txData);
    }

    return existing?.client_id || clientId;
  },

  async updateTransaction(clientId, txData, isSyncPull = false) {
    const db = await getDatabase();
    const now = new Date().toISOString();
    const existing = await db.getFirstAsync(
      `SELECT client_id, server_id FROM finance_transactions WHERE client_id = ? OR server_id = ?`,
      [clientId, clientId]
    );
    if (!existing) return null;

    const dateStr = txData.date ? new Date(txData.date).toISOString() : undefined;
    const month = txData.month || (dateStr ? dateStr.substring(0, 7) : undefined);

    await db.runAsync(
      `UPDATE finance_transactions SET
        type = COALESCE(?, type),
        amount = COALESCE(?, amount),
        category = COALESCE(?, category),
        description = COALESCE(?, description),
        date = COALESCE(?, date),
        month = COALESCE(?, month),
        payment_method = COALESCE(?, payment_method),
        sub_items = COALESCE(?, sub_items),
        sync_status = ?,
        updated_at = ?
       WHERE client_id = ?`,
      [
        txData.type ?? null,
        txData.amount !== undefined ? Number(txData.amount) : null,
        txData.category ?? null,
        txData.notes ?? txData.description ?? null,
        dateStr ?? null,
        month ?? null,
        txData.paymentMode ?? txData.paymentMethod ?? null,
        txData.subItems ? JSON.stringify(txData.subItems) : null,
        isSyncPull ? 'SYNCED' : 'PENDING_UPDATE',
        now,
        existing.client_id,
      ]
    );

    if (!isSyncPull) {
      await SyncOutboxDao.enqueueMutation('finance_transaction', 'UPDATE', existing.client_id, {
        ...txData,
        _id: existing.server_id,
      });
    }

    return existing.client_id;
  },

  async deleteTransaction(clientId, isSyncPull = false) {
    const db = await getDatabase();
    const existing = await db.getFirstAsync(
      `SELECT client_id, server_id FROM finance_transactions WHERE client_id = ? OR server_id = ?`,
      [clientId, clientId]
    );
    if (!existing) return;

    await db.runAsync(
      `UPDATE finance_transactions SET is_deleted = 1, sync_status = ? WHERE client_id = ?`,
      [isSyncPull ? 'SYNCED' : 'PENDING_DELETE', existing.client_id]
    );

    if (!isSyncPull) {
      await SyncOutboxDao.enqueueMutation('finance_transaction', 'DELETE', existing.client_id, {
        _id: existing.server_id,
      });
    }
  },

  // ================= Local Monthly Financial Summary =================

  async getMonthlySummary(monthStr) {
    const db = await getDatabase();
    const currentMonth = monthStr || new Date().toISOString().substring(0, 7);

    const totalsRow = await db.getFirstAsync(
      `SELECT 
        SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as total_income,
        SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as total_expense
       FROM finance_transactions 
       WHERE month = ? AND is_deleted = 0`,
      [currentMonth]
    );

    const categoryRows = await db.getAllAsync(
      `SELECT category, COUNT(*) as count, SUM(amount) as total_amount
       FROM finance_transactions 
       WHERE month = ? AND type = 'expense' AND is_deleted = 0
       GROUP BY category ORDER BY total_amount DESC`,
      [currentMonth]
    );

    const totalIncome = totalsRow?.total_income || 0;
    const totalExpense = totalsRow?.total_expense || 0;

    const invested = await db.getFirstAsync(
      `SELECT SUM(quantity * price) AS total FROM investment_transactions
       WHERE type = 'BUY' AND is_deleted = 0 AND substr(date, 1, 7) = ?`, [currentMonth]
    );
    const daily = await db.getAllAsync(
      `SELECT substr(date, 9, 2) AS day, SUM(amount) AS total FROM finance_transactions
       WHERE month = ? AND type = 'expense' AND is_deleted = 0 GROUP BY day`, [currentMonth]
    );
    const days = new Map(daily.map((row) => [Number(row.day), row.total]));
    const [year, month] = currentMonth.split('-').map(Number);
    return {
      month: currentMonth,
      totalIncome,
      totalExpense,
      netBalance: totalIncome - totalExpense,
      monthlyInvested: invested?.total || 0,
      dailySpending: Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => ({ day: i + 1, amount: days.get(i + 1) || 0 })),
      categoryExpenses: categoryRows.map((c) => ({
        category: c.category,
        amount: c.total_amount, count: c.count,
        percent: totalExpense ? Math.round(1000 * c.total_amount / totalExpense) / 10 : 0,
      })),
    };
  },

  // ================= Budgets =================

  async getBudget(monthStr) {
    const db = await getDatabase();
    const currentMonth = monthStr || new Date().toISOString().substring(0, 7);
    const row = await db.getFirstAsync(
      `SELECT * FROM finance_budgets WHERE month = ? AND is_deleted = 0`,
      [currentMonth]
    );
    if (!row) return null;

    return {
      _id: row.server_id || row.client_id,
      client_id: row.client_id,
      server_id: row.server_id,
      month: row.month,
      totalBudget: row.total_budget,
      spendingLimit: row.total_budget, monthlyIncome: row.monthly_income, investmentTarget: row.investment_target,
      categoryBudgets: row.category_budgets ? JSON.parse(row.category_budgets) : {},
      syncStatus: row.sync_status,
    };
  },

  async saveBudget(budgetData, isSyncPull = false) {
    const db = await getDatabase();
    const clientId = budgetData.client_id || budgetData.clientId || generateUUID();
    const serverId = budgetData.server_id || budgetData.serverId || budgetData._id || null;
    const now = new Date().toISOString();
    const month = budgetData.month || now.substring(0, 7);

    const catJson = typeof budgetData.categoryBudgets === 'object'
      ? JSON.stringify(budgetData.categoryBudgets)
      : budgetData.category_budgets || '{}';

    const existing = await db.getFirstAsync(
      `SELECT client_id, server_id FROM finance_budgets WHERE month = ?`,
      [month]
    );

    if (isSyncPull && existing && await SyncOutboxDao.hasPending('finance_budget', existing.client_id)) return existing.client_id;
    if (existing) {
      await db.runAsync(
        `UPDATE finance_budgets SET 
          server_id = COALESCE(?, server_id), monthly_income = ?, investment_target = ?, total_budget = ?, category_budgets = ?, sync_status = ?, updated_at = ?
         WHERE client_id = ?`,
        [
          serverId, Number(budgetData.monthlyIncome || 0), Number(budgetData.investmentTarget || 0),
          Number(budgetData.spendingLimit ?? budgetData.totalBudget ?? 0),
          catJson,
          isSyncPull ? 'SYNCED' : 'PENDING_UPDATE',
          now,
          existing.client_id,
        ]
      );
      if (!isSyncPull) {
        await SyncOutboxDao.enqueueMutation('finance_budget', 'UPDATE', existing.client_id, {
          ...budgetData,
          _id: existing.server_id || serverId,
        });
      }
      return existing.client_id;
    } else {
      await db.runAsync(
        `INSERT INTO finance_budgets (
          client_id, server_id, month, monthly_income, investment_target, total_budget, category_budgets, sync_status, is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          clientId,
          serverId,
          month,
          Number(budgetData.monthlyIncome || 0), Number(budgetData.investmentTarget || 0),
          Number(budgetData.spendingLimit ?? budgetData.totalBudget ?? 0),
          catJson,
          isSyncPull ? 'SYNCED' : 'PENDING_CREATE',
          now,
          now,
        ]
      );
      if (!isSyncPull) {
        await SyncOutboxDao.enqueueMutation('finance_budget', 'CREATE', clientId, budgetData);
      }
      return clientId;
    }
  },
};

export default FinanceDao;
