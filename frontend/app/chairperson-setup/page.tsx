'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { ShieldCheck, Lock, Eye, EyeOff, User, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { getFirstValidationError, kabisigApi } from '../../src/lib/api';
import { composeFullName } from '../../src/lib/name';
import { KabisigLogo } from '../../src/components/PublicPages';

const INVALID_INVITE_MESSAGE = 'Email link is invalid or has expired. Please request a new invitation.';
let setupSupabaseClient: SupabaseClient | null = null;

function getSetupSupabaseClient(): SupabaseClient {
  if (setupSupabaseClient) return setupSupabaseClient;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) throw new Error('Supabase authentication is not configured.');
  setupSupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return setupSupabaseClient;
}

function validatePassword(pw: string) {
  return {
    minLength: pw.length >= 8,
    hasUpper: /[A-Z]/.test(pw),
    hasLower: /[a-z]/.test(pw),
    hasNumber: /[0-9]/.test(pw),
    hasSymbol: /[^A-Za-z0-9]/.test(pw),
  };
}

function SetupForm() {
  if (typeof window !== 'undefined' && window.location.hash) {
    const params = new URLSearchParams(window.location.hash.substring(1));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (accessToken && refreshToken) {
      localStorage.setItem('setup_access_token', accessToken);
      localStorage.setItem('setup_refresh_token', refreshToken);
    }
  }

  const router = useRouter();
  const searchParams = useSearchParams();
  const [supabaseClient, setSupabaseClient] = useState<SupabaseClient | null>(null);
  const [cachedSession, setCachedSession] = useState<Session | null>(null);
  const [apiSetupToken, setApiSetupToken] = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [inviteStatus, setInviteStatus] = useState<'checking' | 'ready' | 'invalid'>('checking');
  const [email, setEmail] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [barangayName, setBarangayName] = useState('');
  const [barangayLogo, setBarangayLogo] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [suffix, setSuffix] = useState('');
  const [phone, setPhone] = useState('');
  const [birthdate, setBirthdate] = useState('');
  const [sex, setSex] = useState<'Male' | 'Female' | 'Other' | 'Prefer not to say' | ''>('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMobileValidationModal, setShowMobileValidationModal] = useState(false);

  const composedFullName = composeFullName({ first_name: firstName, middle_name: middleName, last_name: lastName, suffix });

  useEffect(() => {
    let active = true;
    let sessionResolved = false;
    let retryTimer: number | undefined;
    let subscription: { unsubscribe: () => void } | undefined;

    const verifyInvite = async () => {
      try {
        const client = getSetupSupabaseClient();
        if (!active) return;
        setSupabaseClient(client);
        const queryParams = new URLSearchParams(window.location.search);
        const redirectToAppDashboard = () => {
          sessionResolved = true;
          setIsCheckingSession(false);
          router.replace('/');
          return true;
        };
        const acceptSession = (session: Session): boolean => {
          if (!active || sessionResolved) return false;
          const inviteEmail = queryParams.get('invite_email')?.trim().toLowerCase();
          const sessionEmail = session.user.email?.trim().toLowerCase();
          const userMetadata = session.user.user_metadata || {};
          const appMetadata = session.user.app_metadata || {};
          const roleId = Number(userMetadata.role_id ?? appMetadata.role_id);
          const setupCompleted = userMetadata.setup_completed === true || appMetadata.setup_completed === true;
          const accountStatus = String(userMetadata.status || appMetadata.status || '').toLowerCase();
          if (
            (inviteEmail && sessionEmail !== inviteEmail)
            || roleId !== 2
            || setupCompleted
            || accountStatus === 'active'
          ) {
            return redirectToAppDashboard();
          }
          if (
            userMetadata.setup_completed !== false
            || appMetadata.setup_completed !== false
          ) {
            setInviteStatus('invalid');
            setError(INVALID_INVITE_MESSAGE);
            setIsCheckingSession(false);
            return false;
          }
          sessionResolved = true;
          setCachedSession(session);
          setIsCheckingSession(false);
          setError(null);
          setInviteStatus('ready');
          return true;
        };
        const authState = client.auth.onAuthStateChange((_event, session) => {
          if (session) acceptSession(session);
          else setCachedSession(null);
        });
        subscription = authState.data.subscription;
        const invitationHashParams = new URLSearchParams(window.location.hash.substring(1));
        const hashAccessToken = invitationHashParams.get('access_token');
        const hashRefreshToken = invitationHashParams.get('refresh_token');
        if (hashAccessToken && hashRefreshToken) {
          localStorage.setItem('setup_access_token', hashAccessToken);
          localStorage.setItem('setup_refresh_token', hashRefreshToken);
          const { data: hashInviteData, error: hashInviteError } = await client.auth.setSession({
            access_token: hashAccessToken,
            refresh_token: hashRefreshToken,
          });
          if (hashInviteError) {
            console.error('Unable to establish Chairperson session from invitation hash:', hashInviteError);
          } else if (hashInviteData.session && acceptSession(hashInviteData.session)) {
            window.history.replaceState(
              null,
              document.title,
              `${window.location.pathname}${window.location.search}`
            );
            return;
          }
        }
        const { data: persistedSessionData, error: persistedSessionError } = await client.auth.getSession();
        if (persistedSessionError) throw persistedSessionError;
        if (persistedSessionData.session && acceptSession(persistedSessionData.session)) return;
        if (sessionResolved) return;

        const storedAccessToken = localStorage.getItem('setup_access_token')
          || localStorage.getItem('setup_token');
        const storedRefreshToken = localStorage.getItem('setup_refresh_token');
        if (storedAccessToken && !localStorage.getItem('setup_access_token')) {
          localStorage.setItem('setup_access_token', storedAccessToken);
        }
        if (storedAccessToken && storedRefreshToken) {
          const { data: storedSessionData, error: storedSessionError } = await client.auth.setSession({
            access_token: storedAccessToken,
            refresh_token: storedRefreshToken,
          });
          if (storedSessionError) {
            console.error('Unable to restore Chairperson session from saved invitation tokens:', storedSessionError);
          }
          if (storedSessionData.session && acceptSession(storedSessionData.session)) {
            window.history.replaceState(
              null,
              document.title,
              `${window.location.pathname}${window.location.search}`
            );
            return;
          }
        }

        const hashParams = new URLSearchParams(window.location.hash.substring(1));
        const authError = hashParams.get('error_description') || queryParams.get('error_description') ||
          hashParams.get('error') || queryParams.get('error');
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken) localStorage.setItem('setup_access_token', accessToken);
        if (refreshToken) localStorage.setItem('setup_refresh_token', refreshToken);
        const recoveryAccessToken = accessToken || storedAccessToken;
        const recoveryRefreshToken = refreshToken || storedRefreshToken;
        if ((accessToken || refreshToken) && recoveryAccessToken && recoveryRefreshToken) {
          const { data: hashSessionData, error: hashSessionError } = await client.auth.setSession({
            access_token: recoveryAccessToken,
            refresh_token: recoveryRefreshToken,
          });
          if (hashSessionError) {
            console.error('Unable to establish Chairperson session from invitation hash:', hashSessionError);
          }
          if (hashSessionData.session) {
            window.history.replaceState(
              null,
              document.title,
              `${window.location.pathname}${window.location.search}`
            );
          }
        }
        const { data, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        if (data.session && acceptSession(data.session)) {
          setCachedSession(data.session);
          return;
        }
        if (sessionResolved) return;

        const apiToken = kabisigApi.getToken();
        if (apiToken) {
          const setupUser = await kabisigApi.getCurrentUser();
          const inviteEmail = queryParams.get('invite_email')?.trim().toLowerCase();
          const setupStatus = String(setupUser?.status || '').toLowerCase();
          if (
            active
            && setupUser
            && (
              (inviteEmail && setupUser.email?.trim().toLowerCase() !== inviteEmail)
              || Number(setupUser.role_id) !== 2
              || setupStatus === 'active'
              || setupUser.setup_completed === true
            )
          ) {
            redirectToAppDashboard();
            return;
          }
          if (
            active
            && setupUser
            && Number(setupUser.role_id) === 2
            && setupUser.setup_completed !== true
            && (!inviteEmail || setupUser.email?.toLowerCase() === inviteEmail)
            && (setupUser.setup_completed === false || ['pending', 'pending_invite'].includes(setupStatus))
          ) {
            sessionResolved = true;
            setApiSetupToken(apiToken);
            setEmail(setupUser.email || '');
            setTenantId(setupUser.tenant_id || '');
            setInviteStatus('ready');
            setIsCheckingSession(false);
            return;
          }
        }

        if (hashParams.get('error') === 'access_denied' || hashParams.get('error_code') === 'otp_expired') {
          sessionResolved = true;
          const canRecoverSession = Boolean(window.location.hash || localStorage.getItem('setup_access_token') || localStorage.getItem('setup_token'));
          setError(
            canRecoverSession
              ? 'Unable to restore your invitation session. Please reopen the invitation link.'
              : authError || INVALID_INVITE_MESSAGE
          );
          setInviteStatus('invalid');
          setIsCheckingSession(false);
          return;
        }
        retryTimer = window.setTimeout(() => {
          if (!active || sessionResolved) return;
          void (async () => {
            try {
              const { data: retryData, error: retryError } = await client.auth.getSession();
              if (!active || sessionResolved) return;
              if (retryError) throw retryError;
              if (retryData.session) {
                acceptSession(retryData.session);
                return;
              }
              sessionResolved = true;
              setInviteStatus('invalid');
              const hasRecoverableLink = Boolean(window.location.hash || localStorage.getItem('setup_access_token') || localStorage.getItem('setup_token'));
              setError(
                !hasRecoverableLink
                  ? authError || INVALID_INVITE_MESSAGE
                  : 'Unable to restore your invitation session. Please reopen the invitation link.'
              );
              setIsCheckingSession(false);
            } catch (retryError) {
              if (!active || sessionResolved) return;
              sessionResolved = true;
              setInviteStatus('invalid');
              setError(retryError instanceof Error ? retryError.message : 'Unable to verify this invitation.');
              setIsCheckingSession(false);
            }
          })();
        }, 2000);
      } catch (verificationError) {
        console.error('Chairperson invitation verification failed:', verificationError);
        if (active && !sessionResolved) {
          sessionResolved = true;
          setInviteStatus('invalid');
          setError(
            !window.location.hash && !localStorage.getItem('setup_access_token') && !localStorage.getItem('setup_token')
              ? INVALID_INVITE_MESSAGE
              : verificationError instanceof Error
                ? verificationError.message
                : 'Unable to verify this invitation. Please reopen the invitation link.'
          );
          setIsCheckingSession(false);
        }
      }
    };

    void verifyInvite();
    return () => {
      active = false;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      subscription?.unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    const inviteEmail = searchParams?.get('invite_email');
    const tenant = searchParams?.get('tenant_id') || searchParams?.get('tenant') || searchParams?.get('barangay');
    if (inviteEmail || tenant) {
      window.history.replaceState(null, '', '/chairperson-setup');
    }
    if (inviteEmail) setEmail(inviteEmail);
    if (tenant) {
      setTenantId(tenant);
      setBarangayLogo('');
    }
    if (tenant) {
      kabisigApi.getBarangays().then((rows) => {
        if (!rows) return;
        const bgy = rows.find((b: any) => b.id === tenant || b.name?.toLowerCase() === tenant.toLowerCase());
        if (bgy) {
          if (bgy.name) setBarangayName(bgy.name);
          setBarangayLogo(bgy.logo || '');
          if (bgy.id) setTenantId(bgy.id);
        }
      }).catch((error) => console.error('Unable to load Chairperson setup Barangay details:', error));
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (inviteStatus === 'checking') {
      setError('Please wait while we verify your invitation session.');
      return;
    }
    if (inviteStatus === 'invalid') return;
    if (!supabaseClient) {
      setError('Unable to access your invitation session. Please reload the page and try again.');
      return;
    }
    if (!sex) { setError('Please select your biological sex.'); return; }
    if (!/^09\d{9}$/.test(phone)) {
      setShowMobileValidationModal(true);
      return;
    }
    if (!birthdate) { setError('Please enter your birthdate.'); return; }
    if (new Date(birthdate) > new Date()) {
      setError('Birthdate cannot be in the future.');
      return;
    }
    const age = Math.floor((Date.now() - new Date(birthdate).getTime()) / 31557600000);
    if (age < 15 || age > 30) {
      setError('You must be between 15 and 30 years old (RA 10742).');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) { setError('Please enter your KABISIG email address.'); return; }
    if (!password) { setError('Please create your password.'); return; }
    if (!confirmPassword) { setError('Please confirm your password.'); return; }
    if (password !== confirmPassword) { setError('Password and Confirm Password do not match.'); return; }
    const checks = validatePassword(password);
    if (!checks.minLength || !checks.hasUpper || !checks.hasLower || !checks.hasNumber || !checks.hasSymbol) {
      setError('Password does not meet all security criteria listed below.');
      return;
    }
    setIsSubmitting(true);
    try {
      const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
      if (sessionError) {
        setError(`Unable to verify your invitation session: ${sessionError.message}`);
        return;
      }
      const sessionCandidate = sessionData.session || cachedSession;
      const session = sessionCandidate
        && Number(sessionCandidate.user.user_metadata?.role_id) === 2
        && sessionCandidate.user.user_metadata?.setup_completed === false
        && sessionCandidate.user.app_metadata?.setup_completed === false
        && sessionCandidate.user.email?.trim().toLowerCase() === cleanEmail
        ? sessionCandidate
        : null;
      setCachedSession(session);
      const setupToken = session?.access_token || apiSetupToken;
      if (!setupToken) {
        setInviteStatus('invalid');
        setError('Your session has expired. Please request a new invitation link.');
        return;
      }
      const sessionEmail = session?.user.email?.trim().toLowerCase() || email.trim().toLowerCase() || null;
      if (!sessionEmail || sessionEmail !== cleanEmail) {
        setError('The email address must match the invitation.');
        return;
      }
      const res = await kabisigApi.setupChairpersonPassword({
        email: sessionEmail,
        password: password,
        confirmPassword: confirmPassword,
        full_name: composedFullName || ('Hon. ' + firstName.trim() + ' ' + lastName.trim()).trim(),
        first_name: firstName.trim() || undefined,
        middle_name: middleName.trim() || undefined,
        last_name: lastName.trim() || undefined,
        suffix: suffix.trim() || undefined,
        phone: phone.trim() || null,
        birthdate: birthdate || undefined,
        sex: sex,
        address: address.trim() || undefined,
      }, setupToken);
      if (!res.success) {
        const responseMessage = res.message || 'Password setup failed. Please check your inputs and try again.';
        const lowerMessage = responseMessage.toLowerCase();
        if (
          lowerMessage.includes('already been used') ||
          lowerMessage.includes('unauthorized') ||
          lowerMessage.includes('invitation session')
        ) {
          setInviteStatus('invalid');
          setError(INVALID_INVITE_MESSAGE);
        } else {
          setError(getFirstValidationError({ errors: res.errors }) || responseMessage);
        }
        return;
      }
      localStorage.removeItem('setup_access_token');
      localStorage.removeItem('setup_token');
      localStorage.removeItem('setup_refresh_token');
      const loginRes = await kabisigApi.login(sessionEmail, password);
      if (!loginRes.success) {
        setError('Account configured. Please sign in manually with your new password.');
        return;
      }
      router.replace('/');
    } catch (err: any) {
      const responseData = err?.response?.data;
      const backendMessage = getFirstValidationError(err)
        || (typeof responseData?.message === 'string' ? responseData.message : null)
        || (typeof responseData?.error === 'string' ? responseData.error : null)
        || err?.message;
      setError(backendMessage || 'Setup failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const checks = validatePassword(password);
  const match = password.length > 0 && password === confirmPassword;
  const allPass = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasNumber && checks.hasSymbol && match;

  if (isCheckingSession || inviteStatus === 'checking') {
    return (
      <div role="status" className="min-h-screen flex items-center justify-center gap-3 bg-slate-50 text-sm font-semibold text-[#091d64]">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Verifying secure link...</span>
      </div>
    );
  }

  if (inviteStatus === 'invalid') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-lg">
          <AlertCircle className="mx-auto mb-4 h-10 w-10 text-rose-600" />
          <h1 className="mb-2 text-lg font-black text-slate-900">Invitation Link Invalid</h1>
          <p role="alert" className="mb-6 text-sm text-slate-600">{error || INVALID_INVITE_MESSAGE}</p>
          <a href="/" className="inline-flex items-center justify-center rounded-lg bg-[#091d64] px-5 py-3 text-sm font-bold text-white hover:bg-[#122878]">
            Return to Home
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-[2fr_3fr]">
      <div className="hidden lg:flex flex-col justify-between bg-[#091d64] text-white p-10">
        <div>
          <div className="flex items-center gap-3 mb-10">
            {barangayLogo ? (
              <img src={barangayLogo} alt={`${barangayName || 'Barangay'} logo`} className="w-10 h-10 rounded-full object-cover" onError={() => setBarangayLogo('')} />
            ) : (
              <KabisigLogo className="w-10 h-10" />
            )}
            <div>
              <p className="text-base font-black tracking-wide">KABISIG</p>
              <p className="text-[10px] text-slate-300 uppercase tracking-widest">Naga City SK Information System</p>
            </div>
          </div>
          <h2 className="text-2xl font-black leading-tight mb-3">Welcome, incoming SK Chairperson</h2>
          <p className="text-sm text-slate-200 leading-relaxed max-w-md">
            Set up your password to activate your official account for Barangay{' '}
            <span className="font-bold text-amber-400">{barangayName || 'your Barangay'}</span>.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <div className="mb-6 text-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-[#091d64] border border-blue-100 rounded-full text-[10px] font-black uppercase tracking-wider mb-3">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
              SK Chairperson First-Time Setup
            </span>
            <h1 className="text-lg font-black uppercase tracking-[0.14em] text-[#091d64]">Create Chairperson Password</h1>
            <p className="text-xs text-slate-500 mt-1">
              {barangayName ? ('Jurisdiction: Barangay ' + barangayName) : 'Set up your password to activate your official account'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">Official Email Address <span className="text-rose-500">*</span></label>
              <div className="relative">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                  placeholder="you@example.com" required />
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <div className="grid grid-cols-2 gap-4">
                <label className="block text-xs font-bold text-slate-900">First Name <span className="text-rose-500">*</span>
                  <div className="relative mt-1">
                    <input type="text" required value={firstName} onChange={(e) => setFirstName(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 font-normal placeholder-slate-400 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="Enter your first name" />
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </label>
                <label className="block text-xs font-bold text-slate-900">Middle Name
                  <div className="relative mt-1">
                    <input type="text" value={middleName} onChange={(e) => setMiddleName(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 font-normal placeholder-slate-400 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="Enter your middle name" />
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </label>
                <label className="block text-xs font-bold text-slate-900">Last Name <span className="text-rose-500">*</span>
                  <div className="relative mt-1">
                    <input type="text" required value={lastName} onChange={(e) => setLastName(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 font-normal placeholder-slate-400 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="Enter your last name" />
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </label>
                <label className="block text-xs font-bold text-slate-900">Suffix
                  <select value={suffix} onChange={(e) => setSuffix(e.target.value)}
                    className="mt-1 w-full h-[42px] px-3.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 font-normal focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 cursor-pointer">
                    <option value="">Suffix — None</option>
                    <option value="Jr.">Jr.</option>
                    <option value="Sr.">Sr.</option>
                    <option value="II">II</option>
                    <option value="III">III</option>
                    <option value="IV">IV</option>
                    <option value="V">V</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Contact, birthdate, sex, address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">Mobile Contact <span className="text-rose-500">*</span></label>
                <input type="tel" inputMode="numeric" maxLength={11} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                  placeholder=""
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                  />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">Birthdate <span className="text-rose-500">*</span></label>
                <input type="date" value={birthdate} max={new Date().toISOString().split('T')[0]} onChange={(e) => setBirthdate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                  required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">Biological Sex <span className="text-rose-500">*</span></label>
                <select value={sex} required onChange={(e) => setSex(e.target.value as typeof sex)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 cursor-pointer">
                  <option value="" disabled>Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">Address <span className="text-rose-500">*</span></label>
                <input type="text" value={address} onChange={(e) => setAddress(e.target.value)}
                  placeholder=""
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                  required />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">Create Password <span className="text-rose-500">*</span></label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                  placeholder="Create strong password" required />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">Confirm Password <span className="text-rose-500">*</span></label>
              <div className="relative">
                <input type={showConfirm ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                  placeholder="Confirm strong password" required />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!allPass && password.length > 0 && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-[11px]">
                <p className="font-bold text-slate-600 mb-1">Password Requirements:</p>
                <div className="grid grid-cols-2 gap-1 text-[10px]">
                  {[
                    ['At least 8 characters', checks.minLength],
                    ['One uppercase letter', checks.hasUpper],
                    ['One lowercase letter', checks.hasLower],
                    ['One number', checks.hasNumber],
                    ['One symbol', checks.hasSymbol],
                    ['Passwords match', match],
                  ].map(([label, ok]) => (
                    <div key={String(label)} className={'flex items-center gap-1.5 ' + (ok ? 'text-emerald-700 font-bold' : 'text-slate-400')}>
                      {ok ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />}
                      <span>{String(label)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            <button type="submit" disabled={isSubmitting || inviteStatus !== 'ready'}
              className="w-full py-3.5 bg-[#133285] hover:bg-[#112d75] disabled:opacity-60 text-white font-bold rounded-xl shadow-sm transition-all active:scale-[0.99] text-xs flex items-center justify-center gap-2 cursor-pointer mt-2">
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Configuring Chairperson Account...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-amber-300" />
                  <span>Save Password and Open Chairperson Dashboard</span>
                </>
              )}
            </button>

          </form>
        </div>
      </div>
      {showMobileValidationModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="mobile-validation-title"
            className="w-full max-w-sm rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-2xl"
          >
            <AlertCircle className="mx-auto mb-3 h-10 w-10 text-rose-600" />
            <h2 id="mobile-validation-title" className="mb-2 text-base font-black text-rose-700">Invalid Mobile Contact</h2>
            <p className="mb-5 text-sm text-slate-700">Mobile number must start with 09 and be exactly 11 digits.</p>
            <button
              type="button"
              onClick={() => setShowMobileValidationModal(false)}
              className="rounded-lg bg-rose-600 px-5 py-2 text-sm font-bold text-white hover:bg-rose-700"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChairpersonSetupPage() {
  return (
    <Suspense fallback={
      <div role="status" className="min-h-screen flex items-center justify-center gap-3 bg-slate-50 text-sm font-semibold text-[#091d64]">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Verifying secure link...</span>
      </div>
    }>
      <SetupForm />
    </Suspense>
  );
}