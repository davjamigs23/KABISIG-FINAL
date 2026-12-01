import express from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { supabaseAdmin, recordAuditLog } from '../services/supabase.service.js';
import { sendSuccess, sendCreated, sendError } from '../utils/response.js';
import { authenticateUser, requireRoles, optionalAuthenticateUser } from '../middleware/auth.js';
import type { AuthRequest } from '../types/database.types.js';

const router = express.Router();

function round2(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

const UpdateBarangaySchema = z.object({
  chairperson: z.string().optional(),
  chairperson_email: z.string().email().optional().or(z.literal('')),
  chairpersonEmail: z.string().email().optional().or(z.literal('')),
  contact: z.string().optional(),
  youth_population: z.number().int().min(0).optional(),
  youthPopulation: z.number().int().min(0).optional(),
  allocated_budget: z.number().min(0).optional(),
  allocatedBudget: z.number().min(0).optional(),
  totalBudget: z.number().min(0).optional(),
  status: z.enum(['Active', 'Inactive']).optional(),
  logo_url: z.string().optional().or(z.literal('')),
  logo: z.string().optional().or(z.literal('')),
  active_fiscal_year: z.number().int().optional(),
});

const AssignChairpersonSchema = z.object({
  full_name: z.string().min(2, 'Chairperson full name is required'),
  email: z.string().email('Valid chairperson email is required'),
  phone: z.string().optional(),
});

const DEFAULT_BARANGAY_LOGOS: Record<string, string> = {
  'Bagumbayan Norte': '/logos/bagumbayannorte_logo.png',
  'Bagumbayan Sur': '/logos/bagumbayansur_logo.png',
  'Calauag': '/logos/calauag_logo.png',
  'Carolina': '/logos/carolina_logo.png',
  'Dayangdang': '/logos/dayangdang_logo.png',
  'Liboton': '/logos/liboton_logo.png',
  'Pacol': '/logos/pacol_logo.png',
  'Panicuason': '/logos/panicuason_logo.png',
  'Peñafrancia': '/logos/penafrancia_logo.png',
  'San Felipe': '/logos/sanfelipe_logo.png',
  'Santa Cruz': '/logos/stacruz_logo.png',
  'Abella': '/logos/abella_logo.PNG',
  'Balatas': '/logos/balatas_logo.png',
  'Cararayan': '/logos/cararayan_logo.png',
  'Concepcion Grande': '/logos/grande_logo.png',
  'Concepcion Pequeña': '/logos/pequena_logo.png',
  'Del Rosario': '/logos/delrosario_logo.png',
  'Dinaga': '/logos/dinaga_logo.png',
  'Igualdad Interior': '/logos/igualidad_logo.png',
  'Lerma': '/logos/lerma_logo.png',
  'Mabolo': '/logos/mabolo_logo.png',
  'Sabang': '/logos/sabang_logo.png',
  'San Francisco': '/logos/sanfrancisco_logo.png',
  'San Isidro': '/logos/sanisidiro_logo.png',
  'Tabuco': '/logos/tabuco_logo.png',
  'Tinago': '/logos/tinago_logo.png',
  'Triangulo': '/logos/triangulo_logo.png',
};

import fs from 'fs';
import path from 'path';

const LOGOS_FILE = path.resolve(process.cwd(), 'data', 'custom_logos.json');

function getCustomLogos(): Record<string, string> {
  try {
    if (fs.existsSync(LOGOS_FILE)) {
      return JSON.parse(fs.readFileSync(LOGOS_FILE, 'utf-8'));
    }
  } catch (err) {
    console.warn('Error reading custom logos:', err);
  }
  return {};
}

function saveCustomLogo(idOrName: string, logoUrl: string) {
  try {
    const logos = getCustomLogos();
    fs.mkdirSync(path.dirname(LOGOS_FILE), { recursive: true });
    if (logoUrl.trim()) {
      logos[idOrName] = logoUrl;
    } else {
      delete logos[idOrName];
    }
    fs.writeFileSync(LOGOS_FILE, JSON.stringify(logos, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Error saving custom logo:', err);
  }
}

function resolveBarangayLogo(id: string, name: string, databaseLogo?: string | null): string {
  const custom = getCustomLogos();
  return databaseLogo || custom[id] || custom[name] || DEFAULT_BARANGAY_LOGOS[name] || '';
}

// Chairperson email/phone are only returned to the owning barangay and city-level roles.
const CONTACT_VISIBLE_ROLES = ['SUPER_ADMIN', 'FEDERATION_OBSERVER', 'LGU_AUDITOR'];
function canSeeBarangayContacts(req: Request, barangayId: string): boolean {
  const viewer = (req as unknown as { user?: { role?: string; tenant_id?: string | null } }).user;
  if (!viewer) return false;
  if (viewer.role && CONTACT_VISIBLE_ROLES.includes(viewer.role)) return true;
  return Boolean(viewer.tenant_id) && viewer.tenant_id === barangayId;
}
function canViewSignatorySex(req: Request, barangayId: string): boolean {
  const viewer = (req as unknown as { user?: { role?: string; tenant_id?: string | null } }).user;
  return Boolean(
    viewer
    && (
      viewer.role === 'SUPER_ADMIN'
      || (['BARANGAY_ADMIN', 'SK_OFFICIAL'].includes(viewer.role || '') && viewer.tenant_id === barangayId)
    )
  );
}
// GET /api/barangays - Public/Authenticated: List all 27 Naga City permanently seeded barangays
router.get('/', optionalAuthenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const viewer = (req as AuthRequest).user;
    const tenantScopedViewer = Boolean(viewer && [2, 3].includes(Number(viewer.role_id)));
    if (tenantScopedViewer && !viewer?.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 403);
      return;
    }

    let barangaysQuery = supabaseAdmin
      .from('barangay')
      .select('*')
      .order('name', { ascending: true });
    if (tenantScopedViewer) {
      barangaysQuery = barangaysQuery.eq('id', viewer!.tenant_id!);
    }
    const { data: barangays, error: bgyError } = await barangaysQuery;

    if (bgyError) {
      sendError(res, `Failed to load barangays: ${bgyError.message}`, 500);
      return;
    }

    let activeChairsQuery = supabaseAdmin
      .from('users')
      .select('tenant_id')
      .eq('role_id', 2)
      .eq('status', 'active')
      .eq('setup_completed', true);
    if (tenantScopedViewer) {
      activeChairsQuery = activeChairsQuery.eq('tenant_id', viewer!.tenant_id!);
    }
    const { data: activeChairs, error: activeChairsError } = await activeChairsQuery;
    if (activeChairsError) {
      sendError(res, `Failed to load active chairpersons: ${activeChairsError.message}`, 500);
      return;
    }

    const activeChairTenantIds = new Set<string>();
    activeChairs?.forEach(chair => {
      if (chair.tenant_id) activeChairTenantIds.add(chair.tenant_id);
    });

    const superAdminIncludesPending = viewer?.role === 'SUPER_ADMIN';
    let officialsQuery = supabaseAdmin
      .from('users')
      .select('id, tenant_id, role_id, full_name, email, status, setup_completed')
      .in('role_id', [2, 3]);
    if (superAdminIncludesPending) {
      officialsQuery = officialsQuery.in('status', ['active', 'pending', 'pending_invite']);
    } else {
      officialsQuery = officialsQuery.eq('status', 'active').eq('setup_completed', true);
    }
    if (tenantScopedViewer) {
      officialsQuery = officialsQuery.eq('tenant_id', viewer!.tenant_id!);
    }
    const { data: allUsers, error: usersError } = await officialsQuery;
    if (usersError) {
      sendError(res, `Failed to load chairpersons: ${usersError.message}`, 500);
      return;
    }

    const officialUserIds = (allUsers || []).map((official) => official.id);
    const profileSexByUserId = new Map<string, string | null>();
    if (officialUserIds.length > 0) {
      let profilesQuery = supabaseAdmin
        .from('resident_profile')
        .select('user_id, sex')
        .in('user_id', officialUserIds);
      if (tenantScopedViewer) {
        profilesQuery = profilesQuery.eq('tenant_id', viewer!.tenant_id!);
      }
      const { data: profiles, error: profilesError } = await profilesQuery;
      if (profilesError) {
        sendError(res, `Failed to load official profile details: ${profilesError.message}`, 500);
        return;
      }
      profiles?.forEach((profile) => profileSexByUserId.set(profile.user_id, profile.sex));
    }

    const chairMap = new Map<string, {
      id: string;
      full_name: string | null;
      email: string | null;
      role_id: number;
      status: string | null;
      is_pending: boolean;
      setup_completed: boolean | null;
      sex: string | null;
    }>();
    allUsers?.forEach((c) => {
      if (Number(c.role_id) === 2 && c.tenant_id) {
        const existingChairperson = chairMap.get(c.tenant_id);
        if (existingChairperson && (existingChairperson.status === 'active' || c.status !== 'active')) {
          return;
        }
        chairMap.set(c.tenant_id, {
          id: c.id,
          full_name: c.full_name,
          email: c.email,
          role_id: Number(c.role_id),
          status: c.status,
          is_pending: c.status === 'pending' || c.status === 'pending_invite' || c.setup_completed !== true,
          setup_completed: typeof c.setup_completed === 'boolean' ? c.setup_completed : null,
          sex: profileSexByUserId.get(c.id) || null,
        });
      }
    });

    let programsQuery = supabaseAdmin
      .from('program')
      .select('tenant_id, status');
    if (tenantScopedViewer) {
      programsQuery = programsQuery.eq('tenant_id', viewer!.tenant_id!);
    }
    const { data: programs } = await programsQuery;

    const progCountMap = new Map<string, number>();
    programs?.forEach((p) => {
      if (p.status === 'ongoing' || p.status === 'upcoming') {
        progCountMap.set(p.tenant_id, (progCountMap.get(p.tenant_id) || 0) + 1);
      }
    });

    let youthUsersQuery = supabaseAdmin
      .from('users')
      .select('tenant_id')
      .eq('role_id', 4)
      .eq('status', 'active');
    if (tenantScopedViewer) {
      youthUsersQuery = youthUsersQuery.eq('tenant_id', viewer!.tenant_id!);
    }
    const { data: youthUsers, error: youthUsersError } = await youthUsersQuery;

    const youthCountMap = new Map<string, number>();
    youthUsers?.forEach((u) => {
      if (u.tenant_id) youthCountMap.set(u.tenant_id, (youthCountMap.get(u.tenant_id) || 0) + 1);
    });
    if (youthUsersError) {
      sendError(res, `Failed to load barangay youth counts: ${youthUsersError.message}`, 500);
      return;
    }

    const currentYear = new Date().getFullYear();
    let budgetsQuery = supabaseAdmin
      .from('budget')
      .select('id, tenant_id, allocated_amount')
      .eq('fiscal_year', currentYear);
    if (tenantScopedViewer) {
      budgetsQuery = budgetsQuery.eq('tenant_id', viewer!.tenant_id!);
    }
    const { data: budgets, error: budgetsError } = await budgetsQuery;
    if (budgetsError) {
      sendError(res, `Failed to load barangay budgets: ${budgetsError.message}`, 500);
      return;
    }

    const budgetMap = new Map<string, { allocated: number; spent: number }>();
    budgets?.forEach((b) => {
      if (b.tenant_id) {
        const allocated = Number(b.allocated_amount) || 0;
        const current = budgetMap.get(b.tenant_id) || { allocated: 0, spent: 0 };
        budgetMap.set(b.tenant_id, { ...current, allocated: current.allocated + allocated });
      }
    });

    const expensePageSize = 1000;
    for (let offset = 0; ; offset += expensePageSize) {
      let expensesQuery = supabaseAdmin
        .from('expense')
        .select('tenant_id, net_amount')
        .eq('status', 'approved')
        .order('id', { ascending: true })
        .range(offset, offset + expensePageSize - 1);
      if (tenantScopedViewer) {
        expensesQuery = expensesQuery.eq('tenant_id', viewer!.tenant_id!);
      }
      const { data: expenses, error: expensesError } = await expensesQuery;
      if (expensesError) {
        sendError(res, `Failed to load barangay expenditures: ${expensesError.message}`, 500);
        return;
      }

      for (const expense of expenses || []) {
        if (!expense.tenant_id) continue;
        const current = budgetMap.get(expense.tenant_id) || { allocated: 0, spent: 0 };
        budgetMap.set(expense.tenant_id, {
          ...current,
          spent: current.spent + (Number(expense.net_amount) || 0),
        });
      }
      if (!expenses || expenses.length < expensePageSize) break;
    }

    const enrichedBarangays = barangays.map((b: any) => {
      const chairpersonUser = chairMap.get(b.id) || null;
      const canViewChairpersonContacts = canSeeBarangayContacts(req, b.id);
      const visibleChairpersonUser = chairpersonUser
        ? {
            id: chairpersonUser.id,
            full_name: chairpersonUser.full_name,
            role_id: chairpersonUser.role_id,
            setup_completed: chairpersonUser.setup_completed,
            status: chairpersonUser.status,
            is_pending: chairpersonUser.is_pending,
            ...(canViewChairpersonContacts
              ? {
                  email: chairpersonUser.email,
                }
              : {}),
            ...(canViewSignatorySex(req, b.id) ? { sex: chairpersonUser.sex } : {}),
          }
        : null;
      const budget = budgetMap.get(b.id) || { allocated: 0, spent: 0 };
      
      return {
        id: b.id,
        name: b.name,
        city: b.city,
        district: b.district,
        skDistrict: b.sk_district ?? null,
        chairperson: chairpersonUser?.full_name || 'Unassigned',
        chairpersonUser: visibleChairpersonUser,
        has_chairperson: Boolean(chairpersonUser),
        is_registration_open: activeChairTenantIds.has(b.id),
        chairpersonEmail: canViewChairpersonContacts ? (chairpersonUser?.email || '') : '',
        contact: '',
        youthPopulation: youthCountMap.get(b.id) || 0,
        youthPopulationAvailable: !youthUsersError,
        activePrograms: progCountMap.get(b.id) || 0,
        totalBudget: Number(b.allocated_budget) || 0,
        allocated_budget: Number(b.allocated_budget) || 0,
        allocatedBudget: budget.allocated,
        spentBudget: budget.spent,
        status: b.status || 'Unknown',
        logo: resolveBarangayLogo(b.id, b.name, b.logo_url),
        logo_url: resolveBarangayLogo(b.id, b.name, b.logo_url),
        dateCreated: b.created_at || '',
      };
    });

    enrichedBarangays.sort((a, b) => a.name.localeCompare(b.name));
    sendSuccess(res, enrichedBarangays, 'Barangays retrieved successfully.');
  } catch (err: any) {
    sendError(res, err.message || 'Error fetching barangays', 500);
  }
});

// GET /api/barangays/:id - Get specific barangay details
router.get('/:id', optionalAuthenticateUser, async (req: Request, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const viewer = (req as AuthRequest).user;
  if (viewer && [2, 3].includes(Number(viewer.role_id)) && viewer.tenant_id !== id) {
    sendError(res, 'You can only view your assigned Barangay.', 403);
    return;
  }

  const { data: barangay, error } = await supabaseAdmin
    .from('barangay')
    .select('id, name, city, district, sk_district, allocated_budget, active_fiscal_year, logo_url, created_at, status')
    .eq('id', id)
    .single();

  if (error || !barangay) {
    sendError(res, 'Barangay not found.', 404);
    return;
  }

  // Fetch Chairperson
  let chairQuery = supabaseAdmin
    .from('users')
    .select('id, full_name, email, phone, status, setup_completed')
    .eq('tenant_id', id)
    .eq('role_id', 2);
  if (viewer?.role === 'SUPER_ADMIN') {
    chairQuery = chairQuery.in('status', ['active', 'pending', 'pending_invite']);
  } else {
    chairQuery = chairQuery.eq('status', 'active').eq('setup_completed', true);
  }
  const { data: chair } = await chairQuery.maybeSingle();

  sendSuccess(res, {
    ...barangay,
    chairperson: chair?.full_name || 'Unassigned',
    chairpersonUser: chair ? {
      id: chair.id,
      full_name: chair.full_name,
      status: chair.status,
      setup_completed: chair.setup_completed,
    } : null,
    chairpersonEmail: canSeeBarangayContacts(req, barangay.id) ? (chair?.email || '') : '',
    contact: canSeeBarangayContacts(req, barangay.id) ? (chair?.phone || '') : '',
    logo: resolveBarangayLogo(barangay.id, barangay.name, barangay.logo_url),
    logo_url: resolveBarangayLogo(barangay.id, barangay.name, barangay.logo_url),
  }, 'Barangay details retrieved.');
});

// PATCH /api/barangays/:id - Super Admin: Initialize/Configure/Adjust barangay settings
router.patch(
  '/:id',
  authenticateUser,
  requireRoles('SUPER_ADMIN', 'BARANGAY_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params.id);
    const admin = (req as AuthRequest).user!;
    if (admin.role_id === 2 && admin.tenant_id !== id) {
      sendError(res, 'Forbidden. You can only update your own Barangay settings.', 403);
      return;
    }


    const parseResult = UpdateBarangaySchema.safeParse(req.body);
    if (!parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
      return;
    }

    const { data: existingBgy, error: fetchErr } = await supabaseAdmin
      .from('barangay')
      .select('id, name, logo_url')
      .eq('id', id)
      .single();

    if (fetchErr || !existingBgy) {
      sendError(res, 'Barangay not found.', 404);
      return;
    }

    const updates = parseResult.data;
    const allocatedBudget = updates.allocated_budget ?? updates.allocatedBudget ?? updates.totalBudget;
    const chairName = updates.chairperson;
    const chairEmail = updates.chairperson_email || updates.chairpersonEmail;
    const phone = updates.contact;
    if (
      admin.role_id === 1
      && (allocatedBudget !== undefined || updates.active_fiscal_year !== undefined)
    ) {
      sendError(res, 'Only the Barangay Chairperson can set the total budget or fiscal year.', 403);
      return;
    }
    if (
      admin.role_id === 2
      && chairEmail?.trim()
      && chairEmail.trim().toLowerCase() !== (admin.email || '').trim().toLowerCase()
    ) {
      sendError(res, 'Only the Super Admin can assign or change the Chairperson.', 403);
      return;
    }

    let resolvedChairEmail = chairEmail && chairEmail.trim() ? chairEmail.trim().toLowerCase() : null;
    if (resolvedChairEmail) {
      const { data: existingOfficial, error: existingOfficialError } = await supabaseAdmin
        .from('users')
        .select('id, email, role_id, status, tenant_id')
        .eq('email', resolvedChairEmail)
        .in('role_id', [2, 3])
        .in('status', ['active', 'pending', 'pending_invite'])
        .maybeSingle();

      if (existingOfficialError) {
        sendError(res, `Failed to inspect existing user record: ${existingOfficialError.message}`, 500);
        return;
      }

      if (existingOfficial && existingOfficial.tenant_id !== id) {
        sendError(
          res,
          `This email is already assigned or pending in another Barangay (${existingOfficial.tenant_id}). Please use a different email.`,
          400
        );
        return;
      }
    }

    // 1. If allocating budget, upsert into budget table for current year
    if (typeof allocatedBudget === 'number' && allocatedBudget >= 0) {
      const requestedYear = updates.active_fiscal_year || new Date().getFullYear();
      const { data: currentBudget, error: budgetFetchError } = await supabaseAdmin
        .from('budget')
        .select('id, allocated_amount, remaining_amount')
        .eq('tenant_id', id)
        .eq('fiscal_year', requestedYear)
        .eq('category', 'General Youth Development Fund')
        .maybeSingle();

      if (budgetFetchError) {
        sendError(res, `Failed to retrieve the current budget allocation: ${budgetFetchError.message}`, 500);
        return;
      }

      const previouslySpent = currentBudget
        ? round2(Number(currentBudget.allocated_amount) - Number(currentBudget.remaining_amount))
        : 0;
      if (allocatedBudget < previouslySpent) {
        sendError(
          res,
          `The new allocation cannot be lower than the ₱${previouslySpent.toLocaleString()} already spent.`,
          422,
          { allocated_budget: allocatedBudget, already_spent: previouslySpent }
        );
        return;
      }

      const budgetValues = {
        allocated_amount: allocatedBudget,
        remaining_amount: round2(allocatedBudget - previouslySpent),
        description: `Annual budget allocation configured by the SK Chairperson for Brgy. ${existingBgy.name}`,
        updated_at: new Date().toISOString(),
      };
      const budgetWrite = currentBudget
        ? await supabaseAdmin.from('budget').update(budgetValues).eq('id', currentBudget.id)
        : await supabaseAdmin.from('budget').insert({
            tenant_id: id,
            fiscal_year: requestedYear,
            category: 'General Youth Development Fund',
            ...budgetValues,
          });

      if (budgetWrite.error) {
        sendError(res, `Failed to save the budget allocation: ${budgetWrite.error.message}`, 500);
        return;
      }
    }

    // 2. Chairperson assignment and resolution
    let resolvedChairName = chairName && chairName.trim() && chairName !== 'Unassigned' ? chairName.trim() : null;

    if (resolvedChairEmail) {
      const { data: existingUser, error: existingUserError } = await supabaseAdmin
        .from('users')
        .select('id, email, full_name, tenant_id')
        .eq('email', resolvedChairEmail)
        .maybeSingle();

      if (existingUserError) {
        sendError(res, `Failed to inspect existing user record: ${existingUserError.message}`, 500);
        return;
      }

      if (existingUser) {
        resolvedChairName = resolvedChairName || existingUser.full_name || 'Hon. SK Chairperson';

        // Unassign any other previous chairperson for this barangay
        await supabaseAdmin
          .from('users')
          .update({ role_id: 4, updated_at: new Date().toISOString() })
          .eq('tenant_id', id)
          .eq('role_id', 2)
          .neq('id', existingUser.id);

        await supabaseAdmin
          .from('users')
          .update({
            full_name: resolvedChairName,
            tenant_id: id,
            role_id: 2, // BARANGAY_ADMIN
            status: 'active',
            approved_by: admin.id,
            phone: phone || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingUser.id);
      } else {
        resolvedChairName = resolvedChairName || 'Hon. SK Chairperson';
        const secureTempPassword = `KabisigChairperson${new Date().getFullYear()}!`;
        const { data: authData } = await supabaseAdmin.auth.admin.createUser({
          email: resolvedChairEmail,
          password: secureTempPassword,
          email_confirm: true,
          user_metadata: { full_name: resolvedChairName, tenant_id: id, role_id: 2, setup_completed: false },
        });

        if (authData?.user) {
          // Unassign any previous chairperson for this barangay
          await supabaseAdmin
            .from('users')
            .update({ role_id: 4, updated_at: new Date().toISOString() })
            .eq('tenant_id', id)
            .eq('role_id', 2);

          await supabaseAdmin.from('users').upsert({
            id: authData.user.id,
            tenant_id: id,
            role_id: 2, // BARANGAY_ADMIN
            full_name: resolvedChairName,
            email: resolvedChairEmail,
            phone: phone || null,
            status: 'active',
            setup_completed: false,
            approved_by: admin.id,
            updated_at: new Date().toISOString(),
          });
        }
      }
    } else if (resolvedChairName) {
      const { data: currentChair } = await supabaseAdmin
        .from('users')
        .select('id, email')
        .eq('tenant_id', id)
        .eq('role_id', 2)
        .maybeSingle();

      if (currentChair) {
        resolvedChairEmail = currentChair.email;
        await supabaseAdmin
          .from('users')
          .update({
            full_name: resolvedChairName,
            phone: phone || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', currentChair.id);
      }
    }

    // 3. Fallback to existing active chairperson in DB if not updated in this request
    if (!resolvedChairName || !resolvedChairEmail) {
      const { data: existingChair } = await supabaseAdmin
        .from('users')
        .select('full_name, email, phone')
        .eq('tenant_id', id)
        .eq('role_id', 2)
        .eq('status', 'active')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingChair) {
        if (!resolvedChairName) resolvedChairName = existingChair.full_name;
        if (!resolvedChairEmail) resolvedChairEmail = existingChair.email;
      }
    }

    if ('logo' in updates || 'logo_url' in updates) {
      const newLogo = updates.logo_url ?? updates.logo ?? '';
      const { error: logoUpdateError } = await supabaseAdmin
        .from('barangay')
        .update({ logo_url: newLogo })
        .eq('id', id);
      if (logoUpdateError) {
        sendError(res, `Failed to save the Barangay logo: ${logoUpdateError.message}`, 500);
        return;
      }
      saveCustomLogo(id, newLogo);
      saveCustomLogo(existingBgy.name, newLogo);
    }

    // 4. Finally update the barangay table itself
    if (updates.active_fiscal_year) {
      await supabaseAdmin.from('barangay').update({ active_fiscal_year: updates.active_fiscal_year }).eq('id', id);
    }

    await recordAuditLog({
      tenantId: id,
      userId: admin.id,
      action: 'UPDATE_BARANGAY_SETTINGS',
      entityName: 'barangay',
      entityId: id,
      details: { ...updates, chairperson: resolvedChairName, chairpersonEmail: resolvedChairEmail, updated_by: admin.full_name, barangay_name: existingBgy.name },
      ipAddress: req.ip || null,
    });

    sendSuccess(res, {
      id,
      name: existingBgy.name,
      chairperson: resolvedChairName || 'Unassigned',
      chairpersonEmail: resolvedChairEmail || '',
      contact: phone || '',
      allocatedBudget: allocatedBudget !== undefined ? allocatedBudget : 0,
      totalBudget: allocatedBudget !== undefined ? allocatedBudget : 0,
      youthPopulation: updates.youth_population ?? updates.youthPopulation ?? 0,
      logo: resolveBarangayLogo(id, existingBgy.name, updates.logo_url ?? updates.logo ?? existingBgy.logo_url),
      logo_url: resolveBarangayLogo(id, existingBgy.name, updates.logo_url ?? updates.logo ?? existingBgy.logo_url),
      status: updates.status || 'Active',
    }, `Settings updated for Barangay ${existingBgy.name}.`);
  }
);

// POST /api/barangays/:id/assign-chairperson - Super Admin: Assign SK Chairperson (Barangay Admin)
router.patch(
  '/:id/sk-budget',
  authenticateUser,
  requireRoles('BARANGAY_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthRequest).user!;
    const { id } = req.params;
    if (user.tenant_id !== id) {
      sendError(res, 'You can only set the total budget for your own Barangay.', 403);
      return;
    }
    const body = req.body || {};
    const numericAmount = Number(body.allocated_budget ?? body.total_amount ?? body.totalBudget ?? body.allocatedBudget);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      sendError(res, 'Total amount must be a positive number.', 400);
      return;
    }
    const fiscalYear = body.fiscal_year ? Number(body.fiscal_year) : new Date().getFullYear();

    const { data: existingBudget, error: existingBudgetError } = await supabaseAdmin
      .from('budget')
      .select('id, allocated_amount, remaining_amount')
      .eq('tenant_id', id)
      .eq('fiscal_year', fiscalYear)
      .eq('category', 'General Youth Development Fund')
      .maybeSingle();
    if (existingBudgetError) {
      sendError(res, 'Failed to retrieve existing total budget: ' + existingBudgetError.message, 500);
      return;
    }

    const previouslySpent = existingBudget
      ? round2(Number(existingBudget.allocated_amount) - Number(existingBudget.remaining_amount))
      : 0;

    if (numericAmount < previouslySpent) {
      sendError(res, 'Cannot set budget below already spent amount: ' + previouslySpent.toLocaleString(), 422);
      return;
    }

    const { data: updatedBarangay, error: bgyError } = await supabaseAdmin
      .from('barangay')
      .update({ allocated_budget: numericAmount, active_fiscal_year: fiscalYear })
      .eq('id', id)
      .select('allocated_budget')
      .single();
    if (bgyError) { sendError(res, 'Failed to update barangay: ' + bgyError.message, 500); return; }
    if (!updatedBarangay) { sendError(res, 'Barangay budget update returned no record.', 500); return; }

    const budgetValues = {
      allocated_amount: numericAmount,
      remaining_amount: round2(numericAmount - previouslySpent),
      description: 'Annual budget allocation set by SK Chairperson for FY ' + fiscalYear,
      updated_at: new Date().toISOString(),
    };

    const budgetWrite = existingBudget
      ? await supabaseAdmin.from('budget').update(budgetValues).eq('id', existingBudget.id)
      : await supabaseAdmin.from('budget').insert({
          tenant_id: id,
          fiscal_year: fiscalYear,
          category: 'General Youth Development Fund',
          ...budgetValues,
        });

    if (budgetWrite.error) { sendError(res, 'Failed to save budget: ' + budgetWrite.error.message, 500); return; }

    sendSuccess(
      res,
      { allocated_budget: Number(updatedBarangay.allocated_budget), fiscal_year: fiscalYear },
      'Total SK budget updated.'
    );
  }
);
router.post(
  '/:id/assign-chairperson',
  authenticateUser,
  requireRoles('SUPER_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params.id);
    const admin = (req as AuthRequest).user!;

    const parseResult = AssignChairpersonSchema.safeParse(req.body);
    if (!parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
      return;
    }

    const { full_name, email, phone } = parseResult.data;
    const cleanEmail = email.trim().toLowerCase();

    const { data: existingBgy, error: fetchErr } = await supabaseAdmin
      .from('barangay')
      .select('id, name')
      .eq('id', id)
      .single();

    if (fetchErr || !existingBgy) {
      sendError(res, 'Barangay not found in Naga City registry.', 404);
      return;
    }

    const { data: existingOfficial, error: existingOfficialError } = await supabaseAdmin
      .from('users')
      .select('id, email, role_id, status, tenant_id')
      .eq('email', cleanEmail)
      .in('role_id', [2, 3])
      .in('status', ['active', 'pending', 'pending_invite'])
      .maybeSingle();

    if (existingOfficialError) {
      sendError(res, `Failed to inspect existing user record: ${existingOfficialError.message}`, 500);
      return;
    }

    if (existingOfficial && existingOfficial.tenant_id !== id) {
      sendError(
        res,
        `This email is already assigned or pending in another Barangay (${existingOfficial.tenant_id}). Please use a different email.`,
        400
      );
      return;
    }

    // Keep existing-user updates for same-tenant accounts and other account types.
    const { data: existingUser, error: existingUserError } = await supabaseAdmin
      .from('users')
      .select('id, email, tenant_id, role_id')
      .eq('email', cleanEmail)
      .maybeSingle();
    if (existingUserError) {
      sendError(res, `Failed to inspect existing user record: ${existingUserError.message}`, 500);
      return;
    }

    if (existingUser) {
      const { error: updateErr } = await supabaseAdmin
        .from('users')
        .update({
          full_name,
          tenant_id: id,
          role_id: 2, // BARANGAY_ADMIN
          status: 'active',
          approved_by: admin.id,
          phone: phone || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingUser.id);

      if (updateErr) {
        sendError(res, `Failed to update user to SK Chairperson: ${updateErr.message}`, 500);
        return;
      }
    } else {
      const tempPassword = `Kabisig${new Date().getFullYear()}!`;
      const { data: authData, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: cleanEmail,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { full_name, tenant_id: id, role_id: 2, setup_completed: false },
      });

      if (authErr || !authData.user) {
        sendError(res, authErr?.message || 'Failed to create chairperson auth account.', 500);
        return;
      }

      const { error: insertUserErr } = await supabaseAdmin.from('users').insert([
        {
          id: authData.user.id,
          tenant_id: id,
          role_id: 2, // BARANGAY_ADMIN
          full_name,
          email: cleanEmail,
          phone: phone || null,
          status: 'active',
          setup_completed: false,
          approved_by: admin.id,
        },
      ]);

      if (insertUserErr) {
        await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
        sendError(res, `Failed to register SK Chairperson in database: ${insertUserErr.message}`, 500);
        return;
      }
    }

    await recordAuditLog({
      tenantId: id,
      userId: admin.id,
      action: 'ASSIGN_SK_CHAIRPERSON',
      entityName: 'users',
      entityId: id,
      details: {
        assigned_chairperson: full_name,
        email: cleanEmail,
        barangay: existingBgy.name,
        assigned_by: admin.full_name,
      },
      ipAddress: req.ip || null,
    });

    sendCreated(
      res,
      {
        tenant_id: id,
        barangay_name: existingBgy.name,
        chairperson: full_name,
        email: cleanEmail,
      },
      `Hon. ${full_name} successfully assigned as SK Chairperson (Barangay Admin) for Barangay ${existingBgy.name}.`
    );
  }
);

export default router;
