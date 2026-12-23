import { Router } from 'express';
import { assertUuid, getDbClient, mapDbError } from '../lib/merchantHelpers.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

export const notificationsRouter = Router();

notificationsRouter.use('/notifications', requireAuth);

// GET /api/notifications — caller's own notifications
notificationsRouter.get('/notifications', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const { data, error } = await db
      .from('notifications')
      .select('id, channel, title, body, metadata, is_read, read_at, created_at')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw mapDbError(error, 'Failed to load notifications.');
    const items = data ?? [];
    res.json({
      notifications: items,
      unreadCount: items.filter((n) => !n.is_read).length,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/unread-count
notificationsRouter.get('/notifications/unread-count', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const { count, error } = await db
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', auth.userId)
      .eq('is_read', false);

    if (error) {
      res.json({ unreadCount: 0 });
      return;
    }
    res.json({ unreadCount: count ?? 0 });
  } catch {
    res.json({ unreadCount: 0 });
  }
});

// POST /api/notifications/:id/read
notificationsRouter.post('/notifications/:id/read', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const id = assertUuid(req.params.id, 'notification ID');
    const db = getDbClient(auth);
    const { error } = await db
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', auth.userId);

    if (error) throw mapDbError(error, 'Failed to update notification.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/read-all
notificationsRouter.post('/notifications/read-all', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const { error } = await db
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', auth.userId)
      .eq('is_read', false);

    if (error) throw mapDbError(error, 'Failed to mark notifications as read.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
