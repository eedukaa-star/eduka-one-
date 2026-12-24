import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  isSuperAdmin,
  logMerchantActivity,
  mapDbError,
  notifyUser,
  resolveMerchantAccess,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const deliveriesRouter = Router();

deliveriesRouter.use('/deliveries', requireAuth);

// GET /api/deliveries — merchant views deliveries for their own orders + read-only rider info
// Merchants can NEVER assign arbitrary riders or modify rider GPS locations.
deliveriesRouter.get('/deliveries', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    let ordersQuery = db
      .from('orders')
      .select('id, order_number, status, merchant_id, delivery_district, delivery_address, contact_phone, total_rwf, created_at')
      .eq('source', 'online')
      .order('created_at', { ascending: false })
      .limit(150);

    if (isSuperAdmin(auth)) {
      const mId = sanitizeOptionalString(req.query.merchantId, 60);
      if (mId) ordersQuery = ordersQuery.eq('merchant_id', assertUuid(mId, 'merchant ID'));
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requirePermission: 'orders:read',
      });
      ordersQuery = ordersQuery.eq('owner_type', 'merchant').eq('merchant_id', access.merchantId);
    }

    const { data: orders, error: ordErr } = await ordersQuery;
    if (ordErr) throw mapDbError(ordErr, 'Failed to load orders for delivery.');

    const orderIds = (orders ?? []).map((o) => String(o.id));
    if (orderIds.length === 0) {
      res.json({ deliveries: [], ordersNeedingDelivery: [] });
      return;
    }

    const { data: deliveries, error: delErr } = await db
      .from('deliveries')
      .select('*')
      .in('order_id', orderIds)
      .order('created_at', { ascending: false });

    if (delErr) throw mapDbError(delErr, 'Failed to load deliveries.');

    const driverIds = Array.from(
      new Set((deliveries ?? []).map((d) => (d.driver_id ? String(d.driver_id) : '')).filter(Boolean))
    );
    const { data: drivers } =
      driverIds.length > 0
        ? await db.from('delivery_drivers').select('id, user_id, vehicle_type, plate_number, phone').in('id', driverIds)
        : { data: [] };

    const driverUserIds = (drivers ?? []).map((d) => String(d.user_id));
    const { data: driverProfiles } =
      driverUserIds.length > 0
        ? await db.from('profiles').select('id, full_name').in('id', driverUserIds)
        : { data: [] };

    const profileMap = new Map<string, string>();
    for (const p of driverProfiles ?? []) profileMap.set(String(p.id), String(p.full_name ?? ''));

    const driverMap = new Map<string, { full_name: string; phone: string; vehicle_type: string; plate_number: string | null }>();
    for (const d of drivers ?? []) {
      driverMap.set(String(d.id), {
        full_name: profileMap.get(String(d.user_id)) || 'E-Duka Rider',
        phone: String(d.phone ?? ''),
        vehicle_type: String(d.vehicle_type ?? ''),
        plate_number: (d.plate_number as string | null) ?? null,
      });
    }

    const orderMap = new Map<string, Record<string, unknown>>();
    for (const o of orders ?? []) orderMap.set(String(o.id), o as Record<string, unknown>);

    const ordersWithDelivery = new Set((deliveries ?? []).map((d) => String(d.order_id)));
    const ordersNeedingDelivery = (orders ?? []).filter(
      (o) => !ordersWithDelivery.has(String(o.id)) && !['cancelled', 'draft'].includes(String(o.status))
    );

    res.json({
      deliveries: (deliveries ?? []).map((d) => ({
        ...d,
        fee_rwf: Number(d.fee_rwf ?? 0),
        order: orderMap.get(String(d.order_id)) ?? null,
        driver: d.driver_id ? driverMap.get(String(d.driver_id)) ?? null : null,
      })),
      ordersNeedingDelivery,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/deliveries/request — merchant requests E-Duka Delivery for an existing order (never assigns rider)
deliveriesRouter.post('/deliveries/request', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const orderId = assertUuid(req.body?.orderId, 'order ID');
    const pickupShopId = req.body?.pickupShopId ? assertUuid(req.body.pickupShopId, 'shop ID') : null;
    const db = getDbClient(auth);

    const { data: order, error: ordErr } = await db
      .from('orders')
      .select('id, order_number, owner_type, merchant_id, user_id, delivery_district, delivery_address, contact_phone, shop_id')
      .eq('id', orderId)
      .maybeSingle();

    if (ordErr) throw mapDbError(ordErr);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Order not found.');

    if (!isSuperAdmin(auth)) {
      if (order.owner_type !== 'merchant' || !order.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot request delivery for official store orders.');
      }
      resolveMerchantAccess(auth, order.merchant_id, {
        requireApproved: true,
        requirePermission: 'orders:write',
      });
    }

    const { data: existing } = await db
      .from('deliveries')
      .select('id')
      .eq('order_id', orderId)
      .maybeSingle();

    if (existing) {
      throw new AppError(409, 'DELIVERY_EXISTS', 'A delivery request already exists for this order.');
    }

    const resolvedShopId = pickupShopId ?? (order.shop_id as string | null);
    let pickupAddress = sanitizeString(req.body?.pickupAddress, 240);
    if (pickupShopId) {
      const { data: shop, error: shopErr } = await db
        .from('shops')
        .select('id, merchant_id, is_official, name, address_line, district')
        .eq('id', pickupShopId)
        .maybeSingle();
      if (shopErr) throw mapDbError(shopErr);
      if (!shop) {
        throw new AppError(404, 'NOT_FOUND', 'Pickup shop not found.');
      }
      if (!isSuperAdmin(auth) && (shop.is_official || String(shop.merchant_id) !== String(order.merchant_id))) {
        throw new AppError(403, 'FORBIDDEN', 'Pickup shop must belong to the same merchant as the order.');
      }
      if (!pickupAddress) {
        pickupAddress = [shop.name, shop.address_line, shop.district].filter(Boolean).join(', ');
      }
    } else if (!pickupAddress && resolvedShopId) {
      const { data: shop } = await db
        .from('shops')
        .select('name, address_line, district')
        .eq('id', resolvedShopId)
        .maybeSingle();
      if (shop) {
        pickupAddress = [shop.name, shop.address_line, shop.district].filter(Boolean).join(', ');
      }
    }

    const { data: delivery, error } = await db
      .from('deliveries')
      .insert({
        order_id: orderId,
        pickup_shop_id: resolvedShopId,
        pickup_address: pickupAddress || 'Merchant pickup location',
        dropoff_district: sanitizeString(req.body?.dropoffDistrict, 80) || String(order.delivery_district ?? 'Kigali'),
        dropoff_address: sanitizeString(req.body?.dropoffAddress, 240) || String(order.delivery_address ?? ''),
        recipient_phone: sanitizeString(req.body?.recipientPhone, 40) || String(order.contact_phone ?? ''),
        delivery_notes: sanitizeString(req.body?.notes, 500),
        status: 'pending_assignment',
        driver_id: null,
      })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to request delivery.');

    if (order.merchant_id) {
      await logMerchantActivity(db, {
        merchantId: String(order.merchant_id),
        actorUserId: auth.userId,
        action: 'delivery.requested',
        entityType: 'delivery',
        entityId: String(delivery.id),
        summary: `Requested E-Duka Delivery for order ${order.order_number}.`,
      });
    }

    if (order.user_id) {
      await notifyUser(db, {
        userId: String(order.user_id),
        title: 'Delivery requested',
        body: `Your order ${order.order_number} is awaiting E-Duka Delivery rider assignment.`,
        metadata: { type: 'delivery', order_id: orderId },
      });
    }

    res.status(201).json({ delivery });
  } catch (err) {
    next(err);
  }
});

// POST /api/deliveries/:id/ready — merchant marks order ready for rider pickup
deliveriesRouter.post('/deliveries/:id/ready', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const deliveryId = assertUuid(req.params.id, 'delivery ID');
    const db = getDbClient(auth);

    const { data: delivery, error: findErr } = await db
      .from('deliveries')
      .select('id, order_id, status')
      .eq('id', deliveryId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!delivery) throw new AppError(404, 'NOT_FOUND', 'Delivery not found.');

    const { data: order } = await db
      .from('orders')
      .select('id, order_number, merchant_id, owner_type, user_id')
      .eq('id', String(delivery.order_id))
      .maybeSingle();

    if (!order) throw new AppError(404, 'NOT_FOUND', 'Associated order not found.');

    if (!isSuperAdmin(auth)) {
      if (order.owner_type !== 'merchant' || !order.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Access denied.');
      }
      resolveMerchantAccess(auth, order.merchant_id, {
        requireApproved: true,
        requirePermission: 'orders:write',
      });
    }

    const nowIso = new Date().toISOString();
    const { data: updated, error } = await db
      .from('deliveries')
      .update({ ready_for_pickup_at: nowIso })
      .eq('id', deliveryId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to mark delivery ready for pickup.');

    await db.from('orders').update({ ready_for_pickup_at: nowIso }).eq('id', order.id);

    if (order.merchant_id) {
      await logMerchantActivity(db, {
        merchantId: String(order.merchant_id),
        actorUserId: auth.userId,
        action: 'delivery.ready_for_pickup',
        entityType: 'delivery',
        entityId: deliveryId,
        summary: `Marked order ${order.order_number} ready for rider pickup.`,
      });
    }

    res.json({ delivery: updated });
  } catch (err) {
    next(err);
  }
});

// POST /api/deliveries/:id/issue — merchant logs a delivery issue note (never alters rider GPS or assignment)
deliveriesRouter.post('/deliveries/:id/issue', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const deliveryId = assertUuid(req.params.id, 'delivery ID');
    const issueNote = sanitizeString(req.body?.issueNote, 500);
    if (!issueNote) throw new AppError(400, 'VALIDATION_ERROR', 'Please describe the delivery issue.');

    const db = getDbClient(auth);
    const { data: delivery } = await db
      .from('deliveries')
      .select('id, order_id')
      .eq('id', deliveryId)
      .maybeSingle();

    if (!delivery) throw new AppError(404, 'NOT_FOUND', 'Delivery not found.');

    const { data: order } = await db
      .from('orders')
      .select('id, merchant_id, owner_type, order_number')
      .eq('id', String(delivery.order_id))
      .maybeSingle();

    if (!order) throw new AppError(404, 'NOT_FOUND', 'Associated order not found.');

    if (!isSuperAdmin(auth)) {
      if (order.owner_type !== 'merchant' || !order.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Access denied.');
      }
      resolveMerchantAccess(auth, order.merchant_id, {
        requireApproved: true,
        requirePermission: 'orders:write',
      });
    }

    const { data: updated, error } = await db
      .from('deliveries')
      .update({ issue_note: issueNote })
      .eq('id', deliveryId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to record delivery issue.');
    res.json({ delivery: updated });
  } catch (err) {
    next(err);
  }
});
