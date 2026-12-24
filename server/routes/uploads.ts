import crypto from 'node:crypto';
import express, { Router } from 'express';
import {
  isSuperAdmin,
  resolveMerchantAccess,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { supabaseAdmin } from '../supabase.js';

export const uploadsRouter = Router();

const MAX_BYTES = 5 * 1024 * 1024;

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const DOC_MIME_EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

// POST /api/uploads/asset — authenticated upload to Supabase Storage with strict validation
uploadsRouter.post(
  '/uploads/asset',
  express.json({ limit: '8mb' }),
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!supabaseAdmin) {
        throw new AppError(
          503,
          'STORAGE_UNAVAILABLE',
          'Server storage credentials are not configured.'
        );
      }

      const auth = req.auth!;
      const target = sanitizeString(req.body?.target, 40);
      const mimeType = sanitizeString(req.body?.mimeType, 80).toLowerCase();
      const base64Data = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
      const originalName = sanitizeString(req.body?.fileName, 140) || 'file';

      if (!base64Data) {
        throw new AppError(400, 'EMPTY_FILE', 'File data is required.');
      }

      const allowedMap = target === 'merchant_doc' ? DOC_MIME_EXT : IMAGE_MIME_EXT;
      const ext = allowedMap[mimeType];
      if (!ext) {
        throw new AppError(400, 'INVALID_FILE_TYPE', `Unsupported file type: ${mimeType || 'unknown'}.`);
      }

      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] ?? '' : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');

      if (buffer.length === 0 || buffer.length > MAX_BYTES) {
        throw new AppError(400, 'INVALID_FILE_SIZE', 'File must be between 1 byte and 5 MB.');
      }

      let bucket: string;
      let folderPrefix: string;

      if (target === 'merchant_doc') {
        bucket = 'eduka-merchant-docs';
        folderPrefix = auth.userId;
      } else if (target === 'merchant_logo') {
        bucket = 'eduka-products';
        folderPrefix = auth.userId;
      } else if (target === 'profile_avatar') {
        bucket = 'eduka-products';
        folderPrefix = `avatars/${auth.userId}`;
      } else if (target === 'product_image' || target === 'shop_logo' || target === 'shop_banner') {
        bucket = 'eduka-products';
        if (isSuperAdmin(auth) && !req.body?.merchantId) {
          folderPrefix = 'official-store';
        } else {
          const access = resolveMerchantAccess(auth, req.body?.merchantId, {
            requireApproved: true,
            requirePermission: target === 'product_image' ? 'products:write' : undefined,
            requireOwner: target === 'shop_logo' || target === 'shop_banner',
          });
          folderPrefix = access.merchantId;
        }
      } else {
        throw new AppError(400, 'INVALID_TARGET', 'Unsupported upload target.');
      }

      const objectPath = `${folderPrefix}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadErr } = await supabaseAdmin.storage
        .from(bucket)
        .upload(objectPath, buffer, {
          contentType: mimeType,
          upsert: false,
        });

      if (uploadErr) {
        throw new AppError(
          503,
          'STORAGE_UPLOAD_FAILED',
          'Upload failed. Confirm Storage buckets from Migration 003 exist in Supabase.'
        );
      }

      let publicUrl: string | null = null;
      if (bucket === 'eduka-products') {
        const { data } = supabaseAdmin.storage.from(bucket).getPublicUrl(objectPath);
        publicUrl = data.publicUrl || null;
      }

      res.status(201).json({
        bucket,
        path: objectPath,
        name: originalName,
        mimeType,
        sizeBytes: buffer.length,
        publicUrl,
      });
    } catch (err) {
      next(err);
    }
  }
);
