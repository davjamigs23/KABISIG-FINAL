import { sendEmail } from '../utils/email.js';
import express from 'express';
import { composeFullName, splitFullName, normalizeSuffix, resolveName } from '../utils/name.js';
// Helper to send emails via Brevo API
import type { Request, Response } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { supabase, supabaseAdmin, recordAuditLog, canAccessTenant } from '../services/supabase.service.js';
import { resolveAvatarUrl } from '../services/avatar.service.js';
import { sendSuccess, sendCreated, sendError } from '../utils/response.js';
import { authenticateUser, requireRoles } from '../middleware/auth.js';
import type { AuthRequest } from '../types/database.types.js';

const router = express.Router();

// Role IDs matching public.roles table (int4)
const ROLE_IDS = {
  SUPER_ADMIN: 1,
  BARANGAY_ADMIN: 2,
  SK_OFFICIAL: 3,
  YOUTH_CONSTITUENT: 4,
  VIEWER: 5,
};

type SKOfficialRole = 'SK Kagawad' | 'SK Secretary' | 'SK Treasurer';

function parseSKOfficialRole(value: unknown): SKOfficialRole | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized.includes('secretary')) return 'SK Secretary';
  if (normalized.includes('treasurer')) return 'SK Treasurer';
  if (normalized.includes('kagawad')) return 'SK Kagawad';
  return null;
}

async function resolveSKOfficialRole(userId: string, authUser: {
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
}, publicOfficialRole?: unknown): Promise<SKOfficialRole | null> {
  const { data: assignment, error: assignmentError } = await supabaseAdmin
    .from('audit_logs')
    .select('details')
    .eq('entity_name', 'users')
    .eq('entity_id', userId)
    .in('action', ['INVITE_SK_OFFICIAL', 'SK_OFFICIAL_PASSWORD_SETUP'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (assignmentError) {
    console.warn('Could not recover SK Official position from assignment history:', assignmentError.message);
  }

  const details = assignment?.details;
  const recordedRole = details && typeof details === 'object'
    ? parseSKOfficialRole((details as Record<string, unknown>).official_role)
    : null;
  const metadataRole = parseSKOfficialRole(authUser.user_metadata?.official_role)
    || parseSKOfficialRole(authUser.app_metadata?.official_role)
    || parseSKOfficialRole(authUser.user_metadata?.official_position)
    || parseSKOfficialRole(authUser.user_metadata?.role);
  const officialRole = parseSKOfficialRole(publicOfficialRole) || recordedRole || metadataRole;

  if (!officialRole) return null;

  if (
    authUser.user_metadata?.official_role !== officialRole
    || authUser.app_metadata?.official_role !== officialRole
  ) {
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      user_metadata: {
        ...(authUser.user_metadata || {}),
        official_role: officialRole,
      },
      app_metadata: {
        ...(authUser.app_metadata || {}),
        official_role: officialRole,
      },
    });
    if (updateError) {
      console.warn('Could not persist recovered SK Official position:', updateError.message);
    }
  }

  return officialRole;
}

const CANONICAL_BARANGAY_REGISTRY: Record<string, { name: string; district: 'District 1' | 'District 2' }> = {
  'a0111111-1111-4000-8000-000000000001': { name: 'Bagumbayan Norte', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000002': { name: 'Bagumbayan Sur', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000003': { name: 'Calauag', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000004': { name: 'Carolina', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000005': { name: 'Dayangdang', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000006': { name: 'Liboton', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000007': { name: 'Pacol', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000008': { name: 'Panicuason', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000009': { name: 'Peñafrancia', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000010': { name: 'San Felipe', district: 'District 1' },
  'a0111111-1111-4000-8000-000000000011': { name: 'Santa Cruz', district: 'District 1' },
  'b0222222-2222-4000-8000-000000000012': { name: 'Abella', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000013': { name: 'Balatas', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000014': { name: 'Cararayan', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000015': { name: 'Concepcion Grande', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000016': { name: 'Concepcion Pequeña', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000017': { name: 'Del Rosario', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000018': { name: 'Dinaga', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000019': { name: 'Igualdad Interior', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000020': { name: 'Lerma', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000021': { name: 'Mabolo', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000022': { name: 'Sabang', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000023': { name: 'San Francisco', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000024': { name: 'San Isidro', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000025': { name: 'Tabuco', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000026': { name: 'Tinago', district: 'District 2' },
  'b0222222-2222-4000-8000-000000000027': { name: 'Triangulo', district: 'District 2' },
};

async function ensureBarangayRecordExists(barangayId: string): Promise<{ id: string; name: string } | null> {
  const canonicalBarangay = CANONICAL_BARANGAY_REGISTRY[barangayId];

  if (!canonicalBarangay) {
    return null;
  }

  const { error } = await supabaseAdmin
    .from('barangay')
    .upsert(
      {
        id: barangayId,
        name: canonicalBarangay.name,
        city: 'Naga City',
        district: canonicalBarangay.district,
      },
      { onConflict: 'id' }
    );

  if (error) {
    console.error('Failed to restore canonical barangay registry entry:', error);
    return null;
  }

  return {
    id: barangayId,
    name: canonicalBarangay.name,
  };
}

function calculateAge(birthdateStr: string): number {
  const birthdate = new Date(birthdateStr);
  const today = new Date();
  let age = today.getFullYear() - birthdate.getFullYear();
  const monthDiff = today.getMonth() - birthdate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthdate.getDate())) {
    age--;
  }
  return age;
}

const SecurePasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter (A-Z)')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter (a-z)')
  .regex(/[0-9]/, 'Password must contain at least one number (0-9)')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one symbol (!@#$%^&*...)');

// Rule #1: Name Structure — shared Zod schema for the 4 split name fields
// Legacy clients that send only `full_name` still work; server splits it.
const NamePartsSchema = z.object({
  first_name: z.string().min(1).max(100).optional(),
  middle_name: z.string().max(100).optional().nullable(),
  last_name: z.string().min(1).max(100).optional(),
  suffix: z.string().max(20).optional().nullable(),
  full_name: z.string().min(2).max(200).optional(),
});
const RegisterYouthSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: SecurePasswordSchema,
  full_name: z.string().min(2, 'Full name is required').optional(),
  first_name: z.string().max(100).optional(),
  middle_name: z.string().max(100).optional().nullable(),
  last_name: z.string().max(100).optional(),
  suffix: z.string().max(20).optional().nullable(),
  barangay_id: z.string().uuid('Valid Barangay ID is required'),
 phone: z.string().regex(/^09\d{9}$/, 'Phone must be 11 digits starting with 09').optional(),
  profile_pic: z.string().max(2_000_000).optional(),
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Birthdate must be in YYYY-MM-DD format'),
  sex: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  address: z.string().min(3, 'Address is required'),
  zone: z.string().max(50).optional(),
  educational_status: z
    .enum(['Elementary', 'High School', 'Vocational', 'College', 'Post-Graduate', 'Out of School Youth'])
    .optional(),
  employment_status: z.enum(['Employed', 'Unemployed', 'Self-Employed', 'Student']).optional(),
  school: z.string().max(200).optional(),
  course: z.string().max(200).optional(),
  year: z.string().min(1, 'Year Level is required').max(50),
  youth_sector: z.string().optional().nullable(),
  guardian_name: z.string().max(200).optional().nullable(),
  guardian_contact: z.string().max(50).optional().nullable(),
  is_registered_voter: z.boolean().default(false),
  privacy_consent: z.boolean().default(false),
  scholar_status: z.string().optional(),
  scholarship_source: z.enum(['Government', 'Private', 'Academic', 'NGO', 'Other']).optional(),
  scholarship_source_detail: z.string().max(250).optional(),
  is_pwd: z.boolean().default(false),
  is_solo_parent: z.boolean().default(false),
  civil_status: z.enum(['Single', 'Married', 'Widowed', 'Separated']).optional(),
  marital_status: z.enum(['Single', 'Married', 'Widowed', 'Separated']).optional().default('Single'),
  id_type: z.enum(["Philippine Passport", "Driver's License", "PRC ID", "UMID", "PhilHealth ID", "SSS ID", "Pag-IBIG ID", "Voter's ID (COMELEC)", "Postal ID", "NBI Clearance", "Police Clearance", "PhilSys National ID", "Student ID", "Barangay Certificate", "Other"]).optional(),
  id_number: z.string().min(1, 'ID Number is required').max(100),
  id_document_name: z.string().max(200).optional(),
  id_document_mime: z.string().regex(/^image\/(jpeg|png|webp)$/).optional(),
  id_document_base64: z.string().min(20).optional(),
  id_back_document_name: z.string().max(200).optional(),
  id_back_document_mime: z.string().regex(/^image\/(jpeg|png|webp)$/).optional(),
  id_back_document_base64: z.string().min(20).optional(),
}).superRefine((data, context) => {
  if (!data.privacy_consent) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['privacy_consent'],
      message: 'Privacy consent is required to register.',
    });
  }
  if (data.scholar_status === 'Scholar'
    && data.scholarship_source === 'Other'
    && !data.scholarship_source_detail?.trim()) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['scholarship_source_detail'],
      message: 'Please specify the scholarship source.',
    });
  }
});

const ApproveUserSchema = z.object({
  user_id: z.string().uuid('Valid user ID is required'),
});

const RejectUserSchema = ApproveUserSchema.extend({
  reason: z.string().min(3, 'A rejection reason is required'),
});

const LoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

const ForgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
  redirectTo: z.string().url().optional(),
});

// POST /api/auth/register-youth
router.post('/register-youth', async (req: Request, res: Response): Promise<void> => {
  const parseResult = RegisterYouthSchema.safeParse(req.body);
  if (!parseResult.success) {
    sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
    return;
  }

  const {
    email,
    password,
    full_name,
    first_name,
    middle_name,
    last_name,
    suffix,
    barangay_id,
    phone,
    profile_pic,
    birthdate,
    sex,
    address,
    zone,
    educational_status,
    employment_status,
    school,
    course,
    year,
    is_registered_voter,
    privacy_consent,
    id_type,
    id_number,
    id_document_name,
    id_document_mime,
    id_document_base64,
    id_back_document_name,
    id_back_document_mime,
    id_back_document_base64,
    guardian_name,
    guardian_contact,
    civil_status,
    marital_status,
    is_pwd,
    is_solo_parent,
    scholar_status,
    scholarship_source,
    scholarship_source_detail,
  } = parseResult.data;

  const resolvedName = resolveName({
    payload: { first_name, middle_name, last_name, suffix, full_name },
    fallback: { first_name: 'Youth', last_name: 'Constituent' },
  });

  // 1. Age Verification (SK Reform Act: 15 to 30 years old)
  const calculatedAge = calculateAge(birthdate);
  if (calculatedAge < 15 || calculatedAge > 30) {
    sendError(
      res,
      `Registration rejected: In accordance with Republic Act No. 10742 (SK Reform Act), youth constituents must be between 15 and 30 years old. Your calculated age is ${calculatedAge}.`,
      422,
      { calculatedAge, requiredRange: '15-30' }
    );
    return;
  }

  // 2. Verify Barangay Existence
  let barangay = null as { id: string; name: string } | null;
  const { data: existingBarangay, error: bgyError } = await supabaseAdmin
    .from('barangay')
    .select('id, name')
    .eq('id', barangay_id)
    .maybeSingle();

  if (existingBarangay) {
    barangay = existingBarangay;
  } else {
    barangay = await ensureBarangayRecordExists(barangay_id);
  }

  if (!barangay) {
    sendError(res, 'Specified Barangay does not exist in Naga City registry.', 404);
    return;
  }

    // NEW: Manuscript rule - no youth self-registration without an active Chairperson.
    // Without a Chairperson, no one can review/approve the pending application.
    const { data: activeChair, error: chairLookupErr } = await supabaseAdmin
      .from('users')
      .select('id')
      .eq('role_id', 2)
      .eq('tenant_id', barangay.id)
      .eq('status', 'active')
      .eq('setup_completed', true)
      .limit(1)
      .maybeSingle();

    if (chairLookupErr) {
      sendError(res, 'Failed to verify Barangay SK Chairperson status.', 500);
      return;
    }

    if (!activeChair) {
      sendError(
        res,
        'Registration is not allowed yet. This Barangay does not have an active SK Chairperson who has completed setup.',
        400
      );
      return;
    }

  const normalizedEmail = email.trim().toLowerCase();
  const { data: existingUser, error: existingUserError } = await supabaseAdmin
    .from('users')
    .select('id, status, role_id, tenant_id')
    .ilike('email', normalizedEmail)
    .maybeSingle();

  if (existingUserError) {
    console.error('Failed to check existing youth user record:', existingUserError);
    sendError(res, 'Unable to verify whether this email is already registered. Please try again.', 500);
    return;
  }

  if (existingUser) {
    if (existingUser.status === 'rejected') {
      if (existingUser.tenant_id !== barangay.id) {
        sendError(res, 'This email is already registered. Please sign in or use a different email address.', 409, {
          code: 'EMAIL_ALREADY_REGISTERED',
        });
        return;
      }

      // 1. Reset user status to pending
      const { data: updatedUser, error: rejectedUserError } = await supabaseAdmin
        .from('users')
        .update({
          status: 'pending',
          full_name: full_name || resolvedName.full_name,
          first_name: first_name || null,
          middle_name: middle_name || null,
          last_name: last_name || null,
          suffix: suffix || null,
          phone: phone || null
        })
        .eq('id', existingUser.id)
        .eq('tenant_id', barangay.id)
        .select('id')
        .maybeSingle();

      if (rejectedUserError) {
        console.error('Failed to update rejected registration:', rejectedUserError);
        sendError(res, 'Failed to update rejected registration. Please try again.', 500);
        return;
      }

      if (!updatedUser) {
        sendError(res, 'This email is already registered. Please sign in or use a different email address.', 409, {
          code: 'EMAIL_ALREADY_REGISTERED',
        });
        return;
      }

      // 2. Upload new images to Supabase Storage
      let frontPath = null;
      let backPath = null;

      if (id_document_base64) {
        const frontFileName = `${existingUser!.id}/front-${Date.now()}.jpg`;
        const { error: fErr } = await supabaseAdmin.storage
          .from('verification-ids')
          .upload(frontFileName, Buffer.from(id_document_base64, 'base64'), {
            contentType: id_document_mime || 'image/jpeg',
            upsert: true
          });
        if (!fErr) frontPath = frontFileName;
      }

      if (id_back_document_base64) {
        const backFileName = `${existingUser!.id}/back-${Date.now()}.jpg`;
        const { error: bErr } = await supabaseAdmin.storage
          .from('verification-ids')
          .upload(backFileName, Buffer.from(id_back_document_base64, 'base64'), {
            contentType: id_back_document_mime || 'image/jpeg',
            upsert: true
          });
        if (!bErr) backPath = backFileName;
      }

      // 3. Update profile with new info
      const { error: rejectedProfileError } = await supabaseAdmin.from('resident_profile').update({
        verification_status: 'submitted',
        id_type: id_type || null,
        id_number: id_number || null,
        birthdate,
        sex,
        address,
        zone: zone || null,
        educational_status: educational_status || null,
        employment_status: employment_status || null,
        school: school || null,
        course: course || null,
        year_level: year || null,
        youth_sector: (parseResult.data as any).youth_sector || (educational_status === 'Out of School Youth' ? 'Out-of-School Youth' : 'In-School Youth'),
        civil_status: civil_status || marital_status || 'Single',
        marital_status: civil_status || marital_status || 'Single',
        scholar_status: scholar_status || 'Non-Scholar',
        scholarship_source: scholarship_source || (scholar_status === 'Scholar' ? 'Other' : null),
        is_pwd: is_pwd || false,
        is_solo_parent: is_solo_parent || false,
        is_registered_voter,
        privacy_consent,
        guardian_name: guardian_name || null,
        guardian_contact: guardian_contact || null,
        ...(frontPath ? { id_document_path: frontPath } : {}),
        ...(backPath ? { id_back_document_path: backPath } : {}),
        updated_at: new Date().toISOString()
      }).eq('user_id', existingUser!.id);
      if (rejectedProfileError) {
        sendError(res, `Failed to update rejected registration profile: ${rejectedProfileError.message}`, 500);
        return;
      }

      if (scholarship_source_detail !== undefined) {
        const { data: existingAuthData, error: existingAuthError } = await supabaseAdmin.auth.admin.getUserById(existingUser.id);
        if (existingAuthError || !existingAuthData.user) {
          sendError(res, `Failed to retrieve registration metadata: ${existingAuthError?.message || 'Auth user was not found.'}`, 500);
          return;
        }
        const { error: metadataError } = await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
          user_metadata: {
            ...(existingAuthData.user.user_metadata || {}),
            scholarshipSourceDetail: scholarship_source_detail,
          },
        });
        if (metadataError) {
          sendError(res, `Failed to save scholarship source details: ${metadataError.message}`, 500);
          return;
        }
      }

      sendSuccess(res, { id: existingUser!.id, status: 'pending' }, 'Registration submitted successfully. Your updated profile is pending review.');
      return;
    }

    const statusMessage = existingUser.status === 'pending'
      ? 'This email already has a pending registration. Please wait for approval or use the existing account.'
      : 'This email is already registered. Please sign in or use a different email address.';
    sendError(res, statusMessage, 409, {
      code: 'EMAIL_ALREADY_REGISTERED',
      status: existingUser.status,
    });
    return;
  }

  // 3. Create Supabase Auth Account
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: {
        full_name: resolvedName.full_name,
        first_name: resolvedName.first_name,
        middle_name: resolvedName.middle_name,
        last_name: resolvedName.last_name,
        suffix: resolvedName.suffix,
        barangay_id,
        tenant_id: barangay_id,
        scholarshipSourceDetail: scholarship_source_detail || '',
      },
    },
  });

  if (authError || !authData.user) {
    sendError(res, authError?.message || 'Failed to create auth account.', 400);
    return;
  }

  if (authData.user.identities && authData.user.identities.length === 0) {
    sendError(res, 'This email address is already registered to an existing account. Please use a different email.', 409);
    return;
  }

  const userId = authData.user.id;
  const user = {
    id: userId,
    role_id: ROLE_IDS.YOUTH_CONSTITUENT,
    tenant_id: barangay_id,
  };

  // 4. Create Public User Record
  const { error: userError } = await supabaseAdmin.from('users').insert([
    {
      id: userId,
      tenant_id: barangay_id,
      role_id: 4,
      full_name: resolvedName.full_name,
      first_name: resolvedName.first_name || null,
      middle_name: resolvedName.middle_name || null,
      last_name: resolvedName.last_name || null,
      suffix: resolvedName.suffix || null,
      email: normalizedEmail,
      phone: phone || null,
      status: 'pending',
      setup_completed: true,
    },
  ]);

  if (userError) {
    console.error('Users Table Insert Error:', userError);
    // Rollback auth account if public insert fails
    await supabaseAdmin.auth.admin.deleteUser(userId);
    if (userError.code === '23505' && userError.message.includes('users_email_key')) {
      sendError(
        res,
        'This email is already registered. Please sign in or use a different email address.',
        409,
        { code: 'EMAIL_ALREADY_REGISTERED' }
      );
      return;
    }
    sendError(res, `Failed to initialize user record: ${userError.message}`, 500);
    return;
  }

  // 5. Create Resident Profile Record
  const { error: profileError } = await supabaseAdmin.from('resident_profile').insert([
    {
      user_id: userId,
      tenant_id: barangay_id,
      verification_status: 'pending',
      birthdate,
      sex,
      address,
      zone: zone || null,
      educational_status: educational_status || null,
      employment_status: employment_status || null,
      scholar_status: scholar_status || 'Non-Scholar',
      scholarship_source: scholarship_source || (scholar_status === 'Scholar' ? 'Other' : null),
      school: school || null,
      course: course || null,
      year_level: year || null,
      youth_sector: educational_status === 'Out of School Youth' ? 'Out-of-School Youth' : 'In-School Youth',
      is_registered_voter,
      privacy_consent,
      guardian_name: guardian_name || null,
      guardian_contact: guardian_contact || null,
      civil_status: civil_status || marital_status || 'Single',
      marital_status: civil_status || marital_status || 'Single',
      is_pwd: is_pwd || false,
      is_solo_parent: is_solo_parent || false,
      digital_youth_id: null,
      qr_code_url: null,
    },
  ]);

  if (profileError) {
    console.error('Resident Profile Table Insert Error:', profileError);
    // Rollback users table record and auth account if profile creation fails
    await supabaseAdmin.from('users').delete().eq('id', userId);
    await supabaseAdmin.auth.admin.deleteUser(userId);

    sendError(res, `Failed to create resident profile: ${profileError.message}`, 500, profileError);
    return;
  }

  if (user.role_id === 4) {
    try {
      const { data: chairpersons, error: chairpersonsError } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('tenant_id', user.tenant_id)
        .eq('role_id', 2)
        .eq('status', 'active');

      if (chairpersonsError) {
        console.error('Failed to find Chairpersons for youth registration notification:', chairpersonsError);
      } else if (chairpersons && chairpersons.length > 0) {
        const { error: notificationError } = await supabaseAdmin
          .from('notifications')
          .insert(chairpersons.map((chairperson) => ({
            tenant_id: user.tenant_id,
            user_id: chairperson.id,
            title: 'New Youth Registered',
            message: `${resolvedName.full_name} submitted a new youth registration for review.`,
            notification_type: 'NEW_YOUTH_REGISTERED',
            link: '/youth-management',
            is_read: false,
          })));

        if (notificationError) {
          console.error('Failed to create youth registration notification:', notificationError);
        }
      }
    } catch (notificationException) {
      console.error('Unexpected youth registration notification error:', notificationException);
    }
  }

  // Panel rec #12 (Option A): upload front + back ID during signup
  const _uploadID = async (b64: string, mime: string, name: string | undefined, prefix: string) => {
    const buf = Buffer.from(b64, 'base64');
    if (buf.length > 5 * 1024 * 1024) return { path: null as string | null, err: 'File > 5 MB' };
    const extFromName = (name || '').split('.').pop()?.toLowerCase() || '';
    const allowedExt = ['jpg', 'jpeg', 'png', 'webp'];
    const ext = allowedExt.includes(extFromName)
      ? extFromName
      : (mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg'));
    const storagePath = userId + '/' + prefix + '-' + Date.now() + '.' + ext;
    const { error: upErr } = await supabaseAdmin.storage
      .from('verification-ids')
      .upload(storagePath, buf, { contentType: mime, upsert: true });
    if (upErr) return { path: null as string | null, err: upErr.message };
    return { path: storagePath, err: null };
  };

  if (id_document_base64 && id_type && id_number && id_document_mime) {
    try {
      const frontRes = await _uploadID(id_document_base64, id_document_mime, id_document_name, 'front');
      let backPath: string | null = null;
      if (id_back_document_base64 && id_back_document_mime) {
        const backRes = await _uploadID(id_back_document_base64, id_back_document_mime, id_back_document_name, 'back');
        backPath = backRes.path;
      }
      if (frontRes.path) {
        await supabaseAdmin
          .from('resident_profile')
          .update({
            id_type,
            id_number,
            id_document_path: frontRes.path,
            id_back_document_path: backPath,
            verification_status: 'submitted',
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId);
      } else {
        console.warn('Signup ID upload failed:', frontRes.err);
      }
    } catch (upEx: any) {
      console.warn('Signup ID upload exception:', upEx?.message);
    }
  }

  // 6. Record System Audit Log
  await recordAuditLog({
    tenantId: barangay_id,
    userId,
    action: 'REGISTER_YOUTH',
    entityName: 'users',
    entityId: userId,
    details: { full_name: resolvedName.full_name, first_name: resolvedName.first_name, last_name: resolvedName.last_name, barangay: barangay.name, age: calculatedAge },
    ipAddress: req.ip || null,
  });

  // Send Registration Success Email
  try {
    const emailHtml = '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px;"><h1 style="color: #091d64; margin: 0 0 8px 0;">KABISIG</h1><p style="color: #64748b; font-size: 12px; margin: 0 0 24px 0;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p><h2 style="color: #091d64;">Registration Received!</h2><p style="color: #334155; line-height: 1.6;">Your account has been successfully created. It is currently <strong>pending review</strong> by your Barangay SK Chairperson.</p><p style="color: #334155; line-height: 1.6;">You will receive another email once your account is approved. If you have any questions, please contact your local SK Council.</p><div style="text-align: center; margin: 24px 0;"><a href="' + (process.env.FRONTEND_URL || (process.env.FRONTEND_URL || 'http://localhost:3000')) + '" style="background-color: #091d64; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Visit KABISIG</a></div></div>';
    await sendEmail(email, 'KABISIG Registration Received', emailHtml);
  } catch (e) {
    console.error('[REGISTRATION] Failed to send email:', e);
  }

  sendCreated(
    res,
    {
      user_id: userId,
      email,
      full_name: resolvedName.full_name,
      first_name: resolvedName.first_name,
      middle_name: resolvedName.middle_name,
      last_name: resolvedName.last_name,
      suffix: resolvedName.suffix,
      barangay: barangay.name,
      status: 'pending',
      age: calculatedAge,
    },
    'Youth registration submitted successfully. Your profile is currently pending verification by your Barangay SK officials.'
  );
});

// POST /api/auth/approve-user
router.post(
  '/approve-user',
  authenticateUser,
  requireRoles('BARANGAY_ADMIN', 'SUPER_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const parseResult = ApproveUserSchema.safeParse(req.body);
    if (!parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
      return;
    }

    const { user_id } = parseResult.data;
    const admin = (req as AuthRequest).user!;

    const { data: targetUser, error: fetchError } = await supabaseAdmin
      .from('users')
      .select('id, full_name, email, role_id, is_demoted, tenant_id, status, barangay(name)')
      .eq('id', user_id)
      .single();

    if (fetchError || !targetUser) {
      sendError(res, 'Target user not found.', 404);
      return;
    }

    if (!canAccessTenant(admin, targetUser.tenant_id)) {
      sendError(res, 'Forbidden: You do not have permission to approve users outside your assigned Barangay.', 403);
      return;
    }

    if (targetUser.status === 'active') {
      sendError(res, 'User is already active.', 400);
      return;
    }

    // Panel rec #12: require ID submission before approval
    const { data: verificationRow } = await supabaseAdmin
      .from('resident_profile')
      .select('verification_status, id_type, id_number, id_document_path')
      .eq('user_id', targetUser.id)
      .maybeSingle();

    const vStatus = verificationRow?.verification_status || 'not_submitted';
    if (vStatus === 'not_submitted') {
      sendError(
        res,
        'This youth has not uploaded an ID document yet. Ask them to submit a valid ID before you can approve their account.',
        400,
        { code: 'ID_NOT_SUBMITTED' }
      );
      return;
    }
    if (!verificationRow?.id_document_path) {
      sendError(
        res,
        'Verification record is incomplete — no ID file on file. Ask the youth to re-upload.',
        400,
        { code: 'ID_DOCUMENT_MISSING' }
      );
      return;
    }

    const currentYear = new Date().getFullYear();
    const idPrefix = Number(targetUser.role_id) === 4 && targetUser.is_demoted !== true ? 'KK' : 'SK';
    const digitalYouthId = `${idPrefix}-${currentYear}-${targetUser.id.slice(0, 4)}`;

    const qrPayload = JSON.stringify({
      digital_youth_id: digitalYouthId,
      user_id: targetUser.id,
      tenant_id: targetUser.tenant_id,
      full_name: targetUser.full_name,
      issued_at: new Date().toISOString(),
    });

    let qrCodeDataUrl = '';
    try {
      qrCodeDataUrl = await QRCode.toDataURL(qrPayload, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 300,
        color: {
          dark: '#1E3A8A',
          light: '#FFFFFF',
        },
      });
    } catch (qrErr: any) {
      sendError(res, 'Failed to generate QR code: ' + qrErr.message, 500);
      return;
    }

    const { error: updateUserError } = await supabaseAdmin
      .from('users')
      .update({
        status: 'active',
        approved_by: admin.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetUser.id);

    if (updateUserError) {
      sendError(res, `Failed to activate user: ${updateUserError.message}`, 500);
      return;
    }

    const { error: updateProfileError } = await supabaseAdmin
      .from('resident_profile')
      .update({
        digital_youth_id: digitalYouthId,
        qr_code_url: qrCodeDataUrl,
        verification_status: 'verified',
        verification_reviewed_by: admin.id,
        verification_reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', targetUser.id);

    if (updateProfileError) {
      sendError(res, `Failed to assign Digital Youth ID: ${updateProfileError.message}`, 500);
      return;
    }
    
    // --- SEND APPROVAL EMAIL ---
    const { data: appUser } = await supabaseAdmin.from('users').select('email').eq('id', targetUser.id).single();
    if (appUser?.email) {
      const htmlMsg = '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;"><div style="background-color: #091d64; padding: 24px; text-align: center;"><h1 style="color: #ffffff; margin: 0; font-size: 24px;">KABISIG</h1><p style="color: #93c5fd; margin: 4px 0 0 0; font-size: 14px;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p></div><div style="padding: 32px; background-color: #ffffff;"><h2 style="color: #10b981; margin-top: 0;">Account Approved!</h2><p style="color: #334155; font-size: 16px; line-height: 1.6;">Hello,</p><p style="color: #334155; font-size: 16px; line-height: 1.6;">We are pleased to inform you that your KABISIG Youth Constituent account has been reviewed and <strong>APPROVED</strong> by your SK Chairperson.</p><p style="color: #334155; font-size: 16px; line-height: 1.6;">You can now log in to access your Digital Youth ID, register for programs, and participate in community polls.</p><div style="text-align: center; margin: 32px 0;"><a href="' + (process.env.FRONTEND_URL || (process.env.FRONTEND_URL || 'http://localhost:3000')) + '" style="background-color: #091d64; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">Log In to KABISIG</a></div></div><div style="background-color: #f8fafc; padding: 16px; text-align: center; border-top: 1px solid #e2e8f0;"><p style="color: #94a3b8; font-size: 12px; margin: 0;">&copy; 2026 KABISIG. All rights reserved.</p></div></div>';
      await sendEmail(appUser.email, 'KABISIG Account Approved', htmlMsg);
    }
    // ----------------------------
    

    await recordAuditLog({
      tenantId: targetUser.tenant_id,
      userId: admin.id,
      action: 'APPROVE_USER',
      entityName: 'users',
      entityId: targetUser.id,
      details: {
        target_email: targetUser.email,
        digital_youth_id: digitalYouthId,
        approved_by: admin.full_name,
        id_type: verificationRow?.id_type || null,
        id_number: verificationRow?.id_number || null,
      },
      ipAddress: req.ip || null,
    });

    sendSuccess(
      res,
      {
        user_id: targetUser.id,
        full_name: targetUser.full_name,
        status: 'active',
        digital_youth_id: digitalYouthId,
        qr_code_url: qrCodeDataUrl,
      },
      `User ${targetUser.full_name} has been approved and granted Digital Youth ID ${digitalYouthId}.`
    );
  }
);

// POST /api/auth/reject-user
router.post(
  '/reject-user',
  authenticateUser,
  requireRoles('BARANGAY_ADMIN', 'SUPER_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const parseResult = RejectUserSchema.safeParse(req.body);
    if (!parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
      return;
    }

    const admin = (req as AuthRequest).user!;
    const { user_id, reason } = parseResult.data;
    const { data: targetUser, error: fetchError } = await supabaseAdmin
      .from('users')
      .select('id, full_name, email, tenant_id, status')
      .eq('id', user_id)
      .single();

    if (fetchError || !targetUser) {
      sendError(res, 'Target user not found.', 404);
      return;
    }
    if (!canAccessTenant(admin, targetUser.tenant_id)) {
      sendError(res, 'Forbidden: You do not have permission to reject users outside your assigned Barangay.', 403);
      return;
    }
    if (targetUser.status === 'active') {
      sendError(res, 'Active users cannot be rejected.', 400);
      return;
    }

    const { data: rejectedUser, error: updateError } = await supabaseAdmin
      .from('users')
      .update({ status: 'rejected', rejection_reason: reason, updated_at: new Date().toISOString() })
      .eq('id', targetUser.id)
      .select('id, full_name, email, tenant_id, status')
      .single();

    if (updateError || !rejectedUser) {
      sendError(res, `Failed to reject user: ${updateError?.message || 'No user was updated.'}`, 500);
      return;
    }
    
    // Send Rejection Email
    if (rejectedUser.email) {
      const htmlMsg = '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;"><div style="background-color: #091d64; padding: 24px; text-align: center;"><h1 style="color: #ffffff; margin: 0; font-size: 24px;">KABISIG</h1><p style="color: #93c5fd; margin: 4px 0 0 0; font-size: 14px;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p></div><div style="padding: 32px; background-color: #ffffff;"><h2 style="color: #ef4444; margin-top: 0;">Account Update</h2><p style="color: #334155; font-size: 16px; line-height: 1.6;">Hello,</p><p style="color: #334155; font-size: 16px; line-height: 1.6;">We regret to inform you that your KABISIG Youth Constituent account application has been <strong>REJECTED</strong> by your SK Chairperson.</p><p style="color: #334155; font-size: 16px; line-height: 1.6;">This may be due to incomplete information or residency verification issues. Please contact your SK Chairperson directly to appeal or clarify your application.</p></div><div style="background-color: #f8fafc; padding: 16px; text-align: center; border-top: 1px solid #e2e8f0;"><p style="color: #94a3b8; font-size: 12px; margin: 0;">&copy; 2026 KABISIG. All rights reserved.</p></div></div>';
      await sendEmail(rejectedUser.email, 'KABISIG Account Rejected', htmlMsg);
    }
    

    await recordAuditLog({
      tenantId: targetUser.tenant_id,
      userId: admin.id,
      action: 'REJECT_USER',
      entityName: 'users',
      entityId: targetUser.id,
      details: { reason },
      ipAddress: req.ip || null,
    });

    sendSuccess(res, rejectedUser, 'User application rejected.');
  }
);
// POST /api/auth/login
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  const parseResult = LoginSchema.safeParse(req.body);
  if (!parseResult.success) {
    sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
    return;
  }

  const { email, password } = parseResult.data;

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.session) {
    sendError(res, error?.message || 'Invalid login credentials.', 401);
    return;
  }

  // Block suspended users from logging in
  const { data: publicUser, error: userStatusError } = await supabaseAdmin
    .from('users')
    .select('id, role_id, tenant_id, status, suspension_reason')
    .eq('id', data.user.id)
    .single();

  if (userStatusError || !publicUser) {
    sendError(res, `Failed to verify account status: ${userStatusError?.message || 'User profile not found.'}`, 500);
    return;
  }

  if (String(publicUser.status || '').toLowerCase() === 'pending' && Number(publicUser.role_id) !== 4) {
    sendError(res, 'Your account is pending approval.', 403);
    return;
  }

  if (Number(publicUser.role_id) === 4) {
    const { data: youthProfile } = await supabaseAdmin
      .from('resident_profile')
      .select('verification_status')
      .eq('user_id', publicUser.id)
      .maybeSingle();
    const youthPending = String(publicUser.status || '').toLowerCase() === 'pending'
      || String(youthProfile?.verification_status || '').toLowerCase() === 'pending';
    if (youthPending) {
      await supabase.auth.admin.signOut(data.session.access_token);
      sendError(
        res,
        'Your account is pending approval. Please wait for your Barangay Chairperson to verify your account before logging in.',
        403
      );
      return;
    }
  }

  if (publicUser.status === 'suspended') {
    sendError(res, `Your account is suspended. Reason: ${publicUser.suspension_reason || 'Violation of guidelines'}. Please contact the SK Chairperson to appeal.`, 403);
    return;
  }

  const { data: profile } = await supabaseAdmin
    .from('users')
    .select('*, roles(role_name), barangay(name), resident_profile!resident_profile_user_id_fkey(*)')
    .eq('id', data.user.id)
    .single();

  const userMeta = { ...(data.user.user_metadata || {}) };
  if (profile?.role_id === ROLE_IDS.SK_OFFICIAL) {
    const officialRole = await resolveSKOfficialRole(data.user.id, data.user, profile?.official_role);
    if (!officialRole) {
      sendError(
        res,
        'Your SK Official position is not configured. Please contact the SK Federation President to correct your account assignment.',
        403,
        { code: 'OFFICIAL_ROLE_UNCONFIGURED' }
      );
      return;
    }
    userMeta.official_role = officialRole;
  }
  const enrichedUser = {
    ...(profile || data.user),
    role_id: publicUser.role_id,
    tenant_id: publicUser.tenant_id,
    status: publicUser.status,
    user_metadata: userMeta,
  };

  sendSuccess(
    res,
    {
      token: data.session.access_token,
      refreshToken: data.session.refresh_token,
      user: enrichedUser,
    },
    'Login successful.'
  );
});

// POST /api/auth/refresh
router.post('/refresh', async (req: Request, res: Response): Promise<void> => {
  const refreshToken = typeof req.body?.refreshToken === 'string'
    ? req.body.refreshToken.trim()
    : typeof req.body?.refresh_token === 'string'
      ? req.body.refresh_token.trim()
      : '';
  if (!refreshToken) {
    sendError(res, 'Refresh token is required.', 400);
    return;
  }

  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) {
    sendError(res, 'Session refresh failed. Please sign in again.', 401);
    return;
  }

  sendSuccess(res, {
    token: data.session.access_token,
    refreshToken: data.session.refresh_token,
  }, 'Session refreshed.');
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req: Request, res: Response): Promise<void> => {
  const parseResult = ForgotPasswordSchema.safeParse(req.body);
  if (!parseResult.success) {
    sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
    return;
  }

  const { email, redirectTo } = parseResult.data;
  const finalRedirect = redirectTo || ((process.env.FRONTEND_URL || 'https://kabisig-naga.vercel.app') + '/reset-password');

  // 1. Generate recovery link via Supabase Admin
  const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: 'recovery',
    email: email.trim().toLowerCase(),
    options: { redirectTo: finalRedirect }
  });

  if (linkError || !linkData?.properties?.action_link) {
    console.error('[FORGOT-PASSWORD] generateLink failed:', linkError?.message);
    const { error: fallbackErr } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: finalRedirect });
    if (fallbackErr) {
      sendError(res, fallbackErr.message, 400);
      return;
    }
    sendSuccess(res, null, 'Password reset link sent (via Supabase fallback).');
    return;
  }

  const resetLink = linkData.properties.action_link;

  // 2. Send email via Brevo API
    const brevoHtml = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background-color: #091d64; padding: 32px 20px; text-align: center;">
        <h1 style="color: #ffffff; margin: 0 0 8px 0; font-size: 28px;">KABISIG</h1>
        <p style="color: #e2e8f0; font-size: 14px; margin: 0;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p>
      </div>
      <div style="padding: 32px; text-align: left;">
        <h2 style="color: #091d64; margin-top: 0; font-size: 20px;">Password Reset Request</h2>
        <p style="color: #334155; line-height: 1.6; font-size: 14px;">We received a request to reset the password for your KABISIG account.</p>
        <p style="color: #334155; line-height: 1.6; font-size: 14px;">Click the button below to set a new password. This link is valid for 1 hour.</p>
        <div style="text-align: center; margin: 32px 0;">
          <a href="${resetLink}" style="background-color: #091d64; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block; font-size: 16px;">Reset Password</a>
        </div>
        <p style="color: #64748b; font-size: 12px; margin-bottom: 0;">If you did not request this, you can safely ignore this email.</p>
      </div>
      <div style="background-color: #f8fafc; padding: 16px; text-align: center; border-top: 1px solid #e2e8f0;">
        <p style="color: #94a3b8; font-size: 11px; margin: 0;">© 2026 KABISIG. All rights reserved.</p>
      </div>
    </div>`;
  try {
    const emailHtml = '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px;"><h1 style="color: #091d64; margin: 0 0 8px 0;">KABISIG</h1><p style="color: #64748b; font-size: 12px; margin: 0 0 24px 0;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p><h2 style="color: #091d64;">Reset Your Password</h2><p style="color: #334155; line-height: 1.6;">We received a request to reset your KABISIG account password. Click the button below to set a new password:</p><div style="text-align: center; margin: 24px 0;"><a href="' + resetLink + '" style="background-color: #091d64; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Reset Password</a></div><p style="color: #94a3b8; font-size: 11px;">If you did not request this, please ignore this email.</p></div>';

    const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'api-key': process.env.BREVO_API_KEY || ''
      },
      body: JSON.stringify({
        sender: { name: 'KABISIG', email: process.env.BREVO_SENDER_EMAIL || 'noreply@kabisig.com' },
        to: [{ email: email }],
        subject: 'Reset Your KABISIG Password',
        htmlContent: brevoHtml
      })
    });

    if (!brevoRes.ok) {
      const errText = await brevoRes.text();
      throw new Error(errText);
    }
    sendSuccess(res, null, 'Password reset instructions sent to your email.');
  } catch (mailErr: any) {
    console.error('Brevo email failed:', mailErr.message);
    sendError(res, 'Failed to send email. Please try again later.', 500);
  }
});

// POST /api/auth/register-official
const RegisterOfficialSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: SecurePasswordSchema,
  full_name: z.string().min(2, 'Full name is required'),
  barangay_id: z.string().uuid('Valid Barangay ID is required'),
  role: z.string().default('SK_OFFICIAL'),
 phone: z.string().regex(/^09\d{9}$/, 'Phone must be 11 digits starting with 09').optional(),
});

router.post('/register-official', async (_req: Request, res: Response): Promise<void> => {
  sendError(
    res,
    'SK Officials are now invited directly by the SK Federation President. Please contact your SK Federation President to receive your setup link.',
    403
  );
});

// GET /api/auth/check-chairperson-invite - Return invitation guidance without exposing account status
router.get('/check-chairperson-invite', async (req: Request, res: Response): Promise<void> => {
  const emailParam = req.query.email as string | undefined;
  if (!emailParam) {
    sendError(res, 'Email query parameter is required.', 400);
    return;
  }
  sendSuccess(
    res,
    null,
    'If a Chairperson invitation exists for this email, use the link sent to the invited email address to complete setup.'
  );
});

// POST /api/auth/setup-chairperson-password - Chairperson creates password and confirm password
const SetupPhoneSchema = z.string()
  .transform(value => value.replace(/[\s-]/g, ''))
  .refine(value => /^09\d{9}$/.test(value), {
    message: 'Mobile number must be exactly 11 digits and start with 09',
  });

const SetupChairpersonPasswordSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: SecurePasswordSchema,
  confirmPassword: z.string(),
  full_name: z.string().optional(),
  first_name: z.string().max(100).optional(),
  middle_name: z.string().max(100).optional().nullable(),
  last_name: z.string().max(100).optional(),
  suffix: z.string().max(20).optional().nullable(),
  phone: SetupPhoneSchema.optional().nullable(),
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Birthdate must be formatted as YYYY-MM-DD').optional(),
  sex: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  address: z.string().min(3).max(500).optional(),
});

router.post('/setup-chairperson-password', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  const authenticatedUser = (req as AuthRequest).user;
  if (!authenticatedUser) {
    sendError(res, 'A valid account invitation session is required.', 401);
    return;
  }
  if (authenticatedUser.app_metadata.setup_completed === true) {
    sendError(res, 'This link has already been used', 400);
    return;
  }

  const parseResult = SetupChairpersonPasswordSchema.safeParse(req.body);
  if (!parseResult.success) {
    console.error('=== ZOD SETUP VALIDATION FAILED ===');
    console.error(JSON.stringify(parseResult.error.flatten().fieldErrors, null, 2));
    console.error('===================================');

    res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: parseResult.error.flatten().fieldErrors,
    });
    return;
  }

  const { email, password, confirmPassword, full_name, first_name, middle_name, last_name, suffix, phone, birthdate, sex, address } = parseResult.data;
  if (birthdate && new Date(birthdate) > new Date()) {
    sendError(res, 'Birthdate cannot be in the future.', 400);
    return;
  }
  if (password !== confirmPassword) {
    sendError(res, 'Password and Confirm Password do not match.', 400);
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const setupAccessToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice('Bearer '.length)
    : '';
  if (!setupAccessToken) {
    sendError(res, 'A valid account invitation session is required.', 401);
    return;
  }
  const { data: setupAuthData, error: setupAuthError } = await supabaseAdmin.auth.getUser(setupAccessToken);
  const setupAuthUser = setupAuthData.user;
  if (
    setupAuthError
    || !setupAuthUser
    || setupAuthUser.id !== authenticatedUser.id
    || setupAuthUser.email?.toLowerCase() !== normalizedEmail
  ) {
    sendError(
      res,
      setupAuthError?.message || 'A valid account invitation session is required.',
      401,
      setupAuthError
    );
    return;
  }
  const { data: existingUser } = await supabaseAdmin
    .from('users')
    .select('id, tenant_id, role_id, full_name, first_name, middle_name, last_name, suffix, status, setup_completed, barangay(name)')
    .eq('email', normalizedEmail)
    .maybeSingle();

  const tenantId = existingUser?.tenant_id;
  if (
    !existingUser ||
    existingUser.id !== setupAuthUser.id ||
    Number(existingUser.role_id) !== ROLE_IDS.BARANGAY_ADMIN ||
    !tenantId ||
    String(setupAuthUser.user_metadata?.tenant_id) !== String(tenantId)
  ) {
    sendError(res, 'No Chairperson invitation found for this email. Contact the SK Federation President.', 403);
    return;
  }
  const isPendingChairpersonSetup =
    ['pending', 'pending_invite'].includes(String(existingUser.status).toLowerCase())
    || existingUser.setup_completed === false;
  if (
    Number(setupAuthUser.user_metadata?.role_id) !== ROLE_IDS.BARANGAY_ADMIN
    || !isPendingChairpersonSetup
  ) {
    sendError(res, 'This invitation is not valid for account setup.', 400);
    return;
  }
  const userId = setupAuthUser.id;

  const resolvedName = resolveName({
    payload: { first_name, middle_name, last_name, suffix, full_name },
    existing: existingUser
      ? {
          first_name: (existingUser as any).first_name,
          middle_name: (existingUser as any).middle_name,
          last_name: (existingUser as any).last_name,
          suffix: (existingUser as any).suffix,
          full_name: existingUser.full_name,
        }
      : null,
    placeholders: ['Pending Chairperson', 'Pending Invitation'],
    fallback: { first_name: 'SK', last_name: 'Chairperson' },
  });
  // Rule #1 (Hon. scope): Chairpersons always carry the Honorific.
  const _baseChairName = resolvedName.full_name || 'SK Chairperson';
  const cleanFullName = _baseChairName.startsWith('Hon.') ? _baseChairName : 'Hon. ' + _baseChairName;

  const setupUserMetadata = {
    ...setupAuthUser.user_metadata,
    tenant_id: tenantId,
    role_id: ROLE_IDS.BARANGAY_ADMIN,
    role: 'Barangay Admin',
    full_name: cleanFullName,
    first_name: resolvedName.first_name,
    middle_name: resolvedName.middle_name,
    last_name: resolvedName.last_name,
    suffix: resolvedName.suffix,
    must_set_password: false,
  };
  let updateErr: Error | null = null;
  try {
    const updateResult = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
    });
    updateErr = updateResult.error;
  } catch (err: unknown) {
    console.error('Setup Error:', err);
    const message = err instanceof Error
      ? err.message
      : 'Setup failed. The link may be expired or already used.';
    sendError(res, message, 400, err);
    return;
  }
  if (updateErr) {
    console.error('Setup Error:', updateErr);
    sendError(res, updateErr.message || 'Setup failed. The link may be expired or already used.', 400, updateErr);
    return;
  }

  // Update public.users
  const { error: userUpsertErr } = await supabaseAdmin.from('users').upsert(
    {
      id: userId,
      tenant_id: tenantId,
      role_id: ROLE_IDS.BARANGAY_ADMIN,
      full_name: cleanFullName,
              first_name: resolvedName.first_name,
              middle_name: resolvedName.middle_name,
              last_name: resolvedName.last_name,
              suffix: resolvedName.suffix,
      email: normalizedEmail,
      phone: phone || null,
      status: 'active',
      official_role: 'SK Chairperson',
      setup_completed: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (userUpsertErr) {
    sendError(res, `Failed to update users table: ${userUpsertErr.message}`, 500, userUpsertErr);
    return;
  }

  // Ensure resident_profile exists with valid birthdate so App.tsx routes straight to Chairperson's Dashboard
  const profileBirthdate = birthdate || '2001-01-01';   const profileSex = sex || 'Female';   const profileAddress = address || 'Barangay Hall, Naga City'; 
  const { error: profileUpsertErr } = await supabaseAdmin.from('resident_profile').upsert(
    {
      user_id: userId,
      tenant_id: tenantId,
      birthdate: profileBirthdate,
      sex: profileSex,
      address: profileAddress,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (profileUpsertErr) {
    sendError(res, `Failed to update resident profile: ${profileUpsertErr.message}`, 500, profileUpsertErr);
    return;
  }

  // Record Audit Log
  await recordAuditLog({
    tenantId,
    userId,
    action: 'CHAIRPERSON_PASSWORD_SETUP',
    entityName: 'users',
    entityId: userId,
    details: {
      email: normalizedEmail,
      full_name: cleanFullName,
              first_name: resolvedName.first_name,
              middle_name: resolvedName.middle_name,
              last_name: resolvedName.last_name,
              suffix: resolvedName.suffix,
      status: 'active',
    },
    ipAddress: req.ip || null,
  });

  let completionErr: Error | null = null;
  try {
    const completionResult = await supabaseAdmin.auth.admin.updateUserById(userId, {
      user_metadata: { ...setupUserMetadata, setup_completed: true },
      app_metadata: { ...setupAuthUser.app_metadata, setup_completed: true },
    });
    completionErr = completionResult.error;
  } catch (err: unknown) {
    console.error('Setup completion error:', err);
    sendError(
      res,
      err instanceof Error ? err.message : 'Failed to mark account setup as complete.',
      400,
      err
    );
    return;
  }
  if (completionErr) {
    console.error('Setup completion error:', completionErr);
    sendError(res, completionErr.message || 'Failed to mark account setup as complete.', 400, completionErr);
    return;
  }

  const { error: publicSetupError } = await supabaseAdmin
    .from('users')
    .update({ official_role: 'SK Chairperson', setup_completed: true })
    .eq('id', userId);
  if (publicSetupError) {
    sendError(res, `Failed to save Chairperson setup state: ${publicSetupError.message}`, 500);
    return;
  }

  // Authenticate session to obtain access token
  const { data: sessionData, error: signInErr } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (signInErr || !sessionData?.session) {
    sendError(res, signInErr?.message || 'Password configured, but could not start session. Please sign in.', 400);
    return;
  }

  // Retrieve complete user profile
  const { data: profile } = await supabaseAdmin
    .from('users')
    .select('*, roles(role_name), barangay(name, city, district), resident_profile!resident_profile_user_id_fkey(*)')
    .eq('id', userId)
    .single();

  const enrichedUser = {
    ...(profile || {}),
    id: userId,
    email: normalizedEmail,
    full_name: cleanFullName,
              first_name: resolvedName.first_name,
              middle_name: resolvedName.middle_name,
              last_name: resolvedName.last_name,
              suffix: resolvedName.suffix,
    role_id: ROLE_IDS.BARANGAY_ADMIN,
    tenant_id: tenantId,
    status: 'active',
    user_metadata: {
      tenant_id: tenantId,
      role_id: ROLE_IDS.BARANGAY_ADMIN,
      role: 'Barangay Admin',
      full_name: cleanFullName,
              first_name: resolvedName.first_name,
              middle_name: resolvedName.middle_name,
              last_name: resolvedName.last_name,
              suffix: resolvedName.suffix,
              setup_completed: true,
    },
    resident_profile: {
      birthdate: '2001-01-01',
      sex: 'Female',
      address: 'Barangay Hall, Naga City',
    },
  };

  sendSuccess(
    res,
    {
      token: sessionData.session.access_token,
      refreshToken: sessionData.session.refresh_token,
      user: enrichedUser,
    },
    'Chairperson password configured successfully! Redirecting to Chairperson Dashboard...'
  );
});

// POST /api/auth/setup-official-password - SK Official creates password
const SetupOfficialPasswordSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: SecurePasswordSchema,
  confirmPassword: z.string(),
  full_name: z.string().optional(),
  official_role: z.string().default('SK Kagawad'),
  first_name: z.string().max(100).optional(),
  middle_name: z.string().max(100).optional().nullable(),
  last_name: z.string().max(100).optional(),
  suffix: z.string().max(20).optional().nullable(),
  phone: SetupPhoneSchema,
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Birthdate must be formatted as YYYY-MM-DD'),
  sex: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  address: z.string().min(3).max(500),
});

router.post('/setup-official-password', async (req: Request, res: Response): Promise<void> => {
  const parseResult = SetupOfficialPasswordSchema.safeParse(req.body);
  if (!parseResult.success) {
    console.error('=== ZOD SETUP VALIDATION FAILED ===');
    console.error(JSON.stringify(parseResult.error.flatten().fieldErrors, null, 2));
    console.error('===================================');

    res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: parseResult.error.flatten().fieldErrors,
    });
    return;
  }

  const { email, password, confirmPassword, full_name, official_role, first_name, middle_name, last_name, suffix, phone, birthdate, sex, address } = parseResult.data;
  if (birthdate && new Date(birthdate) > new Date()) {
    sendError(res, 'Birthdate cannot be in the future.', 400);
    return;
  }
  if (password !== confirmPassword) {
    sendError(res, 'Password and Confirm Password do not match.', 400);
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const setupAccessToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice('Bearer '.length)
    : '';
  if (!setupAccessToken) {
    sendError(res, 'A valid account invitation session is required.', 401);
    return;
  }
  const { data: setupAuthData, error: setupAuthError } = await supabaseAdmin.auth.getUser(setupAccessToken);
  const setupAuthUser = setupAuthData.user;
  if (setupAuthError || !setupAuthUser || setupAuthUser.email?.toLowerCase() !== normalizedEmail) {
    sendError(
      res,
      setupAuthError?.message || 'A valid account invitation session is required.',
      401,
      setupAuthError
    );
    return;
  }
  const { data: existingUser } = await supabaseAdmin
    .from('users')
    .select('id, tenant_id, role_id, full_name, first_name, middle_name, last_name, suffix, status, setup_completed, barangay(name)')
    .eq('email', normalizedEmail)
    .maybeSingle();

  const tenantId = existingUser?.tenant_id;
  if (
    !existingUser ||
    existingUser.id !== setupAuthUser.id ||
    Number(existingUser.role_id) !== ROLE_IDS.SK_OFFICIAL ||
    !tenantId ||
    String(setupAuthUser.user_metadata?.tenant_id) !== String(tenantId)
  ) {
    sendError(res, 'No SK Official invitation found for this email. Please contact your SK Federation President.', 403);
    return;
  }
  const isPendingOfficialSetup =
    ['pending', 'pending_invite'].includes(String(existingUser.status).toLowerCase())
    || existingUser.setup_completed === false;
  if (
    Number(setupAuthUser.user_metadata?.role_id) !== ROLE_IDS.SK_OFFICIAL
    || !isPendingOfficialSetup
  ) {
    sendError(res, 'This invitation is not valid for account setup.', 400);
    return;
  }
  const userId = setupAuthUser.id;

  const resolvedName = resolveName({
    payload: { first_name, middle_name, last_name, suffix, full_name },
    existing: existingUser
      ? {
          first_name: (existingUser as any).first_name,
          middle_name: (existingUser as any).middle_name,
          last_name: (existingUser as any).last_name,
          suffix: (existingUser as any).suffix,
          full_name: existingUser.full_name,
        }
      : null,
    placeholders: ['Pending Invitation'],
    fallback: { first_name: 'SK', last_name: 'Official' },
  });
  const cleanFullName = resolvedName.full_name || 'SK Official';

  // Honorific scope: only SK Kagawad among SK_OFFICIAL sub-roles.
  // Chairperson (role_id=2) is handled separately in barangay.routes.ts.
  const _isKagawadRole = String(official_role || '').toLowerCase().includes('kagawad');
  const displayName = _isKagawadRole
    ? (cleanFullName.startsWith('Hon.') ? cleanFullName : 'Hon. ' + cleanFullName)
    : cleanFullName.replace(/^Hon\.\s+/, '');

  const userMetadata = {
    tenant_id: tenantId,
    role_id: ROLE_IDS.SK_OFFICIAL,
    role: 'SK Official',
    official_role: official_role,
    full_name: displayName,
    first_name: resolvedName.first_name,
    middle_name: resolvedName.middle_name,
    last_name: resolvedName.last_name,
    suffix: resolvedName.suffix,
    must_set_password: false,
    setup_completed: false,
  };

  let updateErr: Error | null = null;
  try {
    const updateResult = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
    });
    updateErr = updateResult.error;
  } catch (err: unknown) {
    console.error('Setup Error:', err);
    const message = err instanceof Error
      ? err.message
      : 'Setup failed. The link may be expired or already used.';
    sendError(res, message, 400, err);
    return;
  }
  if (updateErr) {
    console.error('Setup Error:', updateErr);
    sendError(res, updateErr.message || 'Setup failed. The link may be expired or already used.', 400, updateErr);
    return;
  }

  const { error: userUpsertErr } = await supabaseAdmin.from('users').upsert(
    {
      id: userId,
      tenant_id: tenantId,
      role_id: ROLE_IDS.SK_OFFICIAL,
      full_name: displayName,
      first_name: resolvedName.first_name,
      middle_name: resolvedName.middle_name,
      last_name: resolvedName.last_name,
      suffix: resolvedName.suffix,
      email: normalizedEmail,
      phone,
      status: 'active',
      official_role,
      setup_completed: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (userUpsertErr) {
    sendError(res, `Failed to update users table: ${userUpsertErr.message}`, 500, userUpsertErr);
    return;
  }

  const { error: profileUpsertErr } = await supabaseAdmin.from('resident_profile').upsert(
    {
      user_id: userId,
      tenant_id: tenantId,
      birthdate,
      sex,
      address,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (profileUpsertErr) {
    sendError(res, `Failed to update resident profile: ${profileUpsertErr.message}`, 500, profileUpsertErr);
    return;
  }

  await recordAuditLog({
    tenantId,
    userId,
    action: 'SK_OFFICIAL_PASSWORD_SETUP',
    entityName: 'users',
    entityId: userId,
    details: { email: normalizedEmail, full_name: displayName, official_role, status: 'active' },
    ipAddress: req.ip || null,
  });

  let completionErr: Error | null = null;
  try {
    const completionResult = await supabaseAdmin.auth.admin.updateUserById(userId, {
      user_metadata: { ...setupAuthUser.user_metadata, ...userMetadata, setup_completed: true },
      app_metadata: { ...setupAuthUser.app_metadata, setup_completed: true },
    });
    completionErr = completionResult.error;
  } catch (err: unknown) {
    console.error('Setup completion error:', err);
    sendError(
      res,
      err instanceof Error ? err.message : 'Failed to mark account setup as complete.',
      400,
      err
    );
    return;
  }
  if (completionErr) {
    console.error('Setup completion error:', completionErr);
    sendError(res, completionErr.message || 'Failed to mark account setup as complete.', 400, completionErr);
    return;
  }
  userMetadata.setup_completed = true;

  const { error: publicSetupError } = await supabaseAdmin
    .from('users')
    .update({ official_role, setup_completed: true })
    .eq('id', userId);
  if (publicSetupError) {
    sendError(res, `Failed to save SK Official setup state: ${publicSetupError.message}`, 500);
    return;
  }

  const { data: sessionData, error: signInErr } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (signInErr || !sessionData?.session) {
    sendError(res, signInErr?.message || 'Password configured, but could not start session. Please sign in.', 400);
    return;
  }

  const { data: profile } = await supabaseAdmin
    .from('users')
    .select('*, roles(role_name), barangay(name, city, district), resident_profile!resident_profile_user_id_fkey(*)')
    .eq('id', userId)
    .single();

  const enrichedUser = {
    ...(profile || {}),
    id: userId,
    email: normalizedEmail,
    full_name: displayName,
    first_name: resolvedName.first_name,
    middle_name: resolvedName.middle_name,
    last_name: resolvedName.last_name,
    suffix: resolvedName.suffix,
    role_id: ROLE_IDS.SK_OFFICIAL,
    tenant_id: tenantId,
    status: 'active',
    user_metadata: userMetadata,
    resident_profile: {
      birthdate: '2001-01-01',
      sex: 'Female',
      address: 'Barangay Hall, Naga City',
    },
  };

  sendSuccess(
    res,
    {
      token: sessionData.session.access_token,
      refreshToken: sessionData.session.refresh_token,
      user: enrichedUser,
    },
    'SK Official password configured successfully! Redirecting to SK Official Dashboard...'
  );
});
// GET /api/auth/me - Get current user profile
router.get('/me', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthRequest).user!;
  const { data: profile } = await supabaseAdmin
    .from('users')
    .select('*, roles(role_name), barangay(name, city, district), resident_profile!resident_profile_user_id_fkey(*)')
    .eq('id', user.id)
    .single();

  const { data: authData } = await supabaseAdmin.auth.admin.getUserById(user.id);
  const userMeta = { ...(authData?.user?.user_metadata || {}) };
  if (profile?.role_id === ROLE_IDS.SK_OFFICIAL && authData?.user) {
    const officialRole = await resolveSKOfficialRole(user.id, authData.user, profile?.official_role);
    if (!officialRole) {
      sendError(
        res,
        'Your SK Official position is not configured. Please contact the SK Federation President to correct your account assignment.',
        403,
        { code: 'OFFICIAL_ROLE_UNCONFIGURED' }
      );
      return;
    }
    userMeta.official_role = officialRole;
  }

  const avatarUrl = await resolveAvatarUrl(profile?.avatar_url);
  sendSuccess(res, { ...(profile || user), avatar_url: avatarUrl ?? null, user_metadata: userMeta }, 'User profile retrieved.');
});

// POST /api/auth/logout
router.post('/logout', async (req: Request, res: Response): Promise<void> => {
  const token = req.headers.authorization?.split(' ')[1];
  if (token) {
    await supabase.auth.admin.signOut(token);
  }
  sendSuccess(res, null, 'Logged out successfully.');
});

export default router;

// Helper to send emails via Brevo API
