import express from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { supabaseAdmin, canAccessTenant, recordAuditLog } from '../services/supabase.service.js';
import { sendSuccess, sendCreated, sendError } from '../utils/response.js';
import { authenticateUser, requireActiveUser, requireRoles } from '../middleware/auth.js';
import type { AuthRequest } from '../types/database.types.js';

function isSkTreasurer(user: any): boolean {
  return user?.role_id === 3 && user?.official_role === 'SK Treasurer';
}

function requireTreasurerOnly(req: any, res: any, next: any): void {
  if (!isSkTreasurer(req?.user)) {
    sendError(res, 'Budget allocation requires the SK Treasurer role.', 403);
    return;
  }
  next();
}

function requireBudgetReadAccess(req: any, res: any, next: any): void {
  const user = req?.user;
  if (user?.role_id === 1 || user?.role_id === 2 || isSkTreasurer(user)) {
    next();
    return;
  }
  sendError(res, 'Budget records are available only to the SK Treasurer and authorized administrators.', 403);
}

function requireExpenseRecorder(req: any, res: any, next: any): void {
  const u = req?.user;
  if (u?.role_id === 2) {
    next();
    return;
  }
  if (!isSkTreasurer(u)) {
    sendError(res, 'Expense recording requires the SK Treasurer or Chairperson role.', 403);
    return;
  }
  next();
}

const router = express.Router();

function round2(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

async function getApprovedGrossSpend(budgetId: string): Promise<{ total: number; error: string | null }> {
  const pageSize = 1000;
  let total = 0;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseAdmin
      .from('expense')
      .select('gross_amount')
      .eq('budget_id', budgetId)
      .eq('status', 'approved')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) return { total, error: error.message };
    for (const expense of data || []) total += Number(expense.gross_amount || 0);
    if (!data || data.length < pageSize) return { total, error: null };
  }
}

type AllocationLimitCheck =
  | { ok: true }
  | { ok: false; status: number; message: string };

async function checkAllocationLimit(
  tenantId: string,
  fiscalYear: number,
  allocatedAmount: number,
  excludedBudgetId?: string
): Promise<AllocationLimitCheck> {
  const { data: barangay, error: barangayError } = await supabaseAdmin
    .from('barangay')
    .select('allocated_budget, active_fiscal_year')
    .eq('id', tenantId)
    .maybeSingle();

  if (barangayError) {
    return { ok: false, status: 500, message: `Failed to retrieve the total SK budget: ${barangayError.message}` };
  }

  if (Number(barangay?.active_fiscal_year) !== fiscalYear) {
    return { ok: false, status: 400, message: 'Total SK budget has not been set for this fiscal year.' };
  }

  const totalSkBudget = Number(barangay?.allocated_budget || 0);
  if (!Number.isFinite(totalSkBudget) || totalSkBudget <= 0) {
    return { ok: false, status: 400, message: 'Total SK budget has not been set for this fiscal year.' };
  }

  const { data: allocations, error: allocationsError } = await supabaseAdmin
    .from('budget')
    .select('id, category, allocated_amount')
    .eq('tenant_id', tenantId)
    .eq('fiscal_year', fiscalYear);

  if (allocationsError) {
    return { ok: false, status: 500, message: `Failed to verify existing budget allocations: ${allocationsError.message}` };
  }

  const otherAllocations = (allocations || []).reduce((total, allocation) => {
    if (
      allocation.id === excludedBudgetId
      || String(allocation.category || '').trim().toLowerCase() === 'general youth development fund'
    ) {
      return total;
    }
    return total + Number(allocation.allocated_amount || 0);
  }, 0);

  if (round2(otherAllocations + allocatedAmount) > round2(totalSkBudget)) {
    return { ok: false, status: 400, message: 'Allocation exceeds the total SK budget.' };
  }

  return { ok: true };
}

const CreateBudgetSchema = z.object({
  program_id: z.string().uuid().optional(),
  fiscal_year: z.number().int().min(2020).max(2100).default(new Date().getFullYear()),
  category: z.string().min(2, 'Category name is required'),
  allocated_amount: z.number().positive('Allocated amount must be greater than zero'),
  description: z.string().optional(),
});

const RecordExpenseSchema = z.object({
  budget_id: z.string().uuid('Valid budget allocation ID is required'),
  program_id: z.string().uuid().optional(),
  title: z.string().min(2, 'Expense title is required'),
  description: z.string().optional(),
  gross_amount: z.number().positive('Gross expense amount must be greater than zero'),
  tax_type: z.enum(['VAT', 'NON_VAT', 'EXEMPT']),
  tax_rate: z.number().min(0).max(100).optional(),
  receipt_url: z.string().url().optional(),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const UpdateBudgetSchema = z.object({
  allocated_amount: z.number().positive('Allocated amount must be greater than zero'),
});

// Authenticated tenant read; non-super-admin users are restricted to their own tenant.
router.get(
  '/',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL', 'SUPER_ADMIN'),
  requireBudgetReadAccess,
  async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthRequest).user!;
  const { fiscal_year, tenant_id } = req.query;

  let query = supabaseAdmin.from('budget').select('*');

  if (user.role !== 'SUPER_ADMIN') {
    if (!user.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 403);
      return;
    }
    query = query.eq('tenant_id', user.tenant_id);
  } else if (tenant_id && typeof tenant_id === 'string') {
    query = query.eq('tenant_id', tenant_id);
  }

  if (fiscal_year) {
    query = query.eq('fiscal_year', Number(fiscal_year));
  }

  const { data: budgets, error } = await query.order('category', { ascending: true });

  if (error) {
    sendError(res, `Failed to retrieve budget allocations: ${error.message}`, 500);
    return;
  }

  let barangayQuery = supabaseAdmin
    .from('barangay')
    .select('id, name, allocated_budget, active_fiscal_year');
  if (user.role !== 'SUPER_ADMIN') {
    barangayQuery = barangayQuery.eq('id', user.tenant_id!);
  } else if (tenant_id && typeof tenant_id === 'string') {
    barangayQuery = barangayQuery.eq('id', tenant_id);
  }
  const { data: barangays, error: barangayError } = await barangayQuery;
  if (barangayError) {
    sendError(res, `Failed to retrieve Barangay budget ceilings: ${barangayError.message}`, 500);
    return;
  }

  const programIds = [...new Set((budgets || [])
    .map((budget) => budget.program_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];
  const programById = new Map<string, { aip_reference: string | null }>();
  if (programIds.length > 0) {
    let programsQuery = supabaseAdmin
      .from('program')
      .select('id, aip_reference')
      .in('id', programIds);
    if (user.role !== 'SUPER_ADMIN') {
      programsQuery = programsQuery.eq('tenant_id', user.tenant_id!);
    }
    const { data: programs, error: programsError } = await programsQuery;
    if (programsError) {
      sendError(res, `Failed to retrieve budget program references: ${programsError.message}`, 500);
      return;
    }
    programs?.forEach((program) => programById.set(program.id, program));
  }

  const barangayById = new Map((barangays || []).map((barangay) => [barangay.id, barangay]));
  const budgetsWithAipReference = (budgets || []).map((budget) => {
    const program = budget.program_id ? programById.get(budget.program_id) : undefined;
    const barangay = budget.tenant_id ? barangayById.get(budget.tenant_id) : undefined;
    return {
      ...budget,
      barangay: barangay ? { name: barangay.name } : null,
      program: program ? { aip_reference: program.aip_reference } : null,
      aip_reference: program?.aip_reference || null,
    };
  });
  const programBudgets = (budgets || []).filter((budget) => {
    const category = String(budget.category || '').trim().toLowerCase();
    return category !== 'general youth development fund' && !['heha', 'aaaa'].includes(category);
  });
  const totalAllocated = programBudgets.reduce((acc, budget) => acc + Number(budget.allocated_amount || 0), 0);
  const totalRemaining = programBudgets.reduce((acc, budget) => acc + Number(budget.remaining_amount || 0), 0);
  const totalSpent = totalAllocated - totalRemaining;
  const utilizationRate = totalAllocated > 0 ? round2((totalSpent / totalAllocated) * 100) : 0;
  const totalBudgetLimit = (barangays || []).reduce((sum, barangay) => {
    if (fiscal_year && Number(barangay.active_fiscal_year) !== Number(fiscal_year)) return sum;
    return sum + (Number(barangay.allocated_budget) || 0);
  }, 0);
  const remainingBalance = totalBudgetLimit - totalAllocated - totalSpent;

  sendSuccess(
    res,
    {
      summary: {
        total_budget_limit: round2(totalBudgetLimit),
        total_allocated: round2(totalAllocated),
        total_remaining: round2(totalRemaining),
        total_spent: round2(totalSpent),
        remaining_balance: round2(remainingBalance),
        utilization_rate_pct: utilizationRate,
      },
      budgets: budgetsWithAipReference,
    },
    'Budget allocations retrieved.'
  );
  }
);

router.post(
  '/',
  authenticateUser,
  requireActiveUser,
  requireRoles('SK_OFFICIAL'), requireTreasurerOnly,
  async (req: Request, res: Response): Promise<void> => {
    const parseResult = CreateBudgetSchema.safeParse(req.body);
    if (!parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
      return;
    }

    const user = (req as AuthRequest).user!;
    const { fiscal_year, category, allocated_amount, description, program_id } = parseResult.data;

    const tenantId = user.tenant_id;
    if (!tenantId) {
      sendError(res, 'User has no assigned Barangay tenant.', 400);
      return;
    }

    if (program_id) {
      const { data: program, error: programError } = await supabaseAdmin
        .from('program')
        .select('id')
        .eq('id', program_id)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (programError) {
        sendError(res, `Failed to verify target program: ${programError.message}`, 500);
        return;
      }
      if (!program) {
        sendError(res, 'The selected program does not belong to this Barangay.', 422);
        return;
      }
    }

    if (category.trim().toLowerCase() === 'general youth development fund') {
      sendError(res, 'The General Youth Development Fund total must be set by the Barangay Admin.', 400);
      return;
    }

    const { data: existing, error: existingError } = await supabaseAdmin
      .from('budget')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('fiscal_year', fiscal_year)
      .ilike('category', category)
      .maybeSingle();
    if (existingError) {
      sendError(res, `Failed to check existing allocation: ${existingError.message}`, 500);
      return;
    }

    const allocationLimit = await checkAllocationLimit(tenantId, fiscal_year, allocated_amount, existing?.id);
    if (!allocationLimit.ok) {
      sendError(res, allocationLimit.message, allocationLimit.status);
      return;
    }

    let newBudget: any;
    let error: any;

    if (existing) {
      // Update existing allocation amount (upsert behavior)
      const result = await supabaseAdmin
        .from('budget')
        .update({
          allocated_amount,
            program_id: program_id || null,
            remaining_amount: allocated_amount,
          description: description || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
        .select()
        .single();
      newBudget = result.data;
      error = result.error;
    } else {
      const result = await supabaseAdmin
        .from('budget')
        .insert([
          {
            tenant_id: tenantId,
            fiscal_year,
            category,
            allocated_amount,
            program_id: program_id || null,
            remaining_amount: allocated_amount,
            description: description || null,
          },
        ])
        .select()
        .single();
      newBudget = result.data;
      error = result.error;
    }

    if (error) {
      sendError(res, `Failed to allocate budget: ${error.message}`, 500);
      return;
    }

    await recordAuditLog({
      tenantId,
      userId: user.id,
      action: 'ALLOCATE_BUDGET',
      entityName: 'budget',
      entityId: newBudget.id,
      details: { category, amount: allocated_amount, fiscal_year },
      ipAddress: req.ip || null,
    });

    sendCreated(res, newBudget, `Budget of ₱${allocated_amount.toLocaleString()} allocated for ${category}.`);
  }
);

router.put(
  '/:id',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  requireTreasurerOnly,
  async (req: Request, res: Response): Promise<void> => {
    const idResult = z.string().uuid().safeParse(req.params.id);
    const parseResult = UpdateBudgetSchema.safeParse(req.body);
    if (!idResult.success || !parseResult.success) {
      sendError(res, 'A valid budget ID and allocation amount are required.', 400);
      return;
    }

    const user = (req as AuthRequest).user!;
    const { data: budget, error: budgetError } = await supabaseAdmin
      .from('budget')
      .select('*')
      .eq('id', idResult.data)
      .single();

    if (budgetError || !budget) {
      sendError(res, 'Budget allocation not found.', 404);
      return;
    }
    if (!canAccessTenant(user, budget.tenant_id)) {
      sendError(res, 'Forbidden: You cannot update another Barangay budget.', 403);
      return;
    }

    if (String(budget.category || '').trim().toLowerCase() === 'general youth development fund') {
      sendError(res, 'The General Youth Development Fund total must be set by the Barangay Admin.', 400);
      return;
    }

    const allocatedAmount = parseResult.data.allocated_amount;
    const allocationLimit = await checkAllocationLimit(
      budget.tenant_id,
      Number(budget.fiscal_year),
      allocatedAmount,
      budget.id
    );
    if (!allocationLimit.ok) {
      sendError(res, allocationLimit.message, allocationLimit.status);
      return;
    }

    const { data: existingExpenses, error: expensesError } = await supabaseAdmin
      .from('expense')
      .select('gross_amount')
      .eq('budget_id', budget.id);
    if (expensesError) {
      sendError(res, `Failed to verify budget expenses: ${expensesError.message}`, 500);
      return;
    }

    const spent = round2((existingExpenses || []).reduce((sum, expense) => sum + Number(expense.gross_amount || 0), 0));
    if (allocatedAmount < spent) {
      sendError(res, `Allocation cannot be lower than recorded expenses (₱${spent.toLocaleString()}).`, 422);
      return;
    }

    const { data: updatedBudget, error: updateError } = await supabaseAdmin
      .from('budget')
      .update({
        allocated_amount: allocatedAmount,
        remaining_amount: round2(allocatedAmount - spent),
        updated_at: new Date().toISOString(),
      })
      .eq('id', budget.id)
      .select()
      .single();
    if (updateError || !updatedBudget) {
      sendError(res, `Failed to update budget allocation: ${updateError?.message || 'No budget was returned.'}`, 500);
      return;
    }

    await recordAuditLog({
      tenantId: budget.tenant_id,
      userId: user.id,
      action: 'UPDATE_BUDGET',
      entityName: 'budget',
      entityId: budget.id,
      details: {
        previous_allocated_amount: Number(budget.allocated_amount),
        allocated_amount: allocatedAmount,
        spent,
      },
      ipAddress: req.ip || null,
    });

    sendSuccess(res, updatedBudget, 'Budget allocation updated successfully.');
  }
);

router.delete(
  '/:id',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  requireTreasurerOnly,
  async (req: Request, res: Response): Promise<void> => {
    const idResult = z.string().uuid().safeParse(req.params.id);
    if (!idResult.success) {
      sendError(res, 'A valid budget ID is required.', 400);
      return;
    }

    const user = (req as AuthRequest).user!;
    const { data: budget, error: budgetError } = await supabaseAdmin
      .from('budget')
      .select('*')
      .eq('id', idResult.data)
      .single();

    if (budgetError || !budget) {
      sendError(res, 'Budget allocation not found.', 404);
      return;
    }
    if (!canAccessTenant(user, budget.tenant_id)) {
      sendError(res, 'Forbidden: You cannot delete another Barangay budget.', 403);
      return;
    }

    const { data: linkedExpense, error: expenseLookupError } = await supabaseAdmin
      .from('expense')
      .select('id')
      .eq('budget_id', budget.id)
      .limit(1)
      .maybeSingle();
    if (expenseLookupError) {
      sendError(res, `Failed to verify budget expenses: ${expenseLookupError.message}`, 500);
      return;
    }
    if (linkedExpense) {
      sendError(res, 'This allocation cannot be deleted while it has recorded expenses.', 409);
      return;
    }

    const { error: deleteError } = await supabaseAdmin
      .from('budget')
      .delete()
      .eq('id', budget.id);
    if (deleteError) {
      sendError(res, `Failed to delete budget allocation: ${deleteError.message}`, 500);
      return;
    }

    await recordAuditLog({
      tenantId: budget.tenant_id,
      userId: user.id,
      action: 'DELETE_BUDGET',
      entityName: 'budget',
      entityId: budget.id,
      details: { category: budget.category, allocated_amount: Number(budget.allocated_amount) },
      ipAddress: req.ip || null,
    });

    sendSuccess(res, { id: budget.id }, 'Budget allocation deleted successfully.');
  }
);

// Authenticated tenant read; non-super-admin users are restricted to their own tenant.
router.get(
  '/expenses',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL', 'SUPER_ADMIN'),
  requireBudgetReadAccess,
  async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthRequest).user!;
  const { budget_id, status, tenant_id } = req.query;

  let query = supabaseAdmin
    .from('expense')
    .select('*, budget(category, fiscal_year), program(title)');

  if (user.role !== 'SUPER_ADMIN') {
    if (!user.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 403);
      return;
    }
    query = query.eq('tenant_id', user.tenant_id);
  } else if (tenant_id && typeof tenant_id === 'string') {
    query = query.eq('tenant_id', tenant_id);
  }

  if (budget_id && typeof budget_id === 'string') {
    query = query.eq('budget_id', budget_id);
  }

  if (status && typeof status === 'string') {
    query = query.eq('status', status);
  }

  const { data: expenses, error } = await query.order('created_at', { ascending: false });

  if (error) {
    sendError(res, `Failed to retrieve expenses: ${error.message}`, 500);
    return;
  }

  sendSuccess(res, expenses, 'Expenses retrieved successfully.');
  }
);

router.post(
  '/expense',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'), requireExpenseRecorder,
  async (req: Request, res: Response): Promise<void> => {
    const parseResult = RecordExpenseSchema.safeParse(req.body);
    if (!parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
      return;
    }

    const user = (req as AuthRequest).user!;
    const {
      budget_id,
      program_id,
      title,
      description,
      gross_amount,
      tax_type,
      tax_rate: userTaxRate,
      receipt_url,
      expense_date,
    } = parseResult.data;

    const { data: budget, error: budgetError } = await supabaseAdmin
      .from('budget')
      .select('*')
      .eq('id', budget_id)
      .single();

    if (budgetError || !budget) {
      sendError(res, 'Target budget allocation not found.', 404);
      return;
    }

    if (!canAccessTenant(user, budget.tenant_id)) {
      sendError(res, 'Forbidden: You cannot charge expenses to another Barangay budget.', 403);
      return;
    }

    if (program_id) {
      const { data: program, error: programError } = await supabaseAdmin
        .from('program')
        .select('id, title')
        .eq('id', program_id)
        .eq('tenant_id', budget.tenant_id)
        .maybeSingle();
      if (programError) {
        sendError(res, `Failed to verify target program: ${programError.message}`, 500);
        return;
      }
      if (!program) {
        sendError(res, 'The selected program does not belong to this Barangay.', 422);
        return;
      }
      budget.program_title = program.title;
    }

    const remainingAmount = Number(budget.remaining_amount);
    const previousSpendResult = await getApprovedGrossSpend(budget_id);
    if (previousSpendResult.error) {
      sendError(res, `Failed to calculate existing budget expenses: ${previousSpendResult.error}`, 500);
      return;
    }
    const previousSpent = previousSpendResult.total;

    let effectiveTaxRate = 0;
    let taxAmount = 0;
    let netAmount = 0;

    switch (tax_type) {
      case 'VAT':
        effectiveTaxRate = userTaxRate !== undefined ? userTaxRate : 12.0;
        netAmount = round2(gross_amount / (1 + effectiveTaxRate / 100));
        taxAmount = round2(gross_amount - netAmount);
        break;

      case 'NON_VAT':
        effectiveTaxRate = userTaxRate !== undefined ? userTaxRate : 3.0;
        taxAmount = round2(gross_amount * (effectiveTaxRate / 100));
        netAmount = round2(gross_amount - taxAmount);
        break;

      case 'EXEMPT':
        effectiveTaxRate = 0.0;
        taxAmount = 0.0;
        netAmount = gross_amount;
        break;
    }

    const { data: newExpense, error: expenseError } = await supabaseAdmin
      .from('expense')
      .insert([
        {
          tenant_id: budget.tenant_id,
          budget_id,
          program_id: program_id || null,
          title,
          description: description || null,
          gross_amount,
          tax_type,
          tax_rate: effectiveTaxRate,
          tax_amount: taxAmount,
          net_amount: netAmount,
          receipt_url: receipt_url || null,
          expense_date: expense_date || new Date().toISOString().split('T')[0],
          status: 'approved',
          created_by: user.id,
        },
      ])
      .select()
      .single();

    if (expenseError) {
      sendError(res, `Failed to record expense: ${expenseError.message}`, 500);
      return;
    }

    const updatedRemaining = round2(remainingAmount - gross_amount);
    const { error: balanceError } = await supabaseAdmin
      .from('budget')
      .update({
        remaining_amount: updatedRemaining,
        updated_at: new Date().toISOString(),
      })
      .eq('id', budget_id)
      .select('id')
      .single();

    if (balanceError) {
      const { error: cleanupError } = await supabaseAdmin
        .from('expense')
        .delete()
        .eq('id', newExpense.id);

      if (cleanupError) {
        sendError(
          res,
          `Failed to update budget balance: ${balanceError.message}. Expense ${newExpense.id} could not be removed: ${cleanupError.message}`,
          500
        );
        return;
      }

      sendError(res, `Failed to update budget balance: ${balanceError.message}. The expense record was removed.`, 500);
      return;
    }

    let notificationWarning: string | undefined;
    const currentSpendResult = await getApprovedGrossSpend(budget_id);
    if (currentSpendResult.error) {
      notificationWarning = `Expense was saved, but Super Admin budget alert calculation failed: ${currentSpendResult.error}`;
      console.error('[BUDGET EXCEEDED ALERT] Failed to calculate total spending:', currentSpendResult.error);
    } else {
      const totalSpent = currentSpendResult.total;
      const allocatedAmount = Number(budget.allocated_amount || 0);
      if (previousSpent <= allocatedAmount && totalSpent > allocatedAmount) {
        const targetProgramId = program_id || budget.program_id;
        let programName = budget.program_title || budget.category || 'Program budget';
        let alertError: string | null = null;
        if (targetProgramId && !budget.program_title) {
          const { data: linkedProgram, error: linkedProgramError } = await supabaseAdmin
            .from('program')
            .select('title')
            .eq('id', targetProgramId)
            .eq('tenant_id', budget.tenant_id)
            .maybeSingle();
          if (linkedProgramError) {
            console.error('[BUDGET EXCEEDED ALERT] Failed to load program name:', linkedProgramError);
          }
          if (linkedProgram?.title) programName = linkedProgram.title;
        }

        const { data: barangay, error: barangayError } = await supabaseAdmin
          .from('barangay')
          .select('name')
          .eq('id', budget.tenant_id)
          .maybeSingle();
        if (barangayError) {
          console.error('[BUDGET EXCEEDED ALERT] Failed to load Barangay name:', barangayError);
        }

        const { data: superAdmins, error: superAdminsError } = await supabaseAdmin
          .from('users')
          .select('id')
          .eq('role_id', 1)
          .eq('status', 'active');
        if (superAdminsError) alertError = `Failed to load Super Admin recipients: ${superAdminsError.message}`;

        if (!alertError && superAdmins?.length) {
          const currency = (amount: number) => `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          const message = `Budget Exceeded Alert: Barangay ${barangay?.name || 'Unknown'} has exceeded the budget for ${programName}. Allocated: ${currency(allocatedAmount)}, Spent: ${currency(totalSpent)}.`;
          const { error: notificationError } = await supabaseAdmin
            .from('notifications')
            .insert(superAdmins.map(superAdmin => ({
              tenant_id: budget.tenant_id,
              user_id: superAdmin.id,
              notification_type: 'BUDGET_EXCEEDED',
              title: 'URGENT: Budget Exceeded Alert',
              message,
              link: '/budget',
              is_read: false,
            })));
          if (notificationError) alertError = `Failed to create Super Admin budget alerts: ${notificationError.message}`;
        } else if (!alertError && !superAdmins?.length) {
          alertError = 'No active Super Admin accounts were found to receive the budget alert.';
        }

        if (alertError) {
          notificationWarning = `Expense was saved, but the Super Admin budget alert could not be delivered. ${alertError}`;
          console.error('[BUDGET EXCEEDED ALERT]', alertError, {
            tenantId: budget.tenant_id,
            budgetId: budget_id,
            programId: targetProgramId || null,
            allocatedAmount,
            totalSpent,
          });
        }
      }
    }

    await recordAuditLog({
      tenantId: budget.tenant_id,
      userId: user.id,
      action: 'RECORD_EXPENSE',
      entityName: 'expense',
      entityId: newExpense.id,
      details: {
        title,
        gross_amount,
        tax_type,
        tax_amount: taxAmount,
        net_amount: netAmount,
        budget_category: budget.category,
        remaining_budget: updatedRemaining,
      },
      ipAddress: req.ip || null,
    });

    sendCreated(
      res,
      {
        expense: newExpense,
        fiscal_breakdown: {
          gross_amount,
          tax_type,
          tax_rate: `${effectiveTaxRate}%`,
          tax_amount: taxAmount,
          net_amount: netAmount,
        },
        budget_update: {
          category: budget.category,
          previous_remaining: remainingAmount,
          new_remaining: updatedRemaining,
        },
        ...(notificationWarning ? { notification_warning: notificationWarning } : {}),
      },
      notificationWarning
        ? `Expense recorded successfully with ${tax_type} breakdown. ${notificationWarning}`
        : `Expense of ₱${gross_amount.toLocaleString()} recorded successfully with ${tax_type} breakdown.`
    );
  }
);

router.put(
  '/expense/:id',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  requireTreasurerOnly,
  async (req: Request, res: Response): Promise<void> => {
    const idResult = z.string().uuid().safeParse(req.params.id);
    const parseResult = RecordExpenseSchema.safeParse(req.body);
    if (!idResult.success || !parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.success ? undefined : parseResult.error.flatten().fieldErrors);
      return;
    }

    const user = (req as AuthRequest).user!;
    const { data: existingExpense, error: existingExpenseError } = await supabaseAdmin
      .from('expense')
      .select('*')
      .eq('id', idResult.data)
      .single();
    if (existingExpenseError || !existingExpense) {
      sendError(res, 'Expense not found.', 404);
      return;
    }
    if (!canAccessTenant(user, existingExpense.tenant_id)) {
      sendError(res, 'Forbidden: You cannot update another Barangay expense.', 403);
      return;
    }

    const { budget_id, program_id, title, description, gross_amount, tax_type, tax_rate: userTaxRate, receipt_url, expense_date } = parseResult.data;
    const { data: targetBudget, error: targetBudgetError } = await supabaseAdmin
      .from('budget')
      .select('*')
      .eq('id', budget_id)
      .single();
    if (targetBudgetError || !targetBudget) {
      sendError(res, 'Target budget allocation not found.', 404);
      return;
    }
    if (targetBudget.tenant_id !== existingExpense.tenant_id || !canAccessTenant(user, targetBudget.tenant_id)) {
      sendError(res, 'Forbidden: Expense allocations must remain within the same Barangay.', 403);
      return;
    }

    if (program_id) {
      const { data: program, error: programError } = await supabaseAdmin
        .from('program')
        .select('id, tenant_id')
        .eq('id', program_id)
        .maybeSingle();
      if (programError) {
        sendError(res, `Failed to verify target program: ${programError.message}`, 500);
        return;
      }
      if (!program || program.tenant_id !== existingExpense.tenant_id) {
        sendError(res, 'The selected program does not belong to this Barangay.', 422);
        return;
      }
    }

    const oldGrossAmount = Number(existingExpense.gross_amount || 0);
    const targetRemaining = Number(targetBudget.remaining_amount || 0);
    const availableAmount = targetBudget.id === existingExpense.budget_id
      ? targetRemaining + oldGrossAmount
      : targetRemaining;
    if (gross_amount > availableAmount) {
      sendError(res, `Budget Overrun: Expense amount (₱${gross_amount.toLocaleString()}) exceeds the remaining balance (₱${availableAmount.toLocaleString()}) for "${targetBudget.category}".`, 422);
      return;
    }

    let effectiveTaxRate = 0;
    let taxAmount = 0;
    let netAmount = gross_amount;
    switch (tax_type) {
      case 'VAT':
        effectiveTaxRate = userTaxRate !== undefined ? userTaxRate : 12.0;
        netAmount = round2(gross_amount / (1 + effectiveTaxRate / 100));
        taxAmount = round2(gross_amount - netAmount);
        break;
      case 'NON_VAT':
        effectiveTaxRate = userTaxRate !== undefined ? userTaxRate : 3.0;
        taxAmount = round2(gross_amount * (effectiveTaxRate / 100));
        netAmount = round2(gross_amount - taxAmount);
        break;
      case 'EXEMPT':
        effectiveTaxRate = 0;
        break;
    }

    const { data: updatedExpense, error: updateError } = await supabaseAdmin
      .from('expense')
      .update({
        tenant_id: targetBudget.tenant_id,
        budget_id,
        program_id: program_id || (budget_id === existingExpense.budget_id ? existingExpense.program_id : null),
        title,
        description: description || null,
        gross_amount,
        tax_type,
        tax_rate: effectiveTaxRate,
        tax_amount: taxAmount,
        net_amount: netAmount,
        receipt_url: receipt_url || existingExpense.receipt_url || null,
        expense_date: expense_date || existingExpense.expense_date || new Date().toISOString().split('T')[0],
      })
      .eq('id', existingExpense.id)
      .select()
      .single();
    if (updateError || !updatedExpense) {
      sendError(res, `Failed to update expense: ${updateError?.message || 'No expense was returned.'}`, 500);
      return;
    }

    const budgetIds = [...new Set([existingExpense.budget_id, budget_id])];
    for (const budgetId of budgetIds) {
      const { data: linkedBudget, error: linkedBudgetError } = await supabaseAdmin
        .from('budget')
        .select('id, tenant_id, allocated_amount')
        .eq('id', budgetId)
        .single();
      if (linkedBudgetError || !linkedBudget) {
        sendError(res, `Expense was updated, but its budget balance could not be refreshed: ${linkedBudgetError?.message || 'Budget not found.'}`, 500);
        return;
      }
      const { data: linkedExpenses, error: linkedExpensesError } = await supabaseAdmin
        .from('expense')
        .select('gross_amount')
        .eq('budget_id', budgetId);
      if (linkedExpensesError) {
        sendError(res, `Expense was updated, but its budget expenses could not be recalculated: ${linkedExpensesError.message}`, 500);
        return;
      }
      const totalSpent = (linkedExpenses || []).reduce((sum, expense) => sum + Number(expense.gross_amount || 0), 0);
      const { error: balanceError } = await supabaseAdmin
        .from('budget')
        .update({
          remaining_amount: round2(Number(linkedBudget.allocated_amount) - totalSpent),
          updated_at: new Date().toISOString(),
        })
        .eq('id', budgetId);
      if (balanceError) {
        sendError(res, `Expense was updated, but its budget balance could not be saved: ${balanceError.message}`, 500);
        return;
      }
    }

    await recordAuditLog({
      tenantId: existingExpense.tenant_id,
      userId: user.id,
      action: 'UPDATE_EXPENSE',
      entityName: 'expense',
      entityId: existingExpense.id,
      details: {
        previous_gross_amount: oldGrossAmount,
        gross_amount,
        previous_budget_id: existingExpense.budget_id,
        budget_id,
        tax_type,
      },
      ipAddress: req.ip || null,
    });

    sendSuccess(res, updatedExpense, 'Expense updated successfully.');
  }
);

router.delete(
  '/expense/:id',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  requireTreasurerOnly,
  async (req: Request, res: Response): Promise<void> => {
    const idResult = z.string().uuid().safeParse(req.params.id);
    if (!idResult.success) {
      sendError(res, 'A valid expense ID is required.', 400);
      return;
    }

    const user = (req as AuthRequest).user!;
    const { data: expense, error: expenseLookupError } = await supabaseAdmin
      .from('expense')
      .select('*')
      .eq('id', idResult.data)
      .single();
    if (expenseLookupError || !expense) {
      sendError(res, 'Expense not found.', 404);
      return;
    }
    if (!canAccessTenant(user, expense.tenant_id)) {
      sendError(res, 'Forbidden: You cannot delete another Barangay expense.', 403);
      return;
    }

    const { error: deleteError } = await supabaseAdmin
      .from('expense')
      .delete()
      .eq('id', expense.id);
    if (deleteError) {
      sendError(res, `Failed to delete expense: ${deleteError.message}`, 500);
      return;
    }

    const { data: budget, error: budgetError } = await supabaseAdmin
      .from('budget')
      .select('id, allocated_amount')
      .eq('id', expense.budget_id)
      .single();
    if (budgetError || !budget) {
      sendError(res, `Expense was deleted, but its budget balance could not be refreshed: ${budgetError?.message || 'Budget not found.'}`, 500);
      return;
    }
    const { data: remainingExpenses, error: remainingExpensesError } = await supabaseAdmin
      .from('expense')
      .select('gross_amount')
      .eq('budget_id', expense.budget_id);
    if (remainingExpensesError) {
      sendError(res, `Expense was deleted, but its budget expenses could not be recalculated: ${remainingExpensesError.message}`, 500);
      return;
    }
    const totalSpent = (remainingExpenses || []).reduce((sum, row) => sum + Number(row.gross_amount || 0), 0);
    const { error: balanceError } = await supabaseAdmin
      .from('budget')
      .update({
        remaining_amount: round2(Number(budget.allocated_amount) - totalSpent),
        updated_at: new Date().toISOString(),
      })
      .eq('id', budget.id);
    if (balanceError) {
      sendError(res, `Expense was deleted, but its budget balance could not be saved: ${balanceError.message}`, 500);
      return;
    }

    await recordAuditLog({
      tenantId: expense.tenant_id,
      userId: user.id,
      action: 'DELETE_EXPENSE',
      entityName: 'expense',
      entityId: expense.id,
      details: { title: expense.title, gross_amount: Number(expense.gross_amount), budget_id: expense.budget_id },
      ipAddress: req.ip || null,
    });

    sendSuccess(res, { id: expense.id }, 'Expense deleted successfully.');
  }
);

export default router;
