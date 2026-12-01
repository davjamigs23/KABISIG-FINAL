import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../services/supabase.service.js';
import { sendSuccess, sendCreated, sendError } from '../utils/response.js';
import { authenticateUser, requireActiveUser, requireRoles } from '../middleware/auth.js';
import type { AuthRequest } from '../types/database.types.js';

const router = express.Router();

function isSkTreasurer(user: AuthRequest['user']): boolean {
  return user?.role_id === 3 && user.official_role === 'SK Treasurer';
}

function requireInventoryReadAccess(req: Request, res: Response, next: NextFunction): void {
  const user = (req as AuthRequest).user;
  if (user?.role_id === 1 || user?.role_id === 2 || isSkTreasurer(user)) {
    next();
    return;
  }
  sendError(res, 'Inventory records are available only to the SK Treasurer and authorized administrators.', 403);
}

function requireInventoryTreasurer(req: Request, res: Response, next: NextFunction): void {
  if (!isSkTreasurer((req as AuthRequest).user)) {
    sendError(res, 'Inventory management requires the SK Treasurer role.', 403);
    return;
  }
  next();
}

const InventoryItemSchema = z.object({
  item_name: z.string().min(1).max(200),
  category: z.string().min(1).max(100),
  condition: z.enum(['New', 'Good', 'Fair', 'Damaged', 'Disposed']).default('Good'),
  quantity: z.number().int().min(0).default(1),
  unit: z.string().max(50).default('pcs'),
  unit_cost: z.number().min(0).default(0),
  location: z.string().max(200).optional(),
  description: z.string().max(500).optional(),
  photo_url: z.string().optional().nullable(),
});

router.get(
  '/',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL', 'SUPER_ADMIN'),
  requireInventoryReadAccess,
  async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthRequest).user!;
  let query = supabaseAdmin
    .from('inventory')
    .select('*')
    .order('created_at', { ascending: false });

  if (user.role !== 'SUPER_ADMIN') {
    if (!user.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 400);
      return;
    }
    query = query.eq('tenant_id', user.tenant_id);
  }

  const { data, error } = await query;
  if (error) {
    sendError(res, `Failed to retrieve inventory: ${error.message}`, 500);
    return;
  }
  sendSuccess(res, data || [], 'Inventory retrieved successfully.');
  }
);

router.post(
  '/',
  authenticateUser,
  requireActiveUser,
  requireRoles('SK_OFFICIAL'),
  requireInventoryTreasurer,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthRequest).user!;
    if (!user.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 400);
      return;
    }
    const parsed = InventoryItemSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 'Validation failed', 400, parsed.error.flatten().fieldErrors);
      return;
    }
    const { data, error } = await supabaseAdmin
      .from('inventory')
      .insert({
        tenant_id: user.tenant_id,
        ...parsed.data,
      })
      .select()
      .single();
    if (error) {
      sendError(res, `Failed to register asset: ${error.message}`, 500);
      return;
    }
    sendCreated(res, data, 'Asset registered successfully.');
  }
);

router.put(
  '/:id',
  authenticateUser,
  requireActiveUser,
  requireRoles('SK_OFFICIAL'),
  requireInventoryTreasurer,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthRequest).user!;
    const idResult = z.string().uuid().safeParse(req.params.id);
    if (!idResult.success) {
      sendError(res, 'A valid inventory item ID is required.', 400);
      return;
    }

    if (user.role !== 'SUPER_ADMIN' && !user.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 400);
      return;
    }

    const parsed = InventoryItemSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 'Validation failed', 400, parsed.error.flatten().fieldErrors);
      return;
    }

    let query = supabaseAdmin
      .from('inventory')
      .update({ ...parsed.data, updated_at: new Date().toISOString() })
      .eq('id', idResult.data);
    if (user.role !== 'SUPER_ADMIN') query = query.eq('tenant_id', user.tenant_id!);

    const { data, error } = await query.select().maybeSingle();
    if (error) {
      sendError(res, `Failed to update inventory item: ${error.message}`, 500);
      return;
    }
    if (!data) {
      sendError(res, 'Inventory item not found in your Barangay.', 404);
      return;
    }

    sendSuccess(res, data, 'Inventory item updated successfully.');
  }
);

router.delete(
  '/:id',
  authenticateUser,
  requireActiveUser,
  requireRoles('SK_OFFICIAL'),
  requireInventoryTreasurer,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthRequest).user!;
    const idResult = z.string().uuid().safeParse(req.params.id);
    if (!idResult.success) {
      sendError(res, 'A valid inventory item ID is required.', 400);
      return;
    }

    if (user.role !== 'SUPER_ADMIN' && !user.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 400);
      return;
    }

    let query = supabaseAdmin
      .from('inventory')
      .delete()
      .eq('id', idResult.data);
    if (user.role !== 'SUPER_ADMIN') query = query.eq('tenant_id', user.tenant_id!);

    const { data, error } = await query.select('id').maybeSingle();
    if (error) {
      sendError(res, `Failed to delete inventory item: ${error.message}`, 500);
      return;
    }
    if (!data) {
      sendError(res, 'Inventory item not found in your Barangay.', 404);
      return;
    }

    sendSuccess(res, data, 'Inventory item deleted successfully.');
  }
);

export default router;