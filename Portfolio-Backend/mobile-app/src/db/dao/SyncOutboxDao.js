import { getDatabase } from '../database';
import { generateUUID } from '../../utils/uuid';

export const SyncOutboxDao = {
  /**
   * Universal flexible enqueue method supporting both:
   * 1. (action, entityName, clientId, payload, serverId)
   * 2. (entityName, action, clientId, payload)
   */
  async enqueue(actionOrEntity, entityOrAction, clientId, payload = {}, serverId = null) {
    try {
      const actions = ['CREATE', 'UPDATE', 'DELETE', 'UPSERT'];
      let action = String(actionOrEntity).toUpperCase();
      let entityName = entityOrAction;

      if (!actions.includes(action) && actions.includes(String(entityOrAction).toUpperCase())) {
        // entityName was passed as first argument
        entityName = actionOrEntity;
        action = String(entityOrAction).toUpperCase();
      }

      const fullPayload = { ...(payload || {}) };
      if (serverId) {
        fullPayload.serverId = serverId;
      }

      return await this.enqueueMutation(entityName, action, clientId, fullPayload);
    } catch (err) {
      console.warn('[SyncOutboxDao.enqueue Exception]', err.message);
      return null;
    }
  },

  /**
   * Enqueue a new mutation into the persistent outbox table
   */
  async enqueueMutation(entityName, action, clientId, payload) {
    try {
      const db = await getDatabase();
      const mutationId = generateUUID();
      const now = new Date().toISOString();

      await db.runAsync(
        `INSERT INTO sync_outbox (
          mutation_id, entity_name, action, client_id, payload, status, retry_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'PENDING', 0, ?, ?)`,
        [mutationId, entityName, action, clientId, JSON.stringify(payload || {}), now, now]
      );

      // Debounced sync also handles changes made while the device is online.
      import('../../services/syncEngine').then(({ syncEngine }) => syncEngine.scheduleSync()).catch(() => {});
      return mutationId;
    } catch (err) {
      console.warn('[SyncOutboxDao.enqueueMutation Exception]', err.message);
      return null;
    }
  },

  /**
   * Get all pending mutations ordered chronologically
   */
  async getPendingMutations(limit = 50) {
    const db = await getDatabase();
    const rows = await db.getAllAsync(
      `SELECT * FROM sync_outbox 
       WHERE status = 'PENDING' 
       ORDER BY created_at ASC, rowid ASC
       LIMIT ?`,
      [limit]
    );

    return rows.map((row) => {
      const { _id, serverId, ...payload } = JSON.parse(row.payload || '{}');
      return {
        mutationId: row.mutation_id, entity: row.entity_name, action: row.action,
        clientId: row.client_id, serverId: serverId || _id || undefined,
        payload, retryCount: row.retry_count, createdAt: row.created_at,
      };
    });

  },

  /**
   * Get count of pending mutations
   */
  async hasPending(entity, clientId) {
    const db = await getDatabase();
    return Boolean(await db.getFirstAsync(
      "SELECT 1 FROM sync_outbox WHERE entity_name = ? AND client_id = ? AND status = 'PENDING' LIMIT 1",
      [entity, clientId]
    ));
  },

  async getPendingCount() {
    const db = await getDatabase();
    const row = await db.getFirstAsync(
      `SELECT COUNT(*) as count FROM sync_outbox WHERE status = 'PENDING'`
    );
    return row?.count || 0;
  },

  /**
   * Mark mutation as COMPLETED (remove from queue)
   */
  async markCompleted(mutationId) {
    const db = await getDatabase();
    await db.runAsync(`DELETE FROM sync_outbox WHERE mutation_id = ?`, [mutationId]);
  },

  /**
   * Record failure and increment retry counter
   */
  async recordFailure(mutationId, errorMsg) {
    const db = await getDatabase();
    const now = new Date().toISOString();
    await db.runAsync(
      `UPDATE sync_outbox 
       SET retry_count = retry_count + 1, last_error = ?, updated_at = ? 
       WHERE mutation_id = ?`,
      [String(errorMsg || 'Sync error'), now, mutationId]
    );
  },

  /**
   * Clear all outbox entries (e.g. for reset/testing)
   */
  async clearAll() {
    const db = await getDatabase();
    await db.runAsync(`DELETE FROM sync_outbox`);
  },
};

export default SyncOutboxDao;

