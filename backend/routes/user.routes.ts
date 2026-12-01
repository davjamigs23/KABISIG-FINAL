import express from 'express';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import QRCode from 'qrcode';
import { supabaseAdmin, recordAuditLog } from '../services/supabase.service.js';

import { resolveAvatarUrl } from '../services/avatar.service.js';
import { sendSuccess, sendError } from '../utils/response.js';
import {authenticateUser, requireActiveUser, requireRoles} from '../middleware/auth.js';
import type { AuthRequest } from '../types/database.types.js';
import { resolveName, splitFullName } from '../utils/name.js';
import { sendEmail as sendBrevoEmail } from '../utils/email.js';

const router = express.Router();

function getFallbackDigitalYouthId(
  userId: string,
  user: { role_id?: number | null; is_demoted?: boolean | null }
): string {
  const isSkOfficial = user.role_id === 2 || user.role_id === 3 || user.is_demoted === true;
  const prefix = isSkOfficial ? 'SK' : user.role_id === 4 ? 'KK' : 'SK';
  return `${prefix}-2026-${userId.slice(0, 4)}`;
}

function isYouthProfileLocked(profile: {
  role_id: number;
  status: string | null;
  is_demoted: boolean | null;
  has_edited_profile: boolean | null;
  verification_status?: string | null;
}): boolean {
  const isInDemotionCompletion = profile.is_demoted === true && profile.has_edited_profile !== true;
  return profile.role_id === 4
    && (profile.status === 'approved' || profile.status === 'active' || profile.verification_status === 'verified')
    && !isInDemotionCompletion;
}

function normalizeAvatarReference(value: unknown): string {
  const reference = typeof value === 'string' ? value.trim() : '';
  const marker = '/avatars/';
  const markerIndex = reference.indexOf(marker);
  const storagePath = reference.slice(markerIndex + marker.length).split('?')[0] || '';
  return markerIndex >= 0
    ? storagePath.replace(/%2F/gi, '/')
    : reference;
}

function sendLockedFieldsError(res: Response, blockedFields: string[]): void {
  res.status(403).json({
    success: false,
    message: 'Verified youth profiles are read-only.',
    blocked_fields: blockedFields,
    timestamp: new Date().toISOString(),
  });
}

router.get(
  '/federation-president',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SUPER_ADMIN'),
  async (_req: Request, res: Response): Promise<void> => {
    const { data: president, error } = await supabaseAdmin
      .from('users')
      .select('full_name')
      .eq('role_id', 1)
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      sendError(res, `Failed to retrieve the SK Federation President: ${error.message}`, 500);
      return;
    }
    if (!president?.full_name) {
      sendError(res, 'No active SK Federation President is configured.', 404);
      return;
    }

    sendSuccess(res, { full_name: president.full_name }, 'SK Federation President retrieved.');
  }
);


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

const BulkYouthReviewSchema = z.object({
  user_ids: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(1).max(1000).optional(),
}).superRefine((value, context) => {
  if (new Set(value.user_ids).size !== value.user_ids.length) {
    context.addIssue({ code: 'custom', message: 'User IDs must be unique.', path: ['user_ids'] });
  }
});

function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

router.put(
  '/bulk-approve',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const parsed = BulkYouthReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 'Validation failed', 400, parsed.error.flatten().fieldErrors);
      return;
    }

    const admin = (req as AuthRequest).user!;
    if (admin.role_id !== 2) {
      sendError(res, 'Only the Barangay Chairperson can review youth applications.', 403);
      return;
    }
    if (!admin.tenant_id) {
      sendError(res, 'A Barangay tenant is required to review youth applications.', 403);
      return;
    }

    const { user_ids: userIds, action } = parsed.data;
    const reason = parsed.data.reason || 'Rejected by Barangay Chairperson.';
    const { data: targets, error: targetsError } = await supabaseAdmin
      .from('users')
      .select('id, tenant_id, role_id, full_name, email, status, is_demoted, resident_profile!resident_profile_user_id_fkey(verification_status, id_type, id_number, id_document_path)')
      .eq('tenant_id', admin.tenant_id)
      .eq('role_id', 4)
      .in('id', userIds);

    if (targetsError) {
      sendError(res, `Failed to retrieve selected youth applications: ${targetsError.message}`, 500);
      return;
    }
    if (!targets || targets.length !== userIds.length) {
      sendError(res, 'One or more selected youth applications are not in your Barangay.', 403);
      return;
    }
    if (targets.some(target => target.status === 'active')) {
      sendError(res, 'Active youth accounts cannot be included in bulk review.', 400);
      return;
    }

    const reviewPayload: Array<{ user_id: string; digital_youth_id: string; qr_code_url: string }> = [];
    if (action === 'approve') {
      for (const target of targets) {
        const joinedProfile = target.resident_profile;
        const resident = Array.isArray(joinedProfile) ? joinedProfile[0] : joinedProfile;
        if (!resident || resident.verification_status === 'not_submitted' || !resident.id_document_path) {
          sendError(
            res,
            `Cannot approve ${target.full_name || 'a selected youth'}: an ID document must be submitted and available.`,
            400,
            { code: 'ID_DOCUMENT_MISSING', user_id: target.id },
          );
          return;
        }

        const digitalYouthId = `${Number(target.role_id) === 4 && target.is_demoted !== true ? 'KK' : 'SK'}-${new Date().getFullYear()}-${target.id.slice(0, 4)}`;
        const qrPayload = JSON.stringify({
          digital_youth_id: digitalYouthId,
          user_id: target.id,
          tenant_id: target.tenant_id,
          full_name: target.full_name,
          issued_at: new Date().toISOString(),
        });
        try {
          const qrCodeUrl = await QRCode.toDataURL(qrPayload, {
            errorCorrectionLevel: 'H',
            margin: 2,
            width: 300,
            color: { dark: '#1E3A8A', light: '#FFFFFF' },
          });
          reviewPayload.push({ user_id: target.id, digital_youth_id: digitalYouthId, qr_code_url: qrCodeUrl });
        } catch (error) {
          sendError(res, `Failed to generate a Digital Youth ID QR code: ${error instanceof Error ? error.message : String(error)}`, 500);
          return;
        }
      }
    }

    const { data: reviewed, error: reviewError } = await supabaseAdmin.rpc('review_youth_bulk', {
      p_user_ids: userIds,
      p_action: action,
      p_admin_id: admin.id,
      p_tenant_id: admin.tenant_id,
      p_review_payload: reviewPayload,
      p_reason: reason,
    });
    if (reviewError || !reviewed) {
      sendError(res, `Failed to review youth applications: ${reviewError?.message || 'Database operation returned no result.'}`, 500);
      return;
    }

    const auditAction = action === 'approve' ? 'BULK_APPROVE_YOUTH' : 'BULK_REJECT_YOUTH';
    await recordAuditLog({
      tenantId: admin.tenant_id,
      userId: admin.id,
      action: auditAction,
      entityName: 'users',
      details: { user_ids: userIds, reason: action === 'reject' ? reason : undefined },
      ipAddress: req.ip || null,
    });

    const frontendUrl = (process.env.FRONTEND_URL || 'https://kabisig-naga.vercel.app').replace(/\/+$/, '');
    const emailResults = await Promise.allSettled(targets.map(async target => {
      if (!target.email) return;
      const greeting = escapeEmailHtml(target.full_name || 'Youth Constituent');
      const message = action === 'approve'
        ? 'Your KABISIG Youth Constituent account has been approved. You can now sign in to access your Digital Youth ID and community programs.'
        : `Your KABISIG Youth Constituent application was not approved. Reason: ${escapeEmailHtml(reason)}`;
      const heading = action === 'approve' ? 'Account Approved' : 'Application Update';
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden"><div style="background:#091d64;padding:24px;text-align:center"><h1 style="color:#fff;margin:0">KABISIG</h1></div><div style="padding:28px"><h2 style="color:#091d64">${heading}</h2><p>Hello ${greeting},</p><p style="line-height:1.6">${message}</p>${action === 'approve' ? `<p style="text-align:center;margin:28px 0"><a href="${escapeEmailHtml(frontendUrl)}" style="background:#091d64;color:#fff;padding:12px 22px;text-decoration:none;border-radius:8px;font-weight:bold">Log in to KABISIG</a></p>` : ''}</div></div>`;
      await sendBrevoEmail(target.email, `KABISIG ${heading}`, html);
    }));
    const failedEmails = emailResults.filter(result => result.status === 'rejected');
    if (failedEmails.length > 0) {
      console.error(`[BULK YOUTH REVIEW] ${failedEmails.length} notification email(s) failed.`);
    }

    sendSuccess(res, reviewed, `${reviewed.length} youth application(s) ${action === 'approve' ? 'approved' : 'rejected'}.`);
  },
);

const CompleteProfileSchema = z.object({
  full_name: z.string().min(2, 'Full name must be at least 2 characters'),
  phone: z.string().optional(),
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Birthdate must be formatted as YYYY-MM-DD'),
  sex: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  address: z.string().min(3, 'Address is required'),
  password: z.string().optional(),
  confirmPassword: z.string().optional(),
  first_name: z.string().max(100).optional(),
  middle_name: z.string().max(100).optional().nullable(),
  last_name: z.string().max(100).optional(),
  suffix: z.string().max(20).optional().nullable(),
});

/**
 * PUT /api/users/complete-profile
 * First-time login profile completion for SK Chairpersons and newly provisioned users.
 * Updates public.users with personal name and contact info,
 * and upserts public.resident_profile with birthdate, sex, and residential address.
 */
router.put('/complete-profile', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  const parseResult = CompleteProfileSchema.safeParse(req.body);
  if (!parseResult.success) {
    sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
    return;
  }

  const { full_name, phone, birthdate, sex, address, password, confirmPassword, first_name, middle_name, last_name, suffix } = parseResult.data;
  const resolvedName = resolveName({
    payload: { first_name, middle_name, last_name, suffix, full_name },
    placeholders: ['Pending Chairperson', 'Pending Invitation'],
    fallback: { first_name: 'SK', last_name: 'Chairperson' },
  });
  const user = (req as AuthRequest).user!;

  // Honorific enforcement for Chairperson (role_id = 2)
  const _rawFullName = (resolvedName.full_name || full_name || '').trim();
  const _effectiveFullName = user.role_id === 2 && _rawFullName
    ? (_rawFullName.toLowerCase().startsWith('hon.') ? _rawFullName : `Hon. ${_rawFullName}`)
    : _rawFullName;

  if ((password || confirmPassword) && (!password || !confirmPassword)) {
    sendError(res, 'Please provide both password and confirm password.', 400);
    return;
  }

  if (password && confirmPassword && password !== confirmPassword) {
    sendError(res, 'Password and confirm password must match.', 400);
    return;
  }

  if (password) {
    const passwordCheck = SecurePasswordSchema.safeParse(password);
    if (!passwordCheck.success) {
      sendError(res, 'Invalid password format.', 400, passwordCheck.error.flatten().fieldErrors);
      return;
    }
  }

  const age = calculateAge(birthdate);
  if (user.role_id === 4 && (age < 15 || age > 30)) {
    sendError(
      res,
      `Youth Constituents must be between 15 and 30 years old. Calculated age is ${age}.`,
      422,
      { calculatedAge: age, requiredRange: '15-30' }
    );
    return;
  }

  // 2. Fetch current user from DB to obtain tenant_id if missing in token
  let tenantId = user.tenant_id;
  if (!tenantId) {
    const { data: dbUser } = await supabaseAdmin
      .from('users')
      .select('tenant_id')
      .eq('id', user.id)
      .single();
    if (dbUser?.tenant_id) {
      tenantId = dbUser.tenant_id;
    }
  }

  if (!tenantId) {
    sendError(res, 'User is not bound to a valid Naga City Barangay tenant.', 400);
    return;
  }

  // 3. Update public.users record
  const { error: userUpdateErr } = await supabaseAdmin
    .from('users')
    .update({
      full_name: _effectiveFullName,
      first_name: resolvedName.first_name || null,
      middle_name: resolvedName.middle_name || null,
      last_name: resolvedName.last_name || null,
      suffix: resolvedName.suffix || null,
      phone: phone ? phone.trim() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (userUpdateErr) {
    sendError(res, `Failed to update user profile: ${userUpdateErr.message}`, 500);
    return;
  }

  // 4. Upsert into public.resident_profile
  const { error: profileUpsertErr } = await supabaseAdmin
    .from('resident_profile')
    .upsert(
      {
        user_id: user.id,
        tenant_id: tenantId,
        birthdate,
        sex,
        address: address.trim(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

  if (profileUpsertErr) {
    sendError(res, `Failed to initialize resident profile: ${profileUpsertErr.message}`, 500);
    return;
  }

  // 5. Update auth user metadata and password in Supabase Auth
  try {
    const authUpdateData: Record<string, any> = {
      user_metadata: { full_name: _effectiveFullName, first_name: resolvedName.first_name, middle_name: resolvedName.middle_name, last_name: resolvedName.last_name, suffix: resolvedName.suffix },
    };

    if (password) {
      authUpdateData.password = password;
    }

    await supabaseAdmin.auth.admin.updateUserById(user.id, authUpdateData);
  } catch (authErr) {
    console.warn('Failed to update Supabase Auth user metadata/password:', authErr);
  }

  // 6. Record system audit log
  await recordAuditLog({
    tenantId,
    userId: user.id,
    action: 'COMPLETE_CHAIRPERSON_PROFILE',
    entityName: 'users',
    entityId: user.id,
    details: {
      full_name: _effectiveFullName,
      first_name: resolvedName.first_name || null,
      middle_name: resolvedName.middle_name || null,
      last_name: resolvedName.last_name || null,
      suffix: resolvedName.suffix || null,
      email: user.email,
      birthdate,
      sex,
      age,
    },
    ipAddress: req.ip || null,
  });

  // 7. Retrieve refreshed comprehensive profile
  const { data: updatedProfile } = await supabaseAdmin
    .from('users')
    .select('*, roles(role_name), barangay(name, city, district), resident_profile!resident_profile_user_id_fkey(birthdate, sex, address, digital_youth_id, qr_code_url)')
    .eq('id', user.id)
    .single();

  sendSuccess(
    res,
    updatedProfile || {
      id: user.id,
      full_name: _effectiveFullName,
      first_name: resolvedName.first_name || null,
      middle_name: resolvedName.middle_name || null,
      last_name: resolvedName.last_name || null,
      suffix: resolvedName.suffix || null,
      email: user.email,
      tenant_id: tenantId,
      phone: phone || null,
      role: user.role,
      role_id: user.role_id,
    },
    'Chairperson profile completed successfully. Full administrative access unlocked.'
  );
});

function normalizeEducationalStatus(level?: string | null): 'Elementary' | 'High School' | 'Vocational' | 'College' | 'Post-Graduate' | 'Out of School Youth' | null {
  if (!level) return null;
  const valid = ['Elementary', 'High School', 'Vocational', 'College', 'Post-Graduate', 'Out of School Youth'] as const;
  if (valid.includes(level as any)) return level as any;
  if (level.includes('High')) return 'High School';
  if (level.includes('College') || level.includes('Tertiary')) return 'College';
  if (level.includes('Vocational')) return 'Vocational';
  if (level.includes('Elementary')) return 'Elementary';
  if (level.includes('Post') || level.includes('Master') || level.includes('Doctor')) return 'Post-Graduate';
  if (level.includes('Out of School') || level.includes('OSY')) return 'Out of School Youth';
  return null;
}

function normalizeEmploymentStatus(status?: string | null): 'Employed' | 'Unemployed' | 'Self-Employed' | 'Student' | null {
  if (!status) return null;
  const valid = ['Employed', 'Unemployed', 'Self-Employed', 'Student'] as const;
  if (valid.includes(status as any)) return status as any;
  const lower = status.toLowerCase();
  if (lower.includes('student')) return 'Student';
  if (lower.includes('self')) return 'Self-Employed';
  if (lower.includes('unemploy') || lower.includes('out-of-school')) return 'Unemployed';
  if (lower.includes('employ') || lower.includes('working')) return 'Employed';
  return 'Student';
}

/**
 * PUT /api/users/profile
 * Updates Constituent / Youth Profile in public.users, public.resident_profile,
 * and permanently saves all 20 Katipunan ng Kabataan profile fields in Supabase Auth user_metadata.
 */
// Self-service: profile reads and updates use the authenticated user's ID, not a caller-supplied target.
router.put('/profile', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  const authUser = (req as any).user;
  if (authUser.role_id === 1 && req.body.email && req.body.email !== authUser.email) {
    sendError(res, 'Super Admin email cannot be changed.', 403); return;
  }
  try {
    const authenticatedUser = (req as AuthRequest).user!;
    const userId = authenticatedUser.id;
    const { data: user, error: userError } = await supabaseAdmin
      .from('users')
      .select('id, email, tenant_id, role_id, status, full_name, first_name, middle_name, last_name, suffix, suspension_reason, is_demoted, has_edited_profile, phone, avatar_url')
      .eq('id', userId)
      .maybeSingle();

    if (userError) {
      sendError(res, `Failed to retrieve authenticated user profile: ${userError.message}`, 500);
      return;
    }
    if (!user) {
      sendError(res, 'Authenticated user profile not found.', 404);
      return;
    }

    const body = req.body || {};
    for (const field of ['is_registered_voter', 'privacy_consent'] as const) {
      if (body[field] !== undefined && typeof body[field] !== 'boolean') {
        sendError(res, `${field} must be a boolean.`, 400);
        return;
      }
    }
    const scholarshipSource = body.scholarshipSource ?? body.scholarship_source;
    const scholarshipSourceDetail = body.scholarshipSourceDetail ?? body.scholarship_source_detail;
    const scholarshipStatus = body.scholarStatus ?? body.scholar_status;
    const validScholarshipSources = ['Government', 'Private', 'Academic', 'NGO', 'Other'];
    if (scholarshipSource && !validScholarshipSources.includes(scholarshipSource)) {
      sendError(res, 'Invalid scholarship source.', 400);
      return;
    }
    if (scholarshipStatus === 'Scholar' && scholarshipSource === 'Other' && !String(scholarshipSourceDetail || '').trim()) {
      sendError(res, 'Please specify the scholarship source.', 400);
      return;
    }

    const { data: existingProfile, error: existingProfileError } = await supabaseAdmin
      .from('resident_profile')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (existingProfileError) {
      sendError(res, `Failed to retrieve resident profile: ${existingProfileError.message}`, 500);
      return;
    }

    const isInDemotionCompletion = (user as any).is_demoted === true && (user as any).has_edited_profile !== true;
    const isVerifiedYouth = isYouthProfileLocked({
      role_id: user.role_id,
      status: user.status,
      is_demoted: user.is_demoted,
      has_edited_profile: user.has_edited_profile,
      verification_status: existingProfile?.verification_status,
    });
    const { data: authData, error: authLookupError } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (authLookupError) {
      sendError(res, `Failed to retrieve profile metadata: ${authLookupError.message}`, 500);
      return;
    }
    const currentMeta = authData?.user?.user_metadata || {};
    if (isVerifiedYouth) {
      const storedNameParts = splitFullName(user.full_name || '');
      const lockedFieldChanges: Array<{ field: string; submitted: unknown; stored: unknown }> = [
        { field: 'first_name', submitted: body.first_name, stored: user.first_name || storedNameParts.first_name },
        { field: 'middle_name', submitted: body.middle_name, stored: user.middle_name || storedNameParts.middle_name },
        { field: 'last_name', submitted: body.last_name, stored: user.last_name || storedNameParts.last_name },
        { field: 'suffix', submitted: body.suffix, stored: user.suffix || storedNameParts.suffix },
        { field: 'full_name', submitted: body.full_name ?? body.name, stored: user.full_name },
        { field: 'birthdate', submitted: body.birthdate, stored: existingProfile?.birthdate },
        { field: 'sex', submitted: body.sex, stored: existingProfile?.sex },
        { field: 'address', submitted: body.address, stored: existingProfile?.address },
        { field: 'zone', submitted: body.zone ?? body.purok, stored: existingProfile?.zone },
        { field: 'civil_status', submitted: body.civilStatus ?? body.civil_status ?? body.marital_status, stored: existingProfile?.civil_status ?? existingProfile?.marital_status ?? 'Single' },
        { field: 'youth_sector', submitted: body.youthSector ?? body.youth_sector, stored: existingProfile?.youth_sector },
        { field: 'id_type', submitted: body.idType ?? body.id_type, stored: existingProfile?.id_type },
        { field: 'id_number', submitted: body.idNumber ?? body.id_number, stored: existingProfile?.id_number },
        { field: 'phone', submitted: body.mobile ?? body.phone, stored: user.phone },
        { field: 'educational_status', submitted: body.educationalLevel ?? body.educational_status, stored: existingProfile?.educational_status },
        { field: 'employment_status', submitted: body.employmentStatus ?? body.employment_status, stored: existingProfile?.employment_status },
        { field: 'school', submitted: body.school, stored: existingProfile?.school },
        { field: 'course', submitted: body.course, stored: existingProfile?.course },
        { field: 'year_level', submitted: body.year ?? body.yearLevel ?? body.year_level, stored: existingProfile?.year_level },
        { field: 'guardian_name', submitted: body.guardianName ?? body.guardian_name, stored: existingProfile?.guardian_name },
        { field: 'guardian_contact', submitted: body.guardianContact ?? body.guardian_contact, stored: existingProfile?.guardian_contact },
        { field: 'scholar_status', submitted: body.scholarStatus ?? body.scholar_status, stored: existingProfile?.scholar_status },
        { field: 'scholarship_source', submitted: body.scholarshipSource ?? body.scholarship_source, stored: existingProfile?.scholarship_source },
        { field: 'scholarship_source_detail', submitted: body.scholarshipSourceDetail ?? body.scholarship_source_detail, stored: currentMeta.scholarshipSourceDetail },
        { field: 'scholarship_type', submitted: body.scholarshipType ?? body.scholarship_type, stored: currentMeta.scholarshipType },
        { field: 'email', submitted: body.email, stored: user.email },
        { field: 'profile_picture', submitted: body.profilePic ?? body.profile_picture, stored: user.avatar_url || currentMeta.profilePic },
      ];

      const blockedFields = lockedFieldChanges
        .filter(({ field, submitted, stored }) => {
          if (submitted === undefined) return false;
          if (field === 'profile_picture') {
            return normalizeAvatarReference(submitted) !== normalizeAvatarReference(stored);
          }
          return String(submitted ?? '').trim() !== String(stored ?? '').trim();
        })
        .map(({ field }) => field);
      if (blockedFields.length > 0) {
        sendLockedFieldsError(res, blockedFields);
        return;
      }
    }

    // 1. Update public.users
    const userUpdates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (
      body.name !== undefined
      || body.full_name !== undefined
      || body.first_name !== undefined
      || body.middle_name !== undefined
      || body.last_name !== undefined
      || body.suffix !== undefined
    ) {
      const _resolvedProfile = resolveName({
        payload: {
          first_name: body.first_name !== undefined ? body.first_name : user.first_name,
          middle_name: body.middle_name !== undefined ? body.middle_name : user.middle_name,
          last_name: body.last_name !== undefined ? body.last_name : user.last_name,
          suffix: body.suffix !== undefined ? body.suffix : user.suffix,
          full_name: body.full_name !== undefined ? body.full_name : body.name,
        },
        existing: {
          full_name: user.full_name || null,
          first_name: user.first_name || null,
          middle_name: user.middle_name || null,
          last_name: user.last_name || null,
          suffix: user.suffix || null,
        },
      });
      userUpdates.full_name = _resolvedProfile.full_name;
      userUpdates.first_name = _resolvedProfile.first_name || null;
      userUpdates.middle_name = _resolvedProfile.middle_name || null;
      userUpdates.last_name = _resolvedProfile.last_name || null;
      userUpdates.suffix = _resolvedProfile.suffix || null;
    }
    if (body.mobile !== undefined || body.phone !== undefined) {
      const submittedPhone = body.mobile !== undefined ? body.mobile : body.phone;
      userUpdates.phone = typeof submittedPhone === 'string' ? submittedPhone.trim() || null : null;
    }
    const { error: userUpdateError } = await supabaseAdmin.from('users').update(userUpdates).eq('id', userId);
    if (userUpdateError) {
      sendError(res, `Failed to update user profile: ${userUpdateError.message}`, 500);
      return;
    }

    // 2. Fetch or update resident_profile
    const { data: dbUser } = await supabaseAdmin
      .from('users')
      .select('tenant_id, email, full_name')
      .eq('id', userId)
      .single();

    let tenantId = dbUser?.tenant_id || existingProfile?.tenant_id || authenticatedUser.tenant_id;
    if (!tenantId && user.role_id === 1) {
      const { data: fallbackTenant, error: fallbackTenantError } = await supabaseAdmin
        .from('barangay')
        .select('id')
        .limit(1)
        .maybeSingle();
      if (fallbackTenantError) {
        sendError(res, `Failed to resolve a profile tenant for Super Admin: ${fallbackTenantError.message}`, 500);
        return;
      }
      tenantId = fallbackTenant?.id || null;
    }
    const birthdate = body.birthdate || existingProfile?.birthdate || '2005-01-01';
    const sex = body.sex || existingProfile?.sex || 'Female';
    const address = body.address || existingProfile?.address || 'Naga City';
    const rawEdu = body.educationalLevel || body.educational_status;
    const rawEmp = body.employmentStatus || body.employment_status;
    const normalizedEdu = normalizeEducationalStatus(rawEdu) || existingProfile?.educational_status;
    const normalizedEmp = normalizeEmploymentStatus(rawEmp) || existingProfile?.employment_status;
    const civilStatus = body.civilStatus || body.civil_status || existingProfile?.civil_status || existingProfile?.marital_status || null;

    const residentPayload: Record<string, any> = {
      school: body.school ?? undefined,
      course: body.course ?? undefined,
      year_level: body.year ?? body.yearLevel ?? body.year_level ?? undefined,
      zone: body.zone ?? body.purok ?? undefined,
      user_id: userId,
      tenant_id: tenantId,
      birthdate,
      sex: ['Male', 'Female', 'Other', 'Prefer not to say'].includes(sex) ? sex : 'Female',
      address,
      educational_status: normalizedEdu || null,
      employment_status: normalizedEmp || null,
      civil_status: civilStatus,
      marital_status: civilStatus,
      guardian_name: body.guardianName !== undefined
        ? (typeof body.guardianName === 'string' ? body.guardianName.trim() || null : null)
        : existingProfile?.guardian_name ?? null,
      guardian_contact: body.guardianContact !== undefined
        ? (typeof body.guardianContact === 'string' ? body.guardianContact.trim() || null : null)
        : existingProfile?.guardian_contact ?? null,
      updated_at: new Date().toISOString(),
      youth_sector: body.youthSector ?? body.youth_sector ?? undefined,
      scholar_status: body.scholarStatus ?? body.scholar_status ?? undefined,
    };
    if (body.is_registered_voter !== undefined) {
      residentPayload.is_registered_voter = body.is_registered_voter;
    }
    if (body.privacy_consent !== undefined) {
      residentPayload.privacy_consent = body.privacy_consent;
    }
    if (scholarshipSource !== undefined) {
      residentPayload.scholarship_source = scholarshipSource || null;
    }

    if (body.digital_youth_id || body.id) {
      residentPayload.digital_youth_id = body.digital_youth_id || body.id;
    }
    if (body.qrCode || body.qr_code_url) {
      residentPayload.qr_code_url = body.qrCode || body.qr_code_url;
    }

    if (tenantId) {
      const { error: profileUpsertErr } = await supabaseAdmin
        .from('resident_profile')
        .upsert(residentPayload, { onConflict: 'user_id' });

      if (profileUpsertErr) {
        sendError(res, `Failed to save resident profile: ${profileUpsertErr.message}`, 500);
        return;
      }
    } else if (user.role_id !== 1) {
      sendError(res, 'A valid Barangay tenant is required to save this profile.', 400);
      return;
    }

    // 3. Update Supabase Auth user_metadata to persist all 20 KK fields
    let updatedMetadata: Record<string, any> = {};
    try {
      const prevMeta = currentMeta;
      const safePrevMeta = Object.fromEntries(
        Object.entries(prevMeta).filter(([key]) => !['profilePic', 'qrCode', 'picture'].includes(key)),
      );
      const calculatedAge = calculateAge(birthdate);

      updatedMetadata = {
        ...safePrevMeta,
        id: body.id || prevMeta.id || residentPayload.digital_youth_id || getFallbackDigitalYouthId(userId, user),
        name: body.name || body.full_name || prevMeta.name || userUpdates.full_name || user.full_name,
        sex: body.sex || prevMeta.sex || sex,
        birthdate: birthdate,
        age: body.age || calculatedAge || prevMeta.age || 20,
        civilStatus: body.civilStatus || body.civil_status || civilStatus || prevMeta.civilStatus || 'Single',
        address: body.address || prevMeta.address || address,
        zone: body.zone || prevMeta.zone || null,
        mobile: body.mobile || body.phone || prevMeta.mobile || userUpdates.phone,
        email: body.email || dbUser?.email || user.email || prevMeta.email,
        educationalLevel: body.educationalLevel || prevMeta.educationalLevel || normalizedEdu || 'College',
        school: body.school ?? prevMeta.school ?? '',
        course: body.course ?? prevMeta.course ?? '',
        year: body.year ?? prevMeta.year ?? '1st Year',
        employmentStatus: body.employmentStatus || prevMeta.employmentStatus || normalizedEmp || 'Student',
        scholarStatus: body.scholarStatus || prevMeta.scholarStatus || 'Non-Scholar',
        scholarshipSource: scholarshipSource ?? prevMeta.scholarshipSource ?? '',
        scholarshipSourceDetail: scholarshipSourceDetail !== undefined
          ? scholarshipSourceDetail || ''
          : prevMeta.scholarshipSourceDetail ?? '',
        scholarshipType: body.scholarshipType ?? prevMeta.scholarshipType ?? '',
        youthSector: body.youthSector || prevMeta.youthSector || 'In-School Youth',
        guardianName: body.guardianName ?? prevMeta.guardianName ?? '',
        guardianContact: body.guardianContact ?? prevMeta.guardianContact ?? '',
        status: body.status || prevMeta.status || 'Pending',
        barangayId: tenantId,
        dateRegistered: body.dateRegistered || prevMeta.dateRegistered || new Date().toISOString().split('T')[0],
      };

      const { error: metadataUpdateError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        user_metadata: updatedMetadata,
      });
      if (metadataUpdateError) {
        sendError(res, `Failed to save profile metadata: ${metadataUpdateError.message}`, 500);
        return;
      }
    } catch (metaErr) {
      const message = metaErr instanceof Error ? metaErr.message : String(metaErr);
      sendError(res, `Failed to save profile metadata: ${message}`, 500);
      return;
    }

    if (isInDemotionCompletion) {
      const { error: completionError } = await supabaseAdmin
        .from('users')
        .update({ has_edited_profile: true, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .eq('is_demoted', true);
      if (completionError) {
        sendError(res, `Failed to complete the demoted Chairperson profile: ${completionError.message}`, 500);
        return;
      }
    }

    // 4. Record Audit Log
    await recordAuditLog({
      tenantId,
      userId,
      action: 'UPDATE_YOUTH_PROFILE',
      entityName: 'resident_profile',
      entityId: userId,
      details: {
        full_name: userUpdates.full_name || user.full_name,
        updated_fields: Object.keys(body),
      },
      ipAddress: req.ip || null,
    });

    sendSuccess(
      res,
      {
        ...updatedMetadata,
        name: userUpdates.full_name ?? user.full_name ?? updatedMetadata.name,
        full_name: userUpdates.full_name ?? user.full_name ?? updatedMetadata.name,
        first_name: Object.prototype.hasOwnProperty.call(userUpdates, 'first_name') ? userUpdates.first_name : user.first_name,
        middle_name: Object.prototype.hasOwnProperty.call(userUpdates, 'middle_name') ? userUpdates.middle_name : user.middle_name,
        last_name: Object.prototype.hasOwnProperty.call(userUpdates, 'last_name') ? userUpdates.last_name : user.last_name,
        suffix: Object.prototype.hasOwnProperty.call(userUpdates, 'suffix') ? userUpdates.suffix : user.suffix,
      },
      'Katipunan ng Kabataan Profile updated and saved to the database successfully!'
    );
  } catch (err: any) {
    console.error('Update Profile Handler Error:', err);
    sendError(res, err.message || 'Internal error saving profile', 500);
  }
});

/**
 * GET /api/users/profile
 * Returns the current user's complete KK profile from database.
 */
// Self-service by default; administrative lookup requires an explicit Super Admin check in the handler.
router.get('/profile', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const authenticatedUser = (req as AuthRequest).user!;
    const requestedUserId = req.query.id;
    const adminScope = req.query.scope === 'admin';
    let userId = authenticatedUser.id;

    if (adminScope) {
      if (authenticatedUser.role !== 'SUPER_ADMIN') {
        sendError(res, 'Only a Super Admin may use administrative profile lookup.', 403);
        return;
      }
      if (typeof requestedUserId !== 'string' || !z.string().uuid().safeParse(requestedUserId).success) {
        sendError(res, 'A valid user ID is required for administrative profile lookup.', 400);
        return;
      }
      userId = requestedUserId;
    } else if (requestedUserId !== undefined && requestedUserId !== authenticatedUser.id) {
      sendError(res, 'You cannot access another user’s profile.', 403);
      return;
    }

    const requiresTenant = ['BARANGAY_ADMIN', 'SK_OFFICIAL'].includes(authenticatedUser.role);
    if (!adminScope && requiresTenant && !authenticatedUser.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 403);
      return;
    }

    let targetUserQuery = supabaseAdmin
      .from('users')
      .select('id')
      .eq('id', userId);
    if (!adminScope && authenticatedUser.role !== 'SUPER_ADMIN' && authenticatedUser.tenant_id) {
      targetUserQuery = targetUserQuery.eq('tenant_id', authenticatedUser.tenant_id);
    }
    const { data: user, error: userError } = await targetUserQuery.maybeSingle();
    if (userError) {
      sendError(res, `Failed to retrieve user profile: ${userError.message}`, 500);
      return;
    }
    if (!user) {
      sendError(res, 'User profile not found.', 404);
      return;
    }

    let dbUserQuery = supabaseAdmin
      .from('users')
      .select('*, roles(role_name), barangay(name, city, district), resident_profile!resident_profile_user_id_fkey(*)')
      .eq('id', userId);
    if (!adminScope && authenticatedUser.role !== 'SUPER_ADMIN' && authenticatedUser.tenant_id) {
      dbUserQuery = dbUserQuery.eq('tenant_id', authenticatedUser.tenant_id);
    }
    const { data: dbUser } = await dbUserQuery.single();

    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    const meta = authData?.user?.user_metadata || {};
    const joinedResident = dbUser?.resident_profile;
    const resident = Array.isArray(joinedResident) ? joinedResident[0] || {} : joinedResident || {};
    const profileBirthdate = resident.birthdate || meta.birthdate || null;
    const profileAge = profileBirthdate ? calculateAge(String(profileBirthdate)) : null;
    const metadataAge = meta.age !== undefined && meta.age !== null && meta.age !== ''
      && Number.isFinite(Number(meta.age))
      ? Number(meta.age)
      : 0;

    const fullProfile = {
      id: meta.id || resident.digital_youth_id || getFallbackDigitalYouthId(userId, dbUser || {}),
      name: dbUser?.full_name || meta.name || meta.full_name || '',
      full_name: dbUser?.full_name || meta.full_name || meta.name || '',
      first_name: dbUser?.first_name ?? meta.first_name ?? null,
      middle_name: dbUser?.middle_name ?? meta.middle_name ?? null,
      last_name: dbUser?.last_name ?? meta.last_name ?? null,
      suffix: dbUser?.suffix ?? meta.suffix ?? null,
      sex: resident.sex || meta.sex || '',
      birthdate: profileBirthdate || '',
      age: profileAge ?? metadataAge,
      is_age_out: profileAge !== null && (profileAge < 15 || profileAge > 30),
      civilStatus: (resident as any).civil_status || (resident as any).marital_status || meta.civilStatus || '',
      address: resident.address || meta.address || '',
      zone: resident.zone || meta.zone || null,
      mobile: dbUser?.phone || meta.mobile || '',
      email: dbUser?.email || meta.email || '',
      educationalLevel: meta.educationalLevel || resident.educational_status || '',
      school: resident.school || meta.school || '',
      course: resident.course || meta.course || '',
      year: resident.year_level || meta.year || '',
      employmentStatus: (resident as any).employment_status || meta.employmentStatus || '',
      scholarStatus: (resident as any).scholar_status || meta.scholarStatus || '',
      scholarshipSource: (resident as any).scholarship_source || meta.scholarshipSource || '',
      scholarshipSourceDetail: meta.scholarshipSourceDetail || '',
      scholarshipType: meta.scholarshipType || '',
      youthSector: meta.youthSector || '',
          isPwd: (resident as any).is_pwd || false,
          isSoloParent: (resident as any).is_solo_parent || false,
          is_registered_voter: resident.is_registered_voter === true,
          privacy_consent: resident.privacy_consent === true,
          verificationStatus: (resident as any).verification_status || 'pending',
      guardianName: resident.guardian_name || meta.guardianName || '',
      guardianContact: resident.guardian_contact || meta.guardianContact || '',
      profilePic: await resolveAvatarUrl(dbUser?.avatar_url) || meta.profilePic || '',
      qrCode: resident.qr_code_url || meta.qrCode || resident.digital_youth_id || '',
      status: dbUser?.status === 'active' ? 'Approved' : (dbUser?.status === 'rejected' ? 'Rejected' : dbUser?.status === 'suspended' ? 'suspended' : 'Pending'),
      barangayId: dbUser?.tenant_id || meta.barangayId || '',
      dateRegistered: dbUser?.created_at?.split('T')[0] || meta.dateRegistered || '',
      registeredRole: 'Youth Constituent',
    };

    sendSuccess(res, fullProfile, 'Profile retrieved successfully.');
  } catch (err: any) {
    sendError(res, err.message || 'Error retrieving profile', 500);
  }
});

/**
 * GET /api/users/youth-profiles
 * Returns all Katipunan ng Kabataan constituents for a barangay.
 */
router.get(
  '/youth-profiles',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as AuthRequest).user!;
    const isSuperAdmin = user.role === 'SUPER_ADMIN';
    const allTenantsRequested = req.query.scope === 'all';
    const requestedTenantId = String(req.query.tenant_id || '').trim();
    const canLoadAllTenants = isSuperAdmin && allTenantsRequested && !requestedTenantId;

    if (!isSuperAdmin && requestedTenantId && requestedTenantId !== user.tenant_id) {
      sendError(res, 'You cannot load youth constituents from another Barangay.', 403);
      return;
    }
    const tenantFilterId = canLoadAllTenants
      ? null
      : isSuperAdmin
        ? requestedTenantId || user.tenant_id
        : user.tenant_id;
    if (!canLoadAllTenants && !tenantFilterId) {
      sendError(res, 'A barangay tenant context is required to load youth constituents.', 403);
      return;
    }

    if (process.env.NODE_ENV !== 'production') {
      console.info('DIAGNOSTIC - Fetching youth for tenant:', user.tenant_id, 'Role:', user.role);
    }

    let query = supabaseAdmin
      .from('users')
      .select('*, resident_profile!resident_profile_user_id_fkey(*)')
      .eq('role_id', 4)
      .in('status', ['active', 'pending']);

    if (!isSuperAdmin) {
      query = query.eq('tenant_id', user.tenant_id);
    } else if (tenantFilterId) {
      query = query.eq('tenant_id', tenantFilterId);
    }

    const { data: users, error } = await query;
    const scopedUsers = canLoadAllTenants
      ? users || []
      : (users || []).filter((youth) => youth.tenant_id === tenantFilterId);
    if (process.env.NODE_ENV !== 'production') {
      const statusSummary = scopedUsers.reduce<Record<string, number>>((summary, youth) => {
        const status = String(youth.status || 'unknown').toLowerCase();
        const joinedProfile = youth.resident_profile;
        const profile = Array.isArray(joinedProfile) ? joinedProfile[0] : joinedProfile;
        const verificationStatus = String((profile as any)?.verification_status || 'unknown').toLowerCase();
        summary[`user:${status}`] = (summary[`user:${status}`] || 0) + 1;
        summary[`verification:${verificationStatus}`] = (summary[`verification:${verificationStatus}`] || 0) + 1;
        return summary;
      }, {});
      console.info('DIAGNOSTIC - Youth query result:', scopedUsers.length, statusSummary, error?.code || null);
    }
    if (error) {
      sendError(res, `Failed to load youth constituents: ${error.message}`, 500);
      return;
    }

    const profiles = await Promise.all(
      scopedUsers.map(async (u) => {
        let meta: Record<string, any> = {};
        try {
          const { data: authData } = await supabaseAdmin.auth.admin.getUserById(u.id);
          meta = authData?.user?.user_metadata || {};
        } catch {
          // Ignore
        }

        const joinedProfile = u.resident_profile;
        const resident = (Array.isArray(joinedProfile) ? joinedProfile[0] : joinedProfile) || {};
        const residentBirthdate = resident.birthdate || meta.birthdate || null;
        const calculatedAge = residentBirthdate ? calculateAge(String(residentBirthdate)) : null;
        const metadataAge = meta.age !== undefined && meta.age !== null && meta.age !== ''
          && Number.isFinite(Number(meta.age))
          ? Number(meta.age)
          : 0;
        const verificationStatus = (resident as any).verification_status || 'pending';
        const normalizedUserStatus = String(u.status || '').toLowerCase();
        const isPendingSubmission = normalizedUserStatus !== 'rejected'
          && (normalizedUserStatus === 'submitted' || String(verificationStatus).toLowerCase() === 'submitted');
        const registeredRole = u.role_id === 3
          ? ({
              'SK_KAGAWAD': 'SK Kagawad',
              'SK_SECRETARY': 'SK Secretary',
              'SK_TREASURER': 'SK Treasurer',
              'SK Kagawad': 'SK Kagawad',
              'SK Secretary': 'SK Secretary',
              'SK Treasurer': 'SK Treasurer',
            } as Record<string, 'SK Kagawad' | 'SK Secretary' | 'SK Treasurer'>)[
              String(meta.role || meta.registeredRole || '')
            ] || 'SK Kagawad'
          : 'Youth Constituent';

        return {
          userId: u.id,
          id: meta.id || resident.digital_youth_id || getFallbackDigitalYouthId(u.id, u),
          name: u.full_name || meta.name || '',
          sex: resident.sex || meta.sex || '',
          birthdate: residentBirthdate || '',
          age: calculatedAge ?? metadataAge,
          is_age_out: calculatedAge !== null && (calculatedAge < 15 || calculatedAge > 30),
          civilStatus: (resident as any).civil_status || (resident as any).marital_status || meta.civilStatus || '',
          address: resident.address || meta.address || '',
          zone: resident.zone || meta.zone || null,
          mobile: u.phone || meta.mobile || '',
          email: u.email || meta.email || '',
          educationalLevel: meta.educationalLevel || resident.educational_status || '',
          school: resident.school || meta.school || '',
          course: resident.course || meta.course || '',
          year: resident.year_level || meta.year || '',
          employmentStatus: (resident as any).employment_status || meta.employmentStatus || '',
          scholarStatus: (resident as any).scholar_status || meta.scholarStatus || '',
          scholarshipSource: (resident as any).scholarship_source || meta.scholarshipSource || '',
          scholarshipSourceDetail: meta.scholarshipSourceDetail || '',
          scholarshipType: meta.scholarshipType || '',
          youthSector: meta.youthSector || '',
          isPwd: (resident as any).is_pwd || false,
          isSoloParent: (resident as any).is_solo_parent || false,
          is_registered_voter: resident.is_registered_voter === true,
          privacy_consent: resident.privacy_consent === true,
          verificationStatus,
          guardianName: resident.guardian_name || meta.guardianName || '',
          guardianContact: resident.guardian_contact || meta.guardianContact || '',
          profilePic: await resolveAvatarUrl(u.avatar_url) || meta.profilePic || '',
          qrCode: resident.qr_code_url || meta.qrCode || resident.digital_youth_id || '',
          status: isPendingSubmission
            ? 'Pending'
            : normalizedUserStatus === 'active'
              ? 'Approved'
              : normalizedUserStatus === 'rejected'
                ? 'Rejected'
                : normalizedUserStatus === 'suspended'
                  ? 'suspended'
                  : 'Pending',
          is_demoted: u.is_demoted === true,
          suspension_reason: (u as any).suspension_reason || null,
          barangayId: u.tenant_id || meta.barangayId || '',
          dateRegistered: u.created_at?.split('T')[0] || meta.dateRegistered || '',
          registeredRole,
        };
      })
    );

    sendSuccess(res, profiles, 'Youth constituent profiles retrieved.');
  } catch (err: any) {
    sendError(res, err.message || 'Error fetching youth profiles', 500);
  }
  }
);

router.get(
  '/youth-profiles/:id/history',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  async (req: Request, res: Response): Promise<void> => {
    const requester = (req as AuthRequest).user!;
    let youthQuery = supabaseAdmin
      .from('users')
      .select('id, tenant_id, role_id')
      .eq('id', req.params.id)
      .eq('role_id', 4);
    if (requester.role !== 'SUPER_ADMIN') {
      if (!requester.tenant_id) {
        sendError(res, 'User has no assigned Barangay tenant.', 403);
        return;
      }
      youthQuery = youthQuery.eq('tenant_id', requester.tenant_id);
    }
    const { data: youth, error: youthError } = await youthQuery.maybeSingle();
    if (youthError) {
      sendError(res, `Failed to load youth profile for history: ${youthError.message}`, 500);
      return;
    }
    if (!youth) {
      sendError(res, 'Youth constituent not found.', 404);
      return;
    }
    if (requester.role !== 'SUPER_ADMIN' && requester.tenant_id !== youth.tenant_id) {
      sendError(res, 'You cannot view youth history from another Barangay.', 403);
      return;
    }

    const [registrationsResult, attendanceResult, feedbackResult] = await Promise.all([
      supabaseAdmin.from('program_registrations')
        .select('id, program_id, status, registered_at, program:program!program_registrations_program_id_fkey(title, end_date)')
        .eq('user_id', youth.id)
        .eq('tenant_id', youth.tenant_id)
        .order('registered_at', { ascending: false }),
      supabaseAdmin.from('program_attendance')
        .select('id, program_id, checked_in_at, program:program!program_attendance_program_id_fkey(title)')
        .eq('user_id', youth.id)
        .eq('tenant_id', youth.tenant_id)
        .order('checked_in_at', { ascending: false }),
      supabaseAdmin.from('feedback')
        .select('id, subject, message, category, sentiment, status, created_at')
        .eq('user_id', youth.id)
        .eq('tenant_id', youth.tenant_id)
        .eq('is_anonymous', false)
        .order('created_at', { ascending: false }),
    ]);
    const failedResult = [registrationsResult, attendanceResult, feedbackResult].find(result => result.error);
    if (failedResult?.error) {
      sendError(res, `Failed to load youth engagement history: ${failedResult.error.message}`, 500);
      return;
    }

    const attendanceRows = attendanceResult.data || [];
    const attendanceProgramIds = new Set(attendanceRows.map(row => row.program_id));
    const absentRows = (registrationsResult.data || []).flatMap((registration: any) => {
      const program = Array.isArray(registration.program) ? registration.program[0] : registration.program;
      if (attendanceProgramIds.has(registration.program_id)
        || !program?.end_date
        || new Date(program.end_date).getTime() >= Date.now()
        || ['cancelled', 'waitlisted'].includes(String(registration.status || '').toLowerCase())) return [];
      return [{
        id: `absent-${registration.id}`,
        program_id: registration.program_id,
        program_title: program.title || 'Program',
        checked_in_at: null,
        status: 'Absent',
      }];
    });
    const presentRows = attendanceRows.map((attendance: any) => {
      const program = Array.isArray(attendance.program) ? attendance.program[0] : attendance.program;
      return {
        ...attendance,
        program_title: program?.title || 'Program',
        status: 'Present',
      };
    });
    sendSuccess(res, {
      registrations: registrationsResult.data || [],
      attendance: [...presentRows, ...absentRows],
      feedback: feedbackResult.data || [],
    }, 'Youth engagement history retrieved.');
  },
);

/**
 * PUT /api/users/:id/profile
 * Admin-only: SK Chairperson updates another user's profile.
 * Reuses the same field mapping as PUT /profile.
 */
router.put(
  '/:id/profile',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id: targetUserId } = req.params;
      const requester = (req as AuthRequest).user!;
      const { body } = req;

      // Load target user
      const { data: targetUser, error: targetErr } = await supabaseAdmin
        .from('users')
        .select('id, tenant_id, full_name, first_name, middle_name, last_name, suffix, email')
        .eq('id', targetUserId)
        .maybeSingle();

      if (targetErr || !targetUser) {
        sendError(res, 'Target user not found.', 404);
        return;
      }

      // Tenant guard
      if (requester.role !== 'SUPER_ADMIN' && requester.tenant_id !== targetUser.tenant_id) {
        sendError(res, 'Forbidden: You cannot edit users from another Barangay.', 403);
        return;
      }

      // Update public.users row (name/phone only)
      const userUpdates: Record<string, any> = {};
      if (body.name || body.full_name || body.first_name || body.last_name) {
        const _resolvedAdminProfile = resolveName({
          payload: {
            first_name: body.first_name,
            middle_name: body.middle_name,
            last_name: body.last_name,
            suffix: body.suffix,
            full_name: body.full_name || body.name,
          },
          existing: { full_name: (targetUser as any)?.full_name || null },
        });
        userUpdates.full_name = _resolvedAdminProfile.full_name;
        userUpdates.first_name = _resolvedAdminProfile.first_name || null;
        userUpdates.middle_name = _resolvedAdminProfile.middle_name || null;
        userUpdates.last_name = _resolvedAdminProfile.last_name || null;
        userUpdates.suffix = _resolvedAdminProfile.suffix || null;
      }
      if (body.mobile || body.phone) userUpdates.phone = body.mobile || body.phone;
      if (Object.keys(userUpdates).length > 0) {
        await supabaseAdmin.from('users').update(userUpdates).eq('id', targetUserId);
      }

      // Upsert resident_profile
      const residentPayload: Record<string, any> = {
        user_id: targetUserId,
        tenant_id: targetUser.tenant_id,
        updated_at: new Date().toISOString(),
      };
      if (body.school !== undefined) residentPayload.school = body.school || null;
      if (body.course !== undefined) residentPayload.course = body.course || null;
      if (body.year_level !== undefined || body.yearLevel !== undefined)
        residentPayload.year_level = body.year_level || body.yearLevel || null;
      if (body.zone !== undefined) residentPayload.zone = body.zone || null;
      if (body.address !== undefined) residentPayload.address = body.address || null;
      if (body.educationalLevel !== undefined || body.educational_status !== undefined)
        residentPayload.educational_status = body.educationalLevel || body.educational_status || null;
      if (body.employmentStatus !== undefined || body.employment_status !== undefined)
        residentPayload.employment_status = body.employmentStatus || body.employment_status || null;
      if (body.guardianName !== undefined || body.guardian_name !== undefined)
        residentPayload.guardian_name = String(body.guardianName ?? body.guardian_name ?? '').trim() || null;
      if (body.guardianContact !== undefined || body.guardian_contact !== undefined)
        residentPayload.guardian_contact = String(body.guardianContact ?? body.guardian_contact ?? '').trim() || null;
      if (body.is_registered_voter !== undefined) {
        if (typeof body.is_registered_voter !== 'boolean') {
          sendError(res, 'is_registered_voter must be a boolean.', 400);
          return;
        }
        residentPayload.is_registered_voter = body.is_registered_voter;
      }
      if (body.privacy_consent !== undefined) {
        if (typeof body.privacy_consent !== 'boolean') {
          sendError(res, 'privacy_consent must be a boolean.', 400);
          return;
        }
        residentPayload.privacy_consent = body.privacy_consent;
      }

      const { error: profileErr } = await supabaseAdmin
        .from('resident_profile')
        .upsert(residentPayload, { onConflict: 'user_id' });

      if (profileErr) {
        console.warn('Admin profile update warning:', profileErr.message);
      }

      await recordAuditLog({
        tenantId: targetUser.tenant_id,
        userId: requester.id,
        action: 'ADMIN_UPDATE_YOUTH_PROFILE',
        entityName: 'resident_profile',
        entityId: String(targetUserId),
        details: { updated_fields: Object.keys(body) },
        ipAddress: req.ip || null,
      });

      sendSuccess(res, { id: targetUserId }, `Profile updated for ${targetUser.full_name}.`);
    } catch (err: any) {
      sendError(res, err?.message || 'Failed to update profile.', 500);
    }
  }
);
// ============================================================
// Panel rec #12: ID-based Profile Verification
// ============================================================

const ID_TYPES = ["Philippine Passport", "Driver's License", "PRC ID", "UMID", "PhilHealth ID", "SSS ID", "Pag-IBIG ID", "Voter's ID (COMELEC)", "Postal ID", "NBI Clearance", "Police Clearance", "PhilSys National ID", "Student ID", "Barangay Certificate", "Other"] as const;
const UploadVerificationSchema = z.object({
  id_back_document_base64: z.string().optional(),
  id_back_document_name: z.string().optional(),
  id_back_document_mime: z.string().optional(),
  id_type: z.enum(ID_TYPES),
  id_number: z.string().min(2).max(100),
  file_base64: z.string().min(20),
  file_name: z.string().min(3).max(200),
  mime_type: z.string().regex(/^image\/(jpeg|png|webp)$/, 'Only JPEG, PNG, or WEBP images are allowed'),
});

/**
 * POST /api/users/verification/upload
 * Youth uploads a valid ID. Stores file in `verification-ids/{userId}/{timestamp}.{ext}`
 * and sets resident_profile.verification_status = 'submitted'.
 */
router.post(
  '/verification/upload',
  authenticateUser,

  async (req: Request, res: Response): Promise<void> => {
    const parseResult = UploadVerificationSchema.safeParse(req.body);
    if (!parseResult.success) {
      sendError(res, 'Validation failed', 400, parseResult.error.flatten().fieldErrors);
      return;
    }
    const { id_type, id_number, file_base64, file_name, mime_type, id_back_document_base64, id_back_document_name, id_back_document_mime } = parseResult.data;
    const user = (req as AuthRequest).user!;

    if (!user.tenant_id) {
      sendError(res, 'Your account is not linked to a barangay.', 403);
      return;
    }

    const { data: lockProfile, error: lockProfileError } = await supabaseAdmin
      .from('users')
      .select('role_id, status, is_demoted, has_edited_profile')
      .eq('id', user.id)
      .maybeSingle();
    if (lockProfileError) {
      sendError(res, `Failed to verify profile status: ${lockProfileError.message}`, 500);
      return;
    }
    if (!lockProfile) {
      sendError(res, 'User profile not found.', 404);
      return;
    }
    const { data: verificationProfile, error: verificationProfileError } = await supabaseAdmin
      .from('resident_profile')
      .select('verification_status')
      .eq('user_id', user.id)
      .maybeSingle();
    if (verificationProfileError) {
      sendError(res, `Failed to verify identity status: ${verificationProfileError.message}`, 500);
      return;
    }
    if (isYouthProfileLocked({
      ...lockProfile,
      verification_status: verificationProfile?.verification_status,
    })) {
      sendLockedFieldsError(res, ['id_type', 'id_number', 'identity_documents']);
      return;
    }

    // Decode base64
    let buffer: Buffer;
    try {
      buffer = Buffer.from(file_base64, 'base64');
    } catch (e: any) {
      sendError(res, 'Invalid base64 payload.', 400);
      return;
    }

    const MAX_BYTES = 5 * 1024 * 1024;
    if (buffer.length > MAX_BYTES) {
      sendError(res, 'File exceeds 5 MB limit.', 413);
      return;
    }

    // Sanitize extension
    const extFromName = (file_name.split('.').pop() || '').toLowerCase();
    const allowedExt = ['jpg', 'jpeg', 'png', 'webp'];
    const ext = allowedExt.includes(extFromName) ? extFromName : (mime_type === 'image/png' ? 'png' : (mime_type === 'image/webp' ? 'webp' : 'jpg'));
    const storagePath = user.id + '/' + Date.now() + '.' + ext;

    let backStoragePath: string | null = null;
    // Upload to bucket
    const { error: uploadErr } = await supabaseAdmin.storage
      .from('verification-ids')
      .upload(storagePath, buffer, { contentType: mime_type, upsert: true });

    if (uploadErr) {
      sendError(res, 'Failed to upload ID document: ' + uploadErr.message, 500);
      return;
    }

    if (id_back_document_base64) {
      try {
        const backBuffer = Buffer.from(id_back_document_base64, 'base64');
        const backExtFromName = ((id_back_document_name || '').split('.').pop() || '').toLowerCase();
        const backExt = allowedExt.includes(backExtFromName) ? backExtFromName : ((id_back_document_mime === 'image/png') ? 'png' : ((id_back_document_mime === 'image/webp') ? 'webp' : 'jpg'));
        backStoragePath = user.id + '/back-' + Date.now() + '.' + backExt;
        const { error: backUploadErr } = await supabaseAdmin.storage
          .from('verification-ids')
          .upload(backStoragePath, backBuffer, { contentType: id_back_document_mime || 'image/jpeg', upsert: true });
        if (backUploadErr) {
          console.warn('Back ID upload failed:', backUploadErr.message);
          backStoragePath = null;
        }
      } catch (e) {
        console.warn('Back ID parsing failed:', e);
      }
    }

    // Update resident_profile
    const { error: updateErr } = await supabaseAdmin
      .from('resident_profile')
      .update({
        id_type,
        id_number,
        id_document_path: storagePath,
        id_back_document_path: backStoragePath,
        verification_status: 'submitted',
        verification_notes: null,
        verification_reviewed_by: null,
        verification_reviewed_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id);

    if (updateErr) {
      // rollback storage
      await supabaseAdmin.storage.from('verification-ids').remove([storagePath]);
      sendError(res, 'Failed to record verification metadata: ' + updateErr.message, 500);
      return;
    }

    await recordAuditLog({
      tenantId: user.tenant_id,
      userId: user.id,
      action: 'ID_VERIFICATION_SUBMITTED',
      entityName: 'resident_profile',
      entityId: user.id,
      details: { id_type, id_number, storage_path: storagePath, size_bytes: buffer.length },
      ipAddress: req.ip || null,
    });

    sendSuccess(
      res,
      { id_type, id_number, verification_status: 'submitted' },
      'ID document uploaded successfully. Your barangay SK will review it shortly.'
    );
  }
);

/**
 * GET /api/users/verification/status
 * Youth fetches their own verification status.
 */
router.get(
  '/verification/status',
  authenticateUser,

  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthRequest).user!;

    if (['BARANGAY_ADMIN', 'SK_OFFICIAL'].includes(user.role) && !user.tenant_id) {
      sendError(res, 'User has no assigned Barangay tenant.', 403);
      return;
    }

    let verificationQuery = supabaseAdmin
      .from('resident_profile')
      .select('id_type, id_number, verification_status, verification_notes, verification_reviewed_at')
      .eq('user_id', user.id);
    if (user.role !== 'SUPER_ADMIN' && user.tenant_id) {
      verificationQuery = verificationQuery.eq('tenant_id', user.tenant_id);
    }
    const { data, error } = await verificationQuery.maybeSingle();

    if (error) {
      sendError(res, 'Failed to load verification status: ' + error.message, 500);
      return;
    }

    const { data: transferRecord } = await supabaseAdmin
      .from('chairperson_transfers')
      .select('id')
      .eq('outgoing_user_id', user.id)
      .maybeSingle();
    const isDemotedChair = Boolean(transferRecord);

    sendSuccess(
      res,
      data ? { ...data, is_demoted_chair: isDemotedChair } : { id_type: null, id_number: null, verification_status: 'not_submitted', verification_notes: null, verification_reviewed_at: null, is_demoted_chair: isDemotedChair },
      'Verification status retrieved.'
    );
  }
);

/**
 * GET /api/users/verification/:userId
 * Chairperson / SK Official reads a youth's ID — returns signed URL (5 min) + metadata.
 */
router.get(
  '/verification/:userId',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  async (req: Request, res: Response): Promise<void> => {
    const requester = (req as AuthRequest).user!;
    const targetUserId = String(req.params.userId || '');
    if (!targetUserId) {
      sendError(res, 'Target user ID is required.', 400);
      return;
    }

    // 1. Fetch the user first so tenant access can be checked even without a resident profile.
    let targetUserQuery = supabaseAdmin
      .from('users')
      .select('id, tenant_id, full_name, email')
      .eq('id', targetUserId);
    if (requester.role !== 'SUPER_ADMIN') {
      if (!requester.tenant_id) {
        sendError(res, 'User has no assigned Barangay tenant.', 403);
        return;
      }
      targetUserQuery = targetUserQuery.eq('tenant_id', requester.tenant_id);
    }
    const { data: userData, error: userError } = await targetUserQuery.maybeSingle();

    if (userError) {
      sendError(res, 'Failed to load user: ' + userError.message, 500);
      return;
    }
    if (!userData) {
      sendError(res, 'User not found.', 404);
      return;
    }
    if (requester.role !== 'SUPER_ADMIN' && userData.tenant_id !== requester.tenant_id) {
      sendError(res, 'You can only review youth in your barangay.', 403);
      return;
    }

    // 2. Fetch Profile safely; users may not have uploaded an ID yet.
    const { data: profile, error } = await supabaseAdmin
      .from('resident_profile')
      .select('user_id, tenant_id, id_type, id_number, id_document_path, id_back_document_path, verification_status, verification_notes, verification_reviewed_at')
      .eq('user_id', targetUserId)
      .eq('tenant_id', userData.tenant_id)
      .maybeSingle();

    if (error) {
      sendError(res, 'Failed to load verification: ' + error.message, 500);
      return;
    }

    const verificationProfile = profile || {
      user_id: userData.id,
      tenant_id: userData.tenant_id,
      id_type: null,
      id_number: null,
      id_document_path: null,
      id_back_document_path: null,
      verification_status: 'not_submitted',
      verification_notes: null,
      verification_reviewed_at: null,
    };

    // 3. Generate Signed URLs
    let signedUrl: string | null = null;
    if (verificationProfile.id_document_path) {
      const { data: signData, error: signErr } = await supabaseAdmin.storage
        .from('verification-ids')
        .createSignedUrl(verificationProfile.id_document_path, 300);
      if (signErr) console.error("Storage Sign Error (Front):", signErr.message);
      if (signData) signedUrl = signData.signedUrl;
    }

    let backSignedUrl: string | null = null;
    if (verificationProfile.id_back_document_path) {
      const { data: signData, error: signErr } = await supabaseAdmin.storage
        .from('verification-ids')
        .createSignedUrl(verificationProfile.id_back_document_path, 300);
      if (signErr) console.error("Storage Sign Error (Back):", signErr.message);
      if (signData) backSignedUrl = signData.signedUrl;
    }

    // 4. Check if demoted chair
    const { data: transferRecord } = await supabaseAdmin
      .from('chairperson_transfers')
      .select('id')
      .eq('outgoing_user_id', targetUserId)
      .maybeSingle();

    sendSuccess(
      res,
      {
        user_id: verificationProfile.user_id,
        is_demoted_chair: Boolean(transferRecord),
        full_name: userData?.full_name || null,
        email: userData?.email || null,
        id_type: verificationProfile.id_type ?? null,
        id_number: verificationProfile.id_number ?? null,
        id_document_path: verificationProfile.id_document_path ?? null,
        has_document: Boolean(verificationProfile.id_document_path),
        signed_url: signedUrl,
        has_back_document: Boolean(verificationProfile.id_back_document_path),
        back_signed_url: backSignedUrl,
        signed_url_expires_in_seconds: signedUrl ? 300 : null,
        verification_status: verificationProfile.verification_status || 'not_submitted',
        verification_notes: verificationProfile.verification_notes ?? null,
        verification_reviewed_at: verificationProfile.verification_reviewed_at ?? null,
      },
      'Verification details retrieved.'
    );
  }
);

/**
 * PATCH /api/users/verification/:userId
 * The Barangay Chairperson approves or rejects a youth's ID.
 */
router.patch(
  '/verification/:userId',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const targetUserId = String(req.params.userId);
    const { status } = req.body;
    const user = (req as AuthRequest).user!;

    if (!['verified', 'rejected'].includes(status)) {
      sendError(res, 'Invalid status. Must be "verified" or "rejected".', 400);
      return;
    }

    // Tenant check
    if (!user.tenant_id) {
      sendError(res, 'A Barangay tenant is required to verify youth profiles.', 403);
      return;
    }

    const { data: targetProfile, error: targetProfileError } = await supabaseAdmin
      .from('resident_profile')
      .select('tenant_id')
      .eq('user_id', targetUserId)
      .maybeSingle();

    if (targetProfileError) {
      sendError(res, `Failed to load the youth profile: ${targetProfileError.message}`, 500);
      return;
    }
    if (!targetProfile || targetProfile.tenant_id !== user.tenant_id) {
      sendError(res, 'You can only verify youth in your barangay.', 403);
      return;
    }

    const { error } = await supabaseAdmin
      .from('resident_profile')
      .update({
        verification_status: status,
        verification_reviewed_by: user.id,
        verification_reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', targetUserId);

    if (error) {
      sendError(res, 'Failed to update verification status: ' + error.message, 500);
      return;
    }

    // Send email notification to the user
    try {
      const { data: targetUser } = await supabaseAdmin
        .from('users')
        .select('email, full_name')
        .eq('id', targetUserId)
        .single();

      if (targetUser?.email) {
        const emailHtml = status === 'verified' 
          ? `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px;"><h1 style="color: #091d64; margin: 0 0 8px 0;">KABISIG</h1><p style="color: #64748b; font-size: 12px; margin: 0 0 24px 0;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p><h2 style="color: #10b981;">ID Verified!</h2><p style="color: #334155; line-height: 1.6;">Your uploaded ID has been successfully verified by your SK Chairperson. You now have full access to the KABISIG system, including program registration and feedback.</p><div style="text-align: center; margin: 24px 0;"><a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}" style="background-color: #091d64; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Log In to KABISIG</a></div></div>`
          : `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px;"><h1 style="color: #091d64; margin: 0 0 8px 0;">KABISIG</h1><p style="color: #64748b; font-size: 12px; margin: 0 0 24px 0;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p><h2 style="color: #ef4444;">ID Rejected</h2><p style="color: #334155; line-height: 1.6;">Your uploaded ID was rejected by your SK Chairperson. Please log in to the KABISIG system and upload a clearer valid ID to verify your account.</p><div style="text-align: center; margin: 24px 0;"><a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}" style="background-color: #091d64; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Log In to KABISIG</a></div></div>`;
        
        await sendEmail(targetUser.email, status === 'verified' ? 'KABISIG ID Verified' : 'KABISIG ID Rejected', emailHtml);
      }
    } catch (emailErr) {
      console.error('Failed to send verification status email:', emailErr);
    }
    // Send email notification directly via Brevo (Self-contained)
    try {
      const { data: targetUser } = await supabaseAdmin
        .from('users')
        .select('email, full_name')
        .eq('id', targetUserId)
        .single();

      if (targetUser?.email && process.env.BREVO_API_KEY) {
        const emailHtml = status === 'verified' 
          ? `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px;"><h1 style="color: #091d64; margin: 0 0 8px 0;">KABISIG</h1><p style="color: #64748b; font-size: 12px; margin: 0 0 24px 0;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p><h2 style="color: #10b981;">ID Verified!</h2><p style="color: #334155; line-height: 1.6;">Your uploaded ID has been successfully verified by your SK Chairperson. You now have full access to the KABISIG system, including program registration and feedback.</p><div style="text-align: center; margin: 24px 0;"><a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}" style="background-color: #091d64; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Log In to KABISIG</a></div></div>`
          : `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px;"><h1 style="color: #091d64; margin: 0 0 8px 0;">KABISIG</h1><p style="color: #64748b; font-size: 12px; margin: 0 0 24px 0;">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</p><h2 style="color: #ef4444;">ID Rejected</h2><p style="color: #334155; line-height: 1.6;">Your uploaded ID was rejected by your SK Chairperson. Please log in to the KABISIG system and upload a clearer valid ID to verify your account.</p><div style="text-align: center; margin: 24px 0;"><a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}" style="background-color: #091d64; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Log In to KABISIG</a></div></div>`;

        // Duplicate fetch removed. Using sendEmail helper above.
        console.log(`[EMAIL] Sent ${status} notification to ${targetUser.email}`);
      }
    } catch (emailErr) {
      console.error('Failed to send verification status email:', emailErr);
    }
    sendSuccess(res, { verification_status: status }, 'ID verification status updated.');
  }
);
/**
 * GET /api/users/role-capacity/:barangayId
 * Returns how many SK Officials per sub-role exist in a barangay + capacity limits.
 * Limits: 1 Chairperson, 1 Secretary, 1 Treasurer, 7 Kagawad.
 */
router.get(
  '/role-capacity/:barangayId',
  authenticateUser,
  requireRoles('SUPER_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const barangayId = String(req.params.barangayId || '');
    if (!barangayId) {
      sendError(res, 'Barangay ID is required.', 400);
      return;
    }

    // Fetch all SK Officials for this barangay (role_id 2 or 3)
    const { data: officials, error } = await supabaseAdmin
      .from('users')
      .select('id, email, role_id, status, full_name, first_name, middle_name, last_name, suffix, suspension_reason, avatar_url, official_role, setup_completed, resident_profile!resident_profile_user_id_fkey(sex)')
      .eq('tenant_id', barangayId)
      .in('role_id', [2, 3]);

    if (error) {
      sendError(res, 'Failed to load officials: ' + error.message, 500);
      return;
    }

    const activeOnly = (officials || []).filter((o: any) =>
      o.status === 'active' && o.setup_completed === true
    );

    let chairperson = 0;
    let secretary = 0;
    let treasurer = 0;
    let kagawad = 0;

    activeOnly.forEach((o: any) => {
      if (o.role_id === 2) {
        chairperson++;
        return;
      }
      const sub = String(o.official_role || '').toLowerCase();
      if (sub.includes('secretary')) secretary++;
      else if (sub.includes('treasurer')) treasurer++;
      else kagawad++;
    });

    const chairpersonRoster = await Promise.all((officials || [])
      .filter((o: any) => o.role_id === 2)
      .map(async (o: any) => {
        const row: any = o;
        const profile = Array.isArray(o.resident_profile) ? o.resident_profile[0] : o.resident_profile;
        const composed = [row.first_name, row.middle_name, row.last_name, row.suffix].filter(Boolean).join(' ').trim();
        return {
          id: o.id,
          email: o.email,
          status: o.status,
          setup_completed: typeof o.setup_completed === 'boolean' ? o.setup_completed : null,
          full_name: composed || row.full_name || 'Pending Invitation',
          sex: profile?.sex || null,
          avatar_url: await resolveAvatarUrl(o.avatar_url),
        };
      }));

    const skRoster = await Promise.all((officials || [])
      .filter((o: any) => o.role_id === 3)
      .map(async (o: any) => {
        const sub = String(o.official_role || '').toLowerCase();
        const official_role = sub.includes('secretary') ? 'SK Secretary'
          : sub.includes('treasurer') ? 'SK Treasurer'
          : o.official_role || 'SK Kagawad';
        const row: any = o;
        const profile = Array.isArray(o.resident_profile) ? o.resident_profile[0] : o.resident_profile;
        const composed = [row.first_name, row.middle_name, row.last_name, row.suffix].filter(Boolean).join(' ').trim();
        return {
          id: o.id,
          email: o.email,
          official_role,
          status: o.status,
          setup_completed: typeof o.setup_completed === 'boolean' ? o.setup_completed : null,
          full_name: composed || row.full_name || 'Pending Invitation',
          sex: profile?.sex || null,
          avatar_url: await resolveAvatarUrl(o.avatar_url),
        };
      }));
    sendSuccess(
      res,
      {
        chairperson: { current: chairperson, limit: 1 },
        secretary:   { current: secretary,   limit: 1 },
        treasurer:   { current: treasurer,   limit: 1 },
        kagawad:     { current: kagawad,     limit: 7 },
        chairperson_details: chairpersonRoster,
        officials: skRoster,
      },
      'Role capacity retrieved.'
    );
  }
);
// POST /api/users/upload-avatar
// Self-service: the avatar storage path and database update use the authenticated user's ID.
router.post('/upload-avatar', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const { base64, mime_type } = req.body;
    const normalizedMimeType = typeof mime_type === 'string' ? mime_type.toLowerCase() : '';
    const extensionByMimeType: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const extension = extensionByMimeType[normalizedMimeType];
    if (typeof base64 !== 'string' || !base64 || !extension) {
      sendError(res, 'Upload a JPEG, PNG, or WebP image.', 400);
      return;
    }
    const user = (req as AuthRequest).user!;
    const imageData = base64.replace(/^data:image\/(?:jpeg|png|webp);base64,/i, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imageData)) {
      sendError(res, 'The uploaded image data is invalid.', 400);
      return;
    }
    const buffer = Buffer.from(imageData, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      sendError(res, 'The image must be smaller than 5 MB.', 413);
      return;
    }
    const hasValidSignature =
      (normalizedMimeType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
      (normalizedMimeType === 'image/png' && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
      (normalizedMimeType === 'image/webp' && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP');
    if (!hasValidSignature) {
      sendError(res, 'The image contents do not match the selected file type.', 400);
      return;
    }

    const fileName = `${user.id}/${randomUUID()}.${extension}`;
    const { error: uploadErr } = await supabaseAdmin.storage
      .from('avatars')
      .upload(fileName, buffer, { contentType: normalizedMimeType, upsert: false });

    if (uploadErr) { sendError(res, 'Failed to upload avatar: ' + uploadErr.message, 500); return; }

    const { data: updatedUser, error: dbErr } = await supabaseAdmin
      .from('users')
      .update({ avatar_url: fileName })
      .eq('id', user.id)
      .select('id')
      .maybeSingle();
    if (dbErr || !updatedUser) {
      const { error: cleanupError } = await supabaseAdmin.storage.from('avatars').remove([fileName]);
      if (cleanupError) console.error('Failed to remove an avatar after its profile update failed:', cleanupError);
      sendError(res, 'Failed to save avatar URL: ' + (dbErr?.message || 'User profile was not updated.'), 500);
      return;
    }

    const avatarUrl = await resolveAvatarUrl(fileName);
    sendSuccess(res, { avatar_url: avatarUrl }, 'Avatar updated successfully.');
  } catch (err: any) {
    sendError(res, err.message || 'Upload failed.', 500);
  }
});


// POST /api/users/acknowledge-warning - Clears the reactivation warning
router.post('/acknowledge-warning', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthRequest).user!;
  const { error } = await supabaseAdmin
    .from('users')
    .update({ suspension_reason: null })
    .eq('id', user.id);
  if (error) { sendError(res, error.message, 500); return; }
  sendSuccess(res, null, 'Warning acknowledged.');
});
export default router;
// PATCH /api/users/:id/status - Admin updates user status (e.g., active, suspended)
router.patch(
  '/:id/status',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SUPER_ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const targetId = String(req.params.id);
      const { status } = req.body;
      
      if (!['active', 'suspended', 'pending', 'rejected'].includes(status)) {
        sendError(res, 'Invalid status value.', 400);
        return;
      }

      const updates: any = { status, updated_at: new Date().toISOString() };
      if (status === 'active') {
        updates.suspension_reason = 'Your account was recently reactivated. Please review the community guidelines.'; // Clear the reason upon reactivation
      }

      const requester = (req as AuthRequest).user!;
      const { data: targetRow, error: targetError } = await supabaseAdmin
        .from('users')
        .select('tenant_id, role_id')
        .eq('id', targetId)
        .maybeSingle();
      if (targetError) {
        sendError(res, `Failed to load target user: ${targetError.message}`, 500);
        return;
      }
      if (!targetRow) {
        sendError(res, 'User not found.', 404);
        return;
      }
      if (requester.role !== 'SUPER_ADMIN' && targetRow.tenant_id !== requester.tenant_id) {
        sendError(res, 'Forbidden: cannot modify users outside your barangay.', 403);
        return;
      }

      if (status === 'active' && Number(targetRow.role_id) === 4) {
        const { data: residentProfile, error: residentProfileError } = await supabaseAdmin
          .from('resident_profile')
          .select('verification_status')
          .eq('user_id', targetId)
          .maybeSingle();
        if (residentProfileError) {
          sendError(res, `Failed to load youth verification status: ${residentProfileError.message}`, 500);
          return;
        }
        if (String(residentProfile?.verification_status || '').toLowerCase() !== 'verified') {
          sendError(res, 'A Youth Constituent must be verified by the Barangay Chairperson before activation.', 403);
          return;
        }
      }

      const { error } = await supabaseAdmin.from('users').update(updates).eq('id', targetId);

      if (error) {
        sendError(res, `Failed to update user status: ${error.message}`, 500);
        return;
      }

      // If reactivating, also update auth metadata if needed
      if (status === 'active') {
        await supabaseAdmin.auth.admin.updateUserById(targetId, { ban_duration: 'none' });
      }

      sendSuccess(res, { id: targetId, status }, `User status updated to ${status}.`);
    } catch (err: any) {
      sendError(res, err.message || 'Internal server error', 500);
    }
  }
);

// GET /api/users/suspended - Fetch all suspended users (Chairperson only)
router.get('/suspended', authenticateUser, requireActiveUser, requireRoles('BARANGAY_ADMIN', 'SUPER_ADMIN'), async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as AuthRequest).user!;
    let query = supabaseAdmin.from('users').select('id, email, full_name, status, suspension_reason, tenant_id').eq('status', 'suspended');
    
    if (user.role !== 'SUPER_ADMIN') {
      if (!user.tenant_id) {
        sendError(res, 'Tenant scope missing from session.', 403);
        return;
      }
      query = query.eq('tenant_id', user.tenant_id);
    }
    
    const { data, error } = await query;
    if (error) { sendError(res, error.message, 500); return; }
    sendSuccess(res, data || [], 'Suspended users retrieved.');
  } catch (err: any) {
    sendError(res, err.message, 500);
  }
});

router.patch('/:id/status', authenticateUser, requireActiveUser, requireRoles('BARANGAY_ADMIN', 'SUPER_ADMIN'), async (req: Request, res: Response): Promise<void> => {
  try {
    const { status } = req.body;
    const updates: any = { status, updated_at: new Date().toISOString() };
    if (status === 'active') updates.suspension_reason = null;
      // C1: Cross-tenant guard - Barangay Admins may only modify users in own barangay
      {
        const callerRole = (req as any).user?.role;
        const callerTenant = (req as any).user?.tenant_id;
        if (callerRole !== 'SUPER_ADMIN') {
          const targetId = String(req.params.id);
          const { data: targetRow } = await supabaseAdmin
            .from('users')
            .select('tenant_id')
            .eq('id', targetId)
            .maybeSingle();
          if (!targetRow) { sendError(res, 'User not found.', 404); return; }
          if (targetRow.tenant_id !== callerTenant) {
            sendError(res, 'Forbidden: cannot modify users outside your barangay.', 403);
            return;
          }
        }
      }

    const { error } = await supabaseAdmin.from('users').update(updates).eq('id', String(req.params.id));
    if (error) { sendError(res, error.message, 500); return; }
    sendSuccess(res, { id: req.params.id, status }, 'Status updated.');
  } catch (err: any) { sendError(res, err.message, 500); }
});

// Helper to send emails via Resend API (or any standard HTTP email provider)
async function sendEmail(to: string, subject: string, html: string) {
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': process.env.BREVO_API_KEY || '',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: 'KABISIG',
          email: process.env.BREVO_SENDER_EMAIL || 'noreply@kabisig.com',
        },
        to: [{ email: to }],
        subject: subject,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      console.warn('Brevo email failed:', errorData);
    }
  } catch (err) {
    console.warn('Email delivery failed (network):', err);
  }
}


/**
 * GET /api/users/youth-roster
 * Returns a privacy-limited roster for verified youth in the same barangay.
 */
router.get(
  '/youth-roster',
  authenticateUser,
  requireActiveUser,
  requireRoles('YOUTH_CONSTITUENT'),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthRequest).user!;
    if (user.role !== 'YOUTH_CONSTITUENT' || user.role_id !== 4) {
      sendError(res, 'Only Youth Constituents can access this roster.', 403);
      return;
    }

    if (!user.tenant_id) {
      sendError(res, 'A barangay tenant context is required to load the youth roster.', 403);
      return;
    }

    const tenantId = user.tenant_id;
    const { data: requesterProfile, error: requesterProfileError } = await supabaseAdmin
      .from('resident_profile')
      .select('verification_status')
      .eq('user_id', user.id)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (requesterProfileError) {
      sendError(res, `Failed to verify roster access: ${requesterProfileError.message}`, 500);
      return;
    }
    if (requesterProfile?.verification_status !== 'verified') {
      sendError(res, 'Only verified Youth Constituents can access this roster.', 403);
      return;
    }

    const { data: users, error: usersError } = await supabaseAdmin
      .from('users')
      .select('id, full_name, email')
      .eq('tenant_id', tenantId)
      .eq('role_id', 4)
      .eq('status', 'active');

    if (usersError) {
      sendError(res, `Failed to load youth roster: ${usersError.message}`, 500);
      return;
    }
    if (!users?.length) {
      sendSuccess(res, [], 'Youth roster retrieved.');
      return;
    }

    const userIds = users.map((rosterUser) => rosterUser.id);
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from('resident_profile')
      .select('user_id, tenant_id, zone, verification_status')
      .eq('tenant_id', tenantId)
      .in('user_id', userIds);

    if (profilesError) {
      sendError(res, `Failed to load verified youth profiles: ${profilesError.message}`, 500);
      return;
    }

    const verifiedProfiles = (profiles || []).filter((profile) => profile.verification_status === 'verified');
    const profileByUserId = new Map(verifiedProfiles.map((profile) => [profile.user_id, profile]));
    const verifiedUsers = users.filter((rosterUser) => profileByUserId.has(rosterUser.id));
    const verifiedUserIds = verifiedUsers.map((rosterUser) => rosterUser.id);
    if (!verifiedUserIds.length) {
      sendSuccess(res, [], 'Youth roster retrieved.');
      return;
    }

    const { data: registrations, error: registrationsError } = await supabaseAdmin
      .from('program_registrations')
      .select('user_id, program_id, status')
      .eq('tenant_id', tenantId)
      .eq('status', 'attended')
      .in('user_id', verifiedUserIds);

    if (registrationsError) {
      sendError(res, `Failed to load program registrations: ${registrationsError.message}`, 500);
      return;
    }

    const registrationProgramIds = Array.from(new Set((registrations || []).map((registration) => registration.program_id)));
    let registrationPrograms: { id: string; title: string }[] = [];
    if (registrationProgramIds.length > 0) {
      const { data, error } = await supabaseAdmin
        .from('program')
        .select('id, title')
        .eq('tenant_id', tenantId)
        .in('id', registrationProgramIds);

      if (error) {
        sendError(res, `Failed to load registered programs: ${error.message}`, 500);
        return;
      }
      registrationPrograms = data || [];
    }

    const programTitleById = new Map(registrationPrograms.map((program) => [program.id, program.title]));
    const programsByUser = new Map<string, Set<string>>();
    for (const registration of registrations || []) {
      const title = programTitleById.get(registration.program_id);
      if (!title) continue;
      const programs = programsByUser.get(registration.user_id) || new Set<string>();
      programs.add(title);
      programsByUser.set(registration.user_id, programs);
    }

    const roster = verifiedUsers
      .map((rosterUser) => {
        const profile = profileByUserId.get(rosterUser.id)!;

        return {
          id: rosterUser.id,
          name: rosterUser.full_name || 'Name unavailable',
          email: rosterUser.email || '',
          zone: profile.zone || '',
          programs: Array.from(programsByUser.get(rosterUser.id) || []),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    sendSuccess(res, roster, 'Youth roster retrieved.');
  }
);

/**
 * GET /api/users/youth-directory
 * Returns a list of youths in the same barangay (for the Youth Directory)
 */
router.get(
  '/youth-directory',
  authenticateUser,
  requireActiveUser,
  requireRoles('BARANGAY_ADMIN', 'SK_OFFICIAL'),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthRequest).user!;
    if (!user.tenant_id) {
      sendError(res, 'User has no assigned Barangay.', 400);
      return;
    }

    // Fetch ALL users in the same tenant (including pending/rejected so Admin can review them)
    const { data: users, error: userErr } = await supabaseAdmin
      .from('users')
      .select('id, full_name, email, phone, status, tenant_id, avatar_url')
      .eq('tenant_id', user.tenant_id)
      .eq('role_id', 4)

    if (userErr) {
      sendError(res, 'Failed to load directory: ' + userErr.message, 500);
      return;
    }

    const userIds = users.map(u => u.id);

    // Fetch FULL resident profiles for these users
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from('resident_profile')
      .select('*')
      .eq('tenant_id', user.tenant_id)
      .in('user_id', userIds);
    if (profilesError) {
      sendError(res, 'Failed to load youth directory profiles: ' + profilesError.message, 500);
      return;
    }

    const profileMap = new Map(profiles?.map((p: any) => [p.user_id, p]) || []);

    // Fetch program registrations for these users
    const { data: registrations, error: registrationsError } = await supabaseAdmin
      .from('program_registrations')
      .select('user_id, program:program_id(title)')
      .eq('tenant_id', user.tenant_id)
      .in('user_id', userIds);
    if (registrationsError) {
      sendError(res, 'Failed to load youth directory registrations: ' + registrationsError.message, 500);
      return;
    }

    const programMap = new Map<string, string[]>();
    registrations?.forEach((r: any) => {
      if (!programMap.has(r.user_id)) programMap.set(r.user_id, []);
      const title = r.program?.title || (Array.isArray(r.program) ? r.program[0]?.title : null);
      if (title) programMap.get(r.user_id)!.push(title);
    });

    // Format the data with ALL fields for Admin review
    const formatted = await Promise.all(users.map(async (u: any) => {
      const prof = profileMap.get(u.id) || {};
      return {
        id: u.id,
        userId: u.id,
        name: u.full_name,
        email: u.email || 'N/A',
        phone: u.phone || '',
        zone: prof.zone || 'N/A',
        birthdate: prof.birthdate || '',
        address: prof.address || '',
        sex: prof.sex || '',
        civilStatus: prof.civil_status || prof.marital_status || 'Single',
        educationalLevel: prof.educational_status || '',
        school: prof.school || '',
        course: prof.course || '',
        year: prof.year_level || '',
        yearLevel: prof.year_level || '',
        employmentStatus: prof.employment_status || '',
        youthSector: prof.youth_sector || '',
        scholarStatus: prof.scholar_status || 'Non-Scholar',
        scholarshipSource: prof.scholarship_source || '',
        scholarshipSourceDetail: '',
        guardianName: prof.guardian_name || '',
        guardianContact: prof.guardian_contact || '',
        isPwd: prof.is_pwd || false,
        isSoloParent: prof.is_solo_parent || false,
        idType: prof.id_type || '',
        idNumber: prof.id_number || '',
        idDocumentPath: prof.id_document_path || '',
        verificationStatus: prof.verification_status || 'not_submitted',
        profilePic: await resolveAvatarUrl(u.avatar_url) || '',
        programs: programMap.get(u.id) || [],
      };
    }));

    sendSuccess(res, formatted, 'Directory retrieved.');
  }
);
