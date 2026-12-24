import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  isSuperAdmin,
  logMerchantActivity,
  mapDbError,
  resolveMerchantAccess,
  sanitizeStaffPermissions,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const staffRouter = Router();

staffRouter.use('/staff', requireAuth);

// GET /api/staff — owner (or super_admin) views staff for their own merchant only
staffRouter.get('/staff', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    let merchantId: string;
    if (isSuperAdmin(auth) && typeof req.query.merchantId === 'string') {
      merchantId = assertUuid(req.query.merchantId, 'merchant ID');
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requireOwner: true,
      });
      merchantId = access.merchantId;
    }

    const { data: staffRows, error } = await db
      .from('merchant_staff')
      .select('id, merchant_id, user_id, title, permissions, is_active, created_at')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false });

    if (error) throw mapDbError(error, 'Failed to load staff members.');

    const userIds = (staffRows ?? []).map((s) => String(s.user_id));
    const { data: profiles } =
      userIds.length > 0
        ? await db.from('profiles').select('id, full_name, email, phone').in('id', userIds)
        : { data: [] };

    const profileMap = new Map<string, { full_name: string; email: string | null; phone: string | null }>();
    for (const p of profiles ?? []) {
      profileMap.set(String(p.id), {
        full_name: String(p.full_name ?? ''),
        email: (p.email as string | null) ?? null,
        phone: (p.phone as string | null) ?? null,
      });
    }

    res.json({
      merchantId,
      staff: (staffRows ?? []).map((row) => ({
        ...row,
        permissions: Array.isArray(row.permissions) ? row.permissions : [],
        profile: profileMap.get(String(row.user_id)) ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/staff — approved merchant owner adds an existing registered user by email
// Strictly assigns allowlisted merchant_staff permissions only (never owner/super_admin).
staffRouter.post('/staff', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const access = resolveMerchantAccess(auth, req.body?.merchantId, {
      requireApproved: true,
      requireOwner: true,
    });

    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const title = sanitizeString(req.body?.title, 80) || 'Staff';
    const permissions = sanitizeStaffPermissions(req.body?.permissions);

    if (!email || !email.includes('@')) {
      throw new AppError(400, 'VALIDATION_ERROR', 'A valid registered user email is required.');
    }

    const { data: targetProfile, error: findErr } = await db
      .from('profiles')
      .select('id, full_name, email, phone')
      .ilike('email', email)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr, 'Failed to look up user account.');
    if (!targetProfile) {
      throw new AppError(
        404,
        'USER_NOT_FOUND',
        'No registered E-Duka user account matches that email address.'
      );
    }

    const targetUserId = String(targetProfile.id);
    if (targetUserId === auth.userId) {
      throw new AppError(400, 'INVALID_STAFF', 'You are already the owner of this merchant.');
    }

    const { data: inserted, error: insertErr } = await db
      .from('merchant_staff')
      .insert({
        merchant_id: access.merchantId,
        user_id: targetUserId,
        title,
        permissions,
        is_active: true,
        invited_by: auth.userId,
      })
      .select('id, merchant_id, user_id, title, permissions, is_active, created_at')
      .single();

    if (insertErr) throw mapDbError(insertErr, 'Failed to add staff member.');

    // Grant strictly merchant_staff role (never touches merchant/super_admin roles)
    await db
      .from('user_roles')
      .upsert(
        {
          user_id: targetUserId,
          role: 'merchant_staff',
          assigned_by: auth.userId,
        },
        { onConflict: 'user_id,role' }
      );

    await db.from('notifications').insert({
      user_id: targetUserId,
      channel: 'in_app',
      title: 'Added as merchant staff',
      body: `You have been added as "${title}" for ${access.businessName}.`,
      metadata: { merchant_id: access.merchantId },
    });

    await logMerchantActivity(db, {
      merchantId: access.merchantId,
      actorUserId: auth.userId,
      action: 'staff.added',
      entityType: 'merchant_staff',
      entityId: String(inserted.id),
      summary: `Added ${String(targetProfile.full_name || email)} as "${title}".`,
      metadata: { permissions },
    });

    res.status(201).json({
      staffMember: {
        ...inserted,
        profile: {
          full_name: String(targetProfile.full_name ?? ''),
          email: (targetProfile.email as string | null) ?? null,
          phone: (targetProfile.phone as string | null) ?? null,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/staff/:id — owner updates staff title, active flag, or allowlisted permissions
staffRouter.patch('/staff/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const staffId = assertUuid(req.params.id, 'staff ID');
    const db = getDbClient(auth);

    const { data: existing, error: findErr } = await db
      .from('merchant_staff')
      .select('id, merchant_id')
      .eq('id', staffId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Staff record not found.');

    if (!isSuperAdmin(auth)) {
      resolveMerchantAccess(auth, existing.merchant_id, {
        requireApproved: true,
        requireOwner: true,
      });
    }

    const updates: Record<string, unknown> = {};
    if (req.body?.title !== undefined) updates.title = sanitizeString(req.body.title, 80) || 'Staff';
    if (req.body?.isActive !== undefined) updates.is_active = Boolean(req.body.isActive);
    if (req.body?.permissions !== undefined) {
      updates.permissions = sanitizeStaffPermissions(req.body.permissions);
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'NO_CHANGES', 'No valid fields provided for update.');
    }

    const { data, error } = await db
      .from('merchant_staff')
      .update(updates)
      .eq('id', staffId)
      .select('id, merchant_id, user_id, title, permissions, is_active, created_at')
      .single();

    if (error) throw mapDbError(error, 'Failed to update staff member.');

    await logMerchantActivity(db, {
      merchantId: String(existing.merchant_id),
      actorUserId: auth.userId,
      action: 'staff.updated',
      entityType: 'merchant_staff',
      entityId: staffId,
      summary: `Updated staff member (${Object.keys(updates).join(', ')}).`,
      metadata: updates,
    });

    res.json({ staffMember: data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/staff/:id — owner removes staff member access
staffRouter.delete('/staff/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const staffId = assertUuid(req.params.id, 'staff ID');
    const db = getDbClient(auth);

    const { data: existing, error: findErr } = await db
      .from('merchant_staff')
      .select('id, merchant_id, user_id')
      .eq('id', staffId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Staff record not found.');

    if (!isSuperAdmin(auth)) {
      resolveMerchantAccess(auth, existing.merchant_id, {
        requireApproved: true,
        requireOwner: true,
      });
    }

    const { error } = await db.from('merchant_staff').delete().eq('id', staffId);
    if (error) throw mapDbError(error, 'Failed to remove staff member.');

    // If user no longer belongs to any active merchant_staff rows, clean up merchant_staff role
    const { count } = await db
      .from('merchant_staff')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', String(existing.user_id))
      .eq('is_active', true);

    if ((count ?? 0) === 0) {
      await db
        .from('user_roles')
        .delete()
        .eq('user_id', String(existing.user_id))
        .eq('role', 'merchant_staff');
    }

    await logMerchantActivity(db, {
      merchantId: String(existing.merchant_id),
      actorUserId: auth.userId,
      action: 'staff.removed',
      entityType: 'merchant_staff',
      entityId: staffId,
      summary: 'Removed staff member access.',
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
