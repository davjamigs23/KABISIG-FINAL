import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { supabaseAdmin } from '../services/supabase.service.js';
import { resolveAvatarUrl } from '../services/avatar.service.js';
import { sendSuccess, sendError } from '../utils/response.js';

const router = express.Router();
const PUBLIC_PROGRAM_STATUSES = ['active', 'approved', 'upcoming', 'ongoing'] as const;

router.use((req: Request, res: Response, next: NextFunction): void => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  res.setHeader('Allow', 'GET, HEAD, OPTIONS');
  sendError(res, 'Method not allowed.', 405);
});

// GET /api/public/announcements — published only, all barangays
router.get('/announcements', async (_req: Request, res: Response): Promise<void> => {
  const { data, error } = await supabaseAdmin
    .from('announcement')
    .select('id, tenant_id, title, content, what, where_text, event_when, hashtags, image_path, image_urls, category, published_at, created_at, author:users!author_id(full_name), barangay(name)')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(100);

  if (error) {
    sendError(res, `Failed to load public announcements: ${error.message}`, 500);
    return;
  }
  const signedResults = await Promise.all((data || []).map(async (ann: any) => {
    const imagePaths: string[] = ann.image_urls?.length ? ann.image_urls : ann.image_path ? [ann.image_path] : [];
    const results = await Promise.all(imagePaths.map((path: string) =>
      supabaseAdmin.storage.from('announcement-pubmats').createSignedUrl(path, 60 * 60)
    ));
    const failed = results.find(result => result.error || !result.data?.signedUrl);
    if (failed) {
      return { error: `Failed to create a signed announcement image URL: ${failed.error?.message || 'URL was not returned.'}` };
    }
    const imageUrls = results.flatMap(result => result.data?.signedUrl ? [result.data.signedUrl] : []);
    return { data: { ...ann, image_urls: imageUrls, image_paths: imagePaths, image_url: imageUrls[0] || null } };
  }));
  const signingFailure = signedResults.find(result => 'error' in result);
  if (signingFailure && 'error' in signingFailure) {
    sendError(res, signingFailure.error, 502);
    return;
  }
  sendSuccess(res, signedResults.flatMap(result => 'data' in result ? [result.data] : []), 'Public announcements retrieved.');
});

// GET /api/public/expenses — public financial records without receipt or personal data
router.get('/expenses', async (_req: Request, res: Response): Promise<void> => {
  const pageSize = 1000;
  const allExpenses: any[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseAdmin
      .from('expense')
      .select('id, tenant_id, budget_id, program_id, title, gross_amount, tax_type, tax_rate, tax_amount, net_amount, expense_date, status')
      .eq('status', 'approved')
      .order('expense_date', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      sendError(res, `Failed to load public expenses: ${error.message}`, 500);
      return;
    }
    allExpenses.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  if (allExpenses.length === 0) {
    sendSuccess(res, [], 'Public expenses retrieved.');
    return;
  }

  const budgetIds = [...new Set(allExpenses
    .map((expense) => expense.budget_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];
  const budgetById = new Map<string, any>();
  const relatedIdPageSize = 200;
  for (let offset = 0; offset < budgetIds.length; offset += relatedIdPageSize) {
    const { data: budgets, error: budgetError } = await supabaseAdmin
      .from('budget')
      .select('id, tenant_id, category, fiscal_year')
      .in('id', budgetIds.slice(offset, offset + relatedIdPageSize));
    if (budgetError) {
      sendError(res, `Failed to load public budget categories: ${budgetError.message}`, 500);
      return;
    }
    budgets?.forEach((budget) => budgetById.set(budget.id, budget));
  }

  const programIds = [...new Set(allExpenses
    .map((expense) => expense.program_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];
  const programById = new Map<string, any>();
  for (let offset = 0; offset < programIds.length; offset += relatedIdPageSize) {
    const { data: programs, error: programError } = await supabaseAdmin
      .from('program')
      .select('id, title, aip_reference, status')
      .in('id', programIds.slice(offset, offset + relatedIdPageSize));
    if (programError) {
      sendError(res, `Failed to load public expense program details: ${programError.message}`, 500);
      return;
    }
    programs
      ?.filter((program) => PUBLIC_PROGRAM_STATUSES.includes(program.status as typeof PUBLIC_PROGRAM_STATUSES[number]))
      .forEach((program) => programById.set(program.id, program));
  }

  const visibleExpenses = allExpenses.filter((expense) => !expense.program_id || programById.has(expense.program_id));
  const tenantIds = new Set<string>();
  for (const expense of visibleExpenses) {
    if (expense.tenant_id) tenantIds.add(expense.tenant_id);
    const budget = expense.budget_id ? budgetById.get(expense.budget_id) : null;
    if (budget?.tenant_id) tenantIds.add(budget.tenant_id);
    if (budget?.tenant_id && expense.tenant_id && expense.tenant_id !== budget.tenant_id) {
      sendError(res, 'An expense is linked to a budget from a different Barangay.', 500);
      return;
    }
  }

  const barangayNames = new Map<string, string>();
  if (tenantIds.size > 0) {
    const { data: barangays, error: barangayError } = await supabaseAdmin
      .from('barangay')
      .select('id, name')
      .in('id', [...tenantIds]);
    if (barangayError) {
      sendError(res, `Failed to load public Barangay names: ${barangayError.message}`, 500);
      return;
    }
    barangays?.forEach((barangay) => barangayNames.set(barangay.id, barangay.name));
  }

  const publicExpenses = visibleExpenses.map((expense) => {
    const budget = expense.budget_id ? budgetById.get(expense.budget_id) : null;
    const program = expense.program_id ? programById.get(expense.program_id) : null;
    const tenantId = expense.tenant_id || budget?.tenant_id;
    const expenseCategory = budget?.category || 'Uncategorized';
    return {
      gross_amount: expense.gross_amount,
      tax_type: expense.tax_type,
      tax_rate: expense.tax_rate,
      tax_amount: expense.tax_amount,
      net_amount: expense.net_amount,
      expense_date: expense.expense_date,
      category: expenseCategory,
      expense_category: expenseCategory,
      program_title: program?.title || null,
      aip_reference: program?.aip_reference || null,
      barangay_name: tenantId ? barangayNames.get(tenantId) || null : null,
      payee_name: typeof expense.title === 'string' ? expense.title.trim() : null,
    };
  });
  sendSuccess(res, publicExpenses, 'Public expenses retrieved.');
});

// GET /api/public/financial-summary — approved expense totals by public category
router.get('/financial-summary', async (_req: Request, res: Response): Promise<void> => {
  const pageSize = 1000;
  const expenses: Array<{
    tenant_id: string | null;
    budget_id: string | null;
    program_id: string | null;
    gross_amount: number | string;
  }> = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseAdmin
      .from('expense')
      .select('tenant_id, budget_id, program_id, gross_amount')
      .eq('status', 'approved')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) {
      sendError(res, `Failed to load public financial summary: ${error.message}`, 500);
      return;
    }
    expenses.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  const budgetIds = [...new Set(expenses
    .map((expense) => expense.budget_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];
  const budgetById = new Map<string, { tenant_id: string; category: string | null }>();
  const relatedIdPageSize = 200;
  for (let offset = 0; offset < budgetIds.length; offset += relatedIdPageSize) {
    const { data, error } = await supabaseAdmin
      .from('budget')
      .select('id, tenant_id, category')
      .in('id', budgetIds.slice(offset, offset + relatedIdPageSize));
    if (error) {
      sendError(res, `Failed to load public financial categories: ${error.message}`, 500);
      return;
    }
    data?.forEach((budget) => budgetById.set(budget.id, budget));
  }

  const programIds = [...new Set(expenses
    .map((expense) => expense.program_id)
    .filter((id): id is string => Boolean(id)))];
  const publicProgramIds = new Set<string>();
  for (let offset = 0; offset < programIds.length; offset += relatedIdPageSize) {
    const { data, error } = await supabaseAdmin
      .from('program')
      .select('id, tenant_id, status')
      .in('id', programIds.slice(offset, offset + relatedIdPageSize));
    if (error) {
      sendError(res, `Failed to verify public program status: ${error.message}`, 500);
      return;
    }
    data
      ?.filter((program) => PUBLIC_PROGRAM_STATUSES.includes(program.status as typeof PUBLIC_PROGRAM_STATUSES[number]))
      .forEach((program) => publicProgramIds.add(program.id));
  }

  const categoryTotals = new Map<string, number>();
  for (const expense of expenses.filter((row) => !row.program_id || publicProgramIds.has(row.program_id))) {
    const budget = expense.budget_id ? budgetById.get(expense.budget_id) : null;
    if (budget?.tenant_id && expense.tenant_id && budget.tenant_id !== expense.tenant_id) {
      sendError(res, 'An expense is linked to a budget from a different Barangay.', 500);
      return;
    }
    const category = budget?.category || 'Uncategorized';
    categoryTotals.set(category, (categoryTotals.get(category) || 0) + (Number(expense.gross_amount) || 0));
  }

  const summary = [...categoryTotals.entries()]
    .map(([category, total_amount]) => ({ category, total_amount }))
    .sort((a, b) => a.category.localeCompare(b.category));
  sendSuccess(res, summary, 'Public financial summary retrieved.');
});

// GET /api/public/demographics — anonymized aggregate only, no PII
router.get('/demographics', async (_req: Request, res: Response): Promise<void> => {
  const { data: profiles, error } = await supabaseAdmin
    .from('resident_profile')
    .select('sex, birthdate, educational_status, employment_status, is_pwd, is_solo_parent, youth_sector, scholar_status, users!resident_profile_user_id_fkey!inner(role_id, status)')
    .eq('users.role_id', 4)
    .eq('users.status', 'active');

  if (error) {
    sendError(res, `Failed to load demographics: ${error.message}`, 500);
    return;
  }

  const list = profiles || [];

  const calculateAge = (bd: string): number => {
    if (!bd) return 0;
    const b = new Date(bd);
    const t = new Date();
    let a = t.getFullYear() - b.getFullYear();
    const m = t.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && t.getDate() < b.getDate())) a--;
    return a;
  };

  let pwdCount = 0;
  let soloParentCount = 0;
  const sexCounts: Record<string, number> = {};
  const eduCounts: Record<string, number> = {};
  const empCounts: Record<string, number> = {};
  const ageBuckets = { '15-17': 0, '18-24': 0, '25-30': 0 };

  for (const p of list as any[]) {
    if (p.is_pwd || ['PWD', 'Youth with Special Needs', 'Youth with Special Needs / PWD'].includes(p.youth_sector)) pwdCount++;
    if (p.is_solo_parent || ['Solo Parent', 'Solo Parent Youth'].includes(p.youth_sector)) soloParentCount++;
    const s = p.sex || 'Unspecified';
    sexCounts[s] = (sexCounts[s] || 0) + 1;

    const e = p.educational_status || 'Not Specified';
    eduCounts[e] = (eduCounts[e] || 0) + 1;

    const emp = p.employment_status || 'Not Specified';
    empCounts[emp] = (empCounts[emp] || 0) + 1;

    const age = calculateAge(p.birthdate);
    if (age >= 15 && age <= 17) ageBuckets['15-17']++;
    else if (age >= 18 && age <= 24) ageBuckets['18-24']++;
    else if (age >= 25 && age <= 30) ageBuckets['25-30']++;
  }

  const [
    { count: youthCount, error: youthCountError },
    { count: attendeeCount, error: attendanceError },
    { count: scholarCount, error: scholarError },
    { count: resolutionCount, error: resolutionError },
  ] = await Promise.all([
    supabaseAdmin
      .from('users')
      .select('*', { count: 'exact', head: true })
      .eq('role_id', 4)
      .eq('status', 'active'),
    supabaseAdmin
      .from('program_attendance')
      .select('user_id, users!program_attendance_user_id_fkey!inner(role_id, status)', { count: 'exact', head: true })
      .eq('users.role_id', 4)
      .eq('users.status', 'active'),
    supabaseAdmin
      .from('resident_profile')
      .select('user_id, users!resident_profile_user_id_fkey!inner(role_id, status)', { count: 'exact', head: true })
      .eq('scholar_status', 'Scholar')
      .eq('users.role_id', 4)
      .eq('users.status', 'active'),
    supabaseAdmin
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('document_type', 'Resolutions')
      .eq('status', 'approved'),
  ]);
  if (youthCountError) {
    sendError(res, `Failed to count youth constituents: ${youthCountError.message}`, 500);
    return;
  }
  if (attendanceError) {
    sendError(res, `Failed to count program attendees: ${attendanceError.message}`, 500);
    return;
  }
  if (scholarError) {
    sendError(res, `Failed to count registered youth scholars: ${scholarError.message}`, 500);
    return;
  }
  if (resolutionError) {
    sendError(res, `Failed to count approved resolutions: ${resolutionError.message}`, 500);
    return;
  }

  res.set('Cache-Control', 's-maxage=3600, stale-while-revalidate=60');
  sendSuccess(
    res,
    {
      total_youth: youthCount ?? list.length,
      sex_distribution: sexCounts,
      pwd_count: pwdCount,
      solo_parent_count: soloParentCount,
      scholar_count: scholarCount || 0,
      youth_event_attendees: attendeeCount || 0,
      passed_resolutions: resolutionCount || 0,
      education_distribution: eduCounts,
      employment_distribution: empCounts,
      age_brackets: ageBuckets,
    },
    'Anonymized city demographics retrieved.'
  );
});

// GET /api/public/programs - public program listing
router.get('/programs', async (_req: Request, res: Response): Promise<void> => {
  const { data, error } = await supabaseAdmin
    .from('program')
    .select('title, description, category, location, start_date, end_date, total_slots, budget_allocation, aip_reference, image_url, status, barangay(name)')
    .in('status', [...PUBLIC_PROGRAM_STATUSES])
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    sendError(res, 'Failed to load public programs: ' + error.message, 500);
    return;
  }
  const programs = (data || []).map(program => {
    const imageUrl = typeof program.image_url === 'string' ? program.image_url.trim() : '';
    const storagePath = imageUrl.match(
      /\/storage\/v1\/object\/(?:public|sign|authenticated)\/program-pubmats\/([^?#]+)/i
    )?.[1] || (/^https?:\/\//i.test(imageUrl) ? '' : imageUrl);
    const resolvedImageUrl = storagePath
      ? supabaseAdmin.storage.from('program-pubmats').getPublicUrl(storagePath).data.publicUrl || ''
      : imageUrl;
    const barangay = Array.isArray(program.barangay) ? program.barangay[0] : program.barangay;
    return {
      title: program.title,
      description: program.description,
      category: program.category,
      location: program.location,
      start_date: program.start_date,
      end_date: program.end_date,
      total_slots: program.total_slots,
      budget_allocation: program.budget_allocation,
      aip_reference: program.aip_reference,
      image_url: resolvedImageUrl,
      status: program.status,
      barangay_name: barangay?.name || '',
    };
  });
  res.set('Cache-Control', 's-maxage=3600, stale-while-revalidate=60');
  sendSuccess(res, programs, 'Public programs retrieved.');
});

// GET /api/public/officials — active public roster without contact or address data
router.get('/officials', async (_req: Request, res: Response): Promise<void> => {
  const { data: barangays, error: barangayError } = await supabaseAdmin
    .from('barangay')
    .select('id, name')
    .order('name', { ascending: true });

  if (barangayError) {
    sendError(res, `Failed to load barangays for the public officials roster: ${barangayError.message}`, 500);
    return;
  }

  const { data: officials, error } = await supabaseAdmin
    .from('users')
    .select('id, tenant_id, full_name, role_id, avatar_url, official_role, setup_completed, barangay(name)')
    .in('role_id', [2, 3])
    .eq('status', 'active')
    .eq('setup_completed', true)
    .not('tenant_id', 'is', null)
    .not('full_name', 'ilike', '%Pending%')
    .not('full_name', 'ilike', '%Invitation%')
    .not('full_name', 'ilike', '%SK Official%');

  if (error) {
    sendError(res, `Failed to load public officials: ${error.message}`, 500);
    return;
  }

  const displayedOfficials = officials || [];
  const groupedOfficials = new Map<string, {
    barangay_name: string;
    officials: Array<{
      full_name: string;
      official_role: string;
      avatar_url: string | null;
    }>;
  }>();

  (barangays || []).forEach(barangay => {
    groupedOfficials.set(barangay.id, { barangay_name: barangay.name, officials: [] });
  });

  const resolvedOfficials = await Promise.all(displayedOfficials.map(async (official: any) => {
    const joinedBarangay = Array.isArray(official.barangay)
      ? official.barangay[0]
      : official.barangay;
    const officialRole = String(
      official.official_role
      || (Number(official.role_id) === 3 ? 'SK Kagawad' : 'SK Chairperson')
    );
    return {
      tenant_id: official.tenant_id,
      barangay_name: joinedBarangay?.name || '',
      full_name: official.full_name || '',
      official_role: officialRole,
      avatar_url: await resolveAvatarUrl(official.avatar_url),
    };
  }));

  resolvedOfficials.forEach((official: any) => {
    if (!official.tenant_id) return;
    const group = groupedOfficials.get(official.tenant_id);
    if (!group) return;

    if (official.barangay_name) {
      group.barangay_name = official.barangay_name;
    }
    group.officials.push({
      full_name: official.full_name || '',
      official_role: official.official_role,
      avatar_url: official.avatar_url,
    });
  });

  res.set('Cache-Control', 's-maxage=3600, stale-while-revalidate=60');
  sendSuccess(res, Array.from(groupedOfficials.values()), 'Public officials roster retrieved.');
});

// GET /api/public/programs/budget - itemized public budget breakdown
router.get('/programs/budget', async (req: Request, res: Response): Promise<void> => {
  const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
  const startDate = typeof req.query.start_date === 'string' ? req.query.start_date.trim() : '';
  const endDate = typeof req.query.end_date === 'string' ? req.query.end_date.trim() : '';
  const barangayName = typeof req.query.barangay_name === 'string' ? req.query.barangay_name.trim() : '';
  if (!title || !startDate || !endDate || !barangayName) {
    sendError(res, 'Program title, start date, end date, and Barangay name are required.', 400);
    return;
  }

  const { data: candidates, error: pErr } = await supabaseAdmin
    .from('program')
    .select('id, title, tenant_id, budget_allocation, start_date, end_date, status, barangay(name)')
    .eq('title', title)
    .eq('start_date', startDate)
    .eq('end_date', endDate)
    .in('status', [...PUBLIC_PROGRAM_STATUSES]);

  if (pErr) {
    sendError(res, `Failed to load public program budget: ${pErr.message}`, 500);
    return;
  }
  const matchingPrograms = (candidates || []).filter((candidate: any) => {
    const barangay = Array.isArray(candidate.barangay) ? candidate.barangay[0] : candidate.barangay;
    return String(barangay?.name || '').toLowerCase() === barangayName.toLowerCase();
  });
  if (matchingPrograms.length === 0) {
    sendError(res, 'Program not found.', 404);
    return;
  }
  if (matchingPrograms.length > 1) {
    sendError(res, 'The public program reference is ambiguous.', 409);
    return;
  }
  const program = matchingPrograms[0];
  if (!program) {
    sendError(res, 'Program not found.', 404);
    return;
  }

  const { data: expenses, error: eErr } = await supabaseAdmin
    .from('expense')
    .select('title, gross_amount, status, expense_date, budget:budget_id(category)')
    .eq('program_id', program.id)
    .eq('tenant_id', program.tenant_id)
    .eq('status', 'approved')
    .order('expense_date', { ascending: true });

  if (eErr) {
    sendError(res, 'Failed to load program budget: ' + eErr.message, 500);
    return;
  }

  const list = (expenses || []) as Array<{ gross_amount: number | string; status: string }>;
  const allocated = Number(program.budget_allocation) || 0;
  const spent = list
    .filter((e) => e.status === 'approved')
    .reduce((acc, e) => acc + (Number(e.gross_amount) || 0), 0);
  const remaining = Math.max(allocated - spent, 0);
  const utilization = allocated > 0 ? (spent / allocated) * 100 : 0;

  sendSuccess(
    res,
    {
      program: {
        title: program.title,
        barangay: (program as any).barangay?.name || null,
        start_date: program.start_date,
        end_date: program.end_date,
        status: program.status,
      },
      summary: {
        total_allocated: allocated,
        total_spent: spent,
        remaining_balance: remaining,
        utilization_rate: Number(utilization.toFixed(1)),
      },
      expenses: (expenses || []).map((expense: any) => {
        const expenseBudget = Array.isArray(expense.budget) ? expense.budget[0] : expense.budget;
        return {
          title: expense.title,
          category: expenseBudget?.category || 'Program expense',
          gross_amount: expense.gross_amount,
          status: expense.status,
          expense_date: expense.expense_date,
        };
      }),
    },
    'Program budget breakdown retrieved.'
  );
});


// GET /api/public/documents — public FPD documents (no PII)
router.get('/documents', async (_req: Request, res: Response): Promise<void> => {
  const { data, error } = await supabaseAdmin
    .from('documents')
    .select('tenant_id, title, document_type, file_url, created_at, status')
    .eq('status', 'approved')
    .order('created_at', { ascending: false });

  if (error) {
    sendError(res, `Failed to load public documents: ${error.message}`, 500);
    return;
  }

  const documents = data || [];
  const tenantIds = [...new Set(documents.map((document) => document.tenant_id))];
  const barangayNames = new Map<string, string>();
  if (tenantIds.length > 0) {
    const { data: barangays, error: barangayError } = await supabaseAdmin
      .from('barangay')
      .select('id, name')
      .in('id', tenantIds);
    if (barangayError) {
      sendError(res, `Failed to load Barangay names for public documents: ${barangayError.message}`, 500);
      return;
    }
    barangays?.forEach((barangay) => barangayNames.set(barangay.id, barangay.name));
  }

  const signedResults = await Promise.all(documents.map(async (document) => {
    const { data: signedDocument, error: signingError } = await supabaseAdmin
      .storage
      .from('documents')
      .createSignedUrl(document.file_url, 60 * 60);
    if (signingError || !signedDocument?.signedUrl) {
      return { error: signingError?.message || 'A signed document URL was not returned.' };
    }
    return {
      data: {
        title: document.title,
        document_type: document.document_type,
        barangay_name: barangayNames.get(document.tenant_id) || 'Naga City',
        uploadedDate: document.created_at?.split('T')[0],
        created_at: document.created_at,
        status: document.status,
        file_url: signedDocument.signedUrl,
      },
    };
  }));
  const signingFailure = signedResults.find((result) => 'error' in result);
  if (signingFailure && 'error' in signingFailure) {
    sendError(res, `Failed to create a public document URL: ${signingFailure.error}`, 502);
    return;
  }
  const publicDocuments = signedResults.flatMap((result) => 'data' in result ? [result.data] : []);

  res.set('Cache-Control', 's-maxage=3600, stale-while-revalidate=60');
  sendSuccess(res, publicDocuments, 'Public FPD documents retrieved.');
});

// GET /api/public/polls — public resolution and civic poll summaries
router.get('/polls', async (_req: Request, res: Response): Promise<void> => {
  const { data, error } = await supabaseAdmin
    .from('polls')
    .select('id, question, description, is_active, end_date, created_at, tenant_id')
    .eq('is_active', true)
    .gt('end_date', new Date().toISOString())
    .order('created_at', { ascending: false });

  if (error) {
    sendError(res, `Failed to load public polls: ${error.message}`, 500);
    return;
  }

  sendSuccess(res, data || [], 'Public polls retrieved.');
});
export default router;
