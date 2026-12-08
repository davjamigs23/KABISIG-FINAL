import React, { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { getPhilippineDateString } from '../lib/dateUtils';
import { YOUTH_SECTOR_OPTIONS } from '../lib/youthSectorOptions';
// Logo served from /public/icon.png (single source of truth)
import { 
  Building, 
  Users, 
  Calendar, 
  DollarSign, 
  Shield, 
  ArrowRight, 
  Check, 
  User, 
  Phone, 
  Mail, 
  MapPin, 
  BookOpen, 
  HeartHandshake, 
  FileText,
  Lock,
  Upload,
  Eye,
  ChevronLeft,
  ChevronDown,
  Globe,
  Loader2,
  AlertCircle,
  CheckCircle2,
  EyeOff,
  ShieldCheck
, ArrowLeft} from 'lucide-react';
import { BarangayTenant, Program, YouthProfile, UserRole } from '../types';
import { kabisigApi } from '../lib/api';
import { resolveUserRole } from '../lib/role-routing';
import PopupDialog, { PopupMessage } from './PopupDialog';

export function validatePassword(password: string) {
  return {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };
}

export function DecorativeBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
      <svg className="absolute top-0 left-0 w-[min(64vw,64vh)] aspect-square opacity-90" viewBox="0 0 500 500" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M-80 -80 C 180 -80, 260 160, 160 320 C 80 440, -80 380, -80 380 Z" fill="rgba(30, 58, 138, 0.08)" />
        <path d="M-120 -120 C 120 -120, 220 70, 120 250 C 50 350, -120 300, -120 300 Z" fill="rgba(219, 39, 119, 0.06)" />
        <path d="M-50 -50 C 80 -50, 180 200, 110 210 C 20 280, -50 220, -50 220 Z" fill="rgba(251, 191, 36, 0.05)" />
        <circle cx="120" cy="120" r="5" fill="rgba(30, 58, 138, 0.35)" />
        <circle cx="220" cy="80" r="6" fill="rgba(30, 58, 138, 0.25)" />
        <circle cx="180" cy="250" r="5" fill="rgba(219, 39, 119, 0.3)" />
        <circle cx="60" cy="300" r="5" fill="rgba(30, 58, 138, 0.3)" />
        <line x1="120" y1="120" x2="220" y2="80" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
        <line x1="120" y1="120" x2="180" y2="250" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
        <line x1="180" y1="250" x2="60" y2="300" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
        <line x1="60" y1="300" x2="120" y2="120" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
      </svg>

      <svg className="absolute top-0 right-0 w-[min(54vw,54vh)] aspect-square opacity-90" viewBox="0 0 400 400" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M450 -50 C 280 -50, 220 120, 300 240 C 360 320, 450 280, 450 280 Z" fill="rgba(219, 39, 119, 0.06)" />
        <path d="M480 -80 C 320 -80, 250 50, 320 180 C 370 260, 480 220, 480 220 Z" fill="rgba(251, 191, 36, 0.05)" />
      </svg>

      <svg className="absolute bottom-0 left-0 w-[min(54vw,54vh)] aspect-square opacity-90" viewBox="0 0 400 400" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M-50 450 C 120 450, 180 280, 100 160 C 40 80, -50 120, -50 120 Z" fill="rgba(219, 39, 119, 0.06)" />
        <path d="M-80 480 C 80 480, 150 350, 80 220 C 30 140, -80 180, -80 180 Z" fill="rgba(251, 191, 36, 0.05)" />
      </svg>

      <svg className="absolute bottom-0 right-0 w-[min(64vw,64vh)] aspect-square opacity-90" viewBox="0 0 500 500" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M580 580 C 320 580, 240 340, 340 180 C 420 60, 580 120, 580 120 Z" fill="rgba(30, 58, 138, 0.08)" />
        <path d="M620 620 C 380 620, 280 430, 380 250 C 450 150, 620 200, 620 200 Z" fill="rgba(219, 39, 119, 0.06)" />
        <path d="M550 550 C 420 550, 320 300, 390 290 C 480 220, 550 280, 550 280 Z" fill="rgba(251, 191, 36, 0.05)" />
        <circle cx="380" cy="380" r="5" fill="rgba(30, 58, 138, 0.35)" />
        <circle cx="280" cy="420" r="6" fill="rgba(219, 39, 119, 0.3)" />
        <circle cx="320" cy="250" r="5" fill="rgba(30, 58, 138, 0.3)" />
        <circle cx="440" cy="200" r="5" fill="rgba(251, 191, 36, 0.4)" />
        <line x1="380" y1="380" x2="280" y2="420" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
        <line x1="380" y1="380" x2="320" y2="250" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
        <line x1="320" y1="250" x2="440" y2="200" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
        <line x1="440" y1="200" x2="380" y2="380" stroke="rgba(30, 58, 138, 0.15)" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

export function KabisigLogo({ className = "w-28" }: { className?: string }) {
  return (
    <div className={`flex flex-col items-center text-center select-none ${className}`}>
      <img 
        src="/images/Kabisig_logo.png"
        alt="KABISIG Logo" 
        className="w-[220px] max-w-full h-auto object-contain"
        referrerPolicy="no-referrer"
      />
    </div>
  );
}

interface PublicPagesProps {
  onLogin: (email: string, role: UserRole, barangayId?: string, userObj?: any) => void;
  loginErrorMessage?: string | null;
  barangays: BarangayTenant[];
  programs: Program[];
  activeTab: string;
  setActiveTab: (tab: string) => void;
  forceChairpersonSetup?: boolean;
  chairpersonSetupEmail?: string;
  chairpersonTenantId?: string;
}

function calculateAgeFromISODate(value: string): number {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return 0;

  const birthDate = new Date(year, month - 1, day);
  if (
    birthDate.getFullYear() !== year
    || birthDate.getMonth() !== month - 1
    || birthDate.getDate() !== day
  ) return 0;

  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) {
    age -= 1;
  }
  return age;
}

function getSuggestedYouthSector(employmentStatus: string, educationStatus: string, currentSector: string): string {
  if (employmentStatus === 'Student') return 'In-School Youth';
  if (employmentStatus === 'Unemployed' && educationStatus === 'High School') {
    return 'Out-of-School Youth';
  }
  if (currentSector === 'In-School Youth' || currentSector === 'Out-of-School Youth') return '';
  return currentSector;
}

function createInitialSignUpForm() {
  return {
    firstName: '',
    middleName: '',
    lastName: '',
    suffix: '',
    sex: '' as '' | 'Male' | 'Female' | 'Prefer not to say',
    birthdate: '',
    mobile: '',
    guardianName: '',
    guardianContact: '',
    email: '',
    address: '',
    zone: '',
    school: '',
    educationalLevel: 'College' as any,
    course: '',
    year: '',
    youthSector: '',
    scholarStatus: 'Non-Scholar' as 'Scholar' | 'Non-Scholar',
    scholarshipSource: '' as '' | 'Government' | 'Private' | 'Academic' | 'NGO' | 'Other',
    scholarshipSourceDetail: '',
    password: '',
    confirmPassword: '',
    privacy_consent: false,
    profilePic: undefined,
    registeredRole: 'Youth Constituent' as any,
    idType: 'Student ID' as string,
    idNumber: '',
    idFrontFile: null as File | null,
    idBackFile: null as File | null,
    educational_status: '',
    employment_status: '',
    scholar_status: 'Non-Scholar',
    is_pwd: false,
    is_solo_parent: false,
    is_registered_voter: false,
    civil_status: 'Single' as NonNullable<YouthProfile['civilStatus']>,
  };
}

export default function PublicPages({
  onLogin,
  loginErrorMessage,
  barangays,
  programs,
  activeTab,
  setActiveTab,
  forceChairpersonSetup = false,
  chairpersonSetupEmail = '',
  chairpersonTenantId = '',
}: PublicPagesProps) {
  const hasOpenBarangays = barangays.some(b => b.is_registration_open === true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  useEffect(() => {
    if (loginErrorMessage) setLoginError(loginErrorMessage);
  }, [loginErrorMessage]);
  const [isSubmittingSignUp, setIsSubmittingSignUp] = useState(false);
  const [popupMsg, setPopupMsg] = useState<PopupMessage | null>(null);
  const showPopup = (message: string, type: PopupMessage['type'] = 'error') => {
    setPopupMsg({ title: type === 'success' ? 'Success' : type === 'error' ? 'Notice' : 'Information', message, type });
  };

  // Chairperson Password Setup State
  const [isChairpersonSetup, setIsChairpersonSetup] = useState(forceChairpersonSetup);
  const [chairpersonFullName, setChairpersonFullName] = useState('');
  const [chairpersonPassword, setChairpersonPassword] = useState('');
  const [chairpersonConfirmPassword, setChairpersonConfirmPassword] = useState('');
  const [showChairpersonPass, setShowChairpersonPass] = useState(false);
  const [showChairpersonConfirm, setShowChairpersonConfirm] = useState(false);
  const [setupBarangayName, setSetupBarangayName] = useState('');
  const [setupTenantId, setSetupTenantId] = useState('');
  const [isSettingUp, setIsSettingUp] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // Detect invitation links and direct Chairperson setup URLs.
  React.useEffect(() => {
    let isMounted = true;
    if (forceChairpersonSetup) {
      setIsChairpersonSetup(true);
      setEmail(chairpersonSetupEmail);
      if (chairpersonTenantId) {
        setSetupTenantId(chairpersonTenantId);
        const barangay = barangays.find((item) => item.id === chairpersonTenantId);
        if (barangay) setSetupBarangayName(barangay.name);
      }
      return () => { isMounted = false; };
    }

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const inviteEmail = params.get('invite_email');
      const tenantId = params.get('tenant_id');
      const isChairpersonSetupPath = window.location.pathname === '/chairperson-setup';
      if (inviteEmail || isChairpersonSetupPath) {
        if (inviteEmail) setEmail(inviteEmail);
        setIsChairpersonSetup(true);
        if (tenantId) {
          setSetupTenantId(tenantId);
          const bgy = barangays.find((b) => b.id === tenantId);
          if (bgy) setSetupBarangayName(bgy.name);
        } else if (isChairpersonSetupPath) {
          setSetupError(null);
          const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
          const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
          if (supabaseUrl && supabaseAnonKey) {
            const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
              auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
            });
            void supabaseClient.auth.getSession().then(({ data, error }) => {
              if (!isMounted) return;
              if (error) {
                setSetupError(error.message);
                return;
              }
              if (data.session?.user.email) setEmail(data.session.user.email);
            }).catch((error: unknown) => {
              if (isMounted) setSetupError(error instanceof Error ? error.message : 'Could not verify the Chairperson invitation session.');
            });
          }
        }
      }
    }
    return () => { isMounted = false; };
  }, [barangays, forceChairpersonSetup, chairpersonSetupEmail, chairpersonTenantId]);

  // Sign up state (Multi-step)
  const [signUpStep, setSignUpStep] = useState(1);
  const [signUpBarangayId, setSignUpBarangayId] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [birthdateError, setBirthdateError] = useState('');
  const [signUpForm, setSignUpForm] = useState(createInitialSignUpForm);
  const [youthSectorManuallySet, setYouthSectorManuallySet] = useState(false);
  const [idImagePreviewUrls, setIdImagePreviewUrls] = useState({ front: '', back: '' });
  const resetSignUpState = useCallback(() => {
    setSignUpForm(createInitialSignUpForm());
    setYouthSectorManuallySet(false);
    setSignUpStep(1);
    setSignUpBarangayId('');
    setCustomError(null);
    setBirthdateError('');
  }, []);

  useEffect(() => {
    if (activeTab !== 'signup') resetSignUpState();
  }, [activeTab, resetSignUpState]);

  useEffect(() => {
    const front = signUpForm.idFrontFile ? URL.createObjectURL(signUpForm.idFrontFile) : '';
    const back = signUpForm.idBackFile ? URL.createObjectURL(signUpForm.idBackFile) : '';
    setIdImagePreviewUrls({ front, back });
    return () => {
      if (front) URL.revokeObjectURL(front);
      if (back) URL.revokeObjectURL(back);
    };
  }, [signUpForm.idFrontFile, signUpForm.idBackFile]);

  // Rule #1: compose display name from split fields
    // Rule #1: compose display name from split fields
  const isOfficial = ['SK Chairperson', 'Barangay Admin', 'SK Kagawad', 'SK Secretary', 'SK Treasurer'].includes(signUpForm.registeredRole || '');
  const prefix = isOfficial ? 'Hon. ' : '';
  
  const signUpFullName = prefix + [
    signUpForm.firstName,
    signUpForm.middleName,
    signUpForm.lastName,
    signUpForm.suffix,
  ].map((p) => (p || '').trim()).filter(Boolean).join(' ').trim();

  const handleSignIn = async () => {
    setLoginError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setLoginError('Please enter your KABISIG email address.');
      return;
    }
    if (!password) {
      setLoginError('Please enter your password.');
      return;
    }

    setIsLoggingIn(true);
    try {
      const res = await kabisigApi.login(cleanEmail, password);
      if (!res.success || !res.token) {
        setLoginError(res.message || 'Invalid login credentials. Please check your email and password.');
        setIsLoggingIn(false);
        return;
      }

      const currentUser = await kabisigApi.getCurrentUser();
      if (!currentUser) {
        kabisigApi.logout();
        setLoginError('Your account signed in, but its role profile could not be loaded. Please try again.');
        return;
      }

      const dbUser = {
        ...currentUser,
        role_id: res.user?.role_id ?? currentUser.role_id,
        tenant_id: res.user?.tenant_id ?? currentUser.tenant_id,
        status: res.user?.status ?? currentUser.status,
      };
      const loginRoleId = Number(res.user?.role_id ?? dbUser.role_id);
      const residentProfile = Array.isArray(dbUser.resident_profile)
        ? dbUser.resident_profile[0]
        : dbUser.resident_profile;
      const youthVerificationStatus = residentProfile?.verification_status;
      if (
        loginRoleId === 4
        && (
          String(dbUser.status || '').toLowerCase() === 'pending'
          || String(youthVerificationStatus || '').toLowerCase() === 'pending'
        )
      ) {
        await kabisigApi.logout();
        setLoginError('Your account is pending approval. Please wait for your Barangay Chairperson to verify your account before logging in.');
        setIsLoggingIn(false);
        return;
      }
      const finalRole = loginRoleId === 4 ? 'Youth Constituent' : resolveUserRole(dbUser);
      if (!finalRole) {
        kabisigApi.logout();
        setLoginError('Your account role or SK Official position is not configured. Please contact your SK Federation President.');
        return;
      }
      let finalBarangay = dbUser?.tenant_id || '';

      if (finalRole === 'Super Admin') {
        finalBarangay = '';
      }

                  if (dbUser?.status === 'rejected') {
        setCustomError(`Access Denied!\n\nYour account application was rejected.\nReason: ${dbUser?.rejection_reason || 'No specific reason provided.'}\n\nPlease go to the "Create Account" tab to update your information and upload a valid ID again.`);
        setIsLoggingIn(false);
        return;
      }
      if (String(dbUser?.status || '').toLowerCase() === 'pending' && finalRole !== 'Youth Constituent') {
        if (finalRole !== 'Super Admin' && finalRole !== 'Barangay Admin') {
          localStorage.removeItem('token');
          localStorage.removeItem('kabisig_token');
          localStorage.removeItem('user');
          sessionStorage.clear();
          kabisigApi.setToken(null);
          setLoginError('Your account is still pending approval by your Sangguniang Kabataan Chairperson. Please contact your SK Chairperson.');
          setActiveTab('login');
        }
        setIsLoggingIn(false);
        return;
      }
      if (dbUser?.status === 'rejected') {
        showPopup('Access Denied!\n\nYour account application was rejected.');
        setIsLoggingIn(false);
        return;
      }

      onLogin(cleanEmail, finalRole, finalBarangay, dbUser);
    } catch (err: any) {
      setLoginError(err.message || 'Network error: Backend server unavailable.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSetupChairpersonPassword = async () => {
    setSetupError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setSetupError('Please enter your KABISIG email address.');
      return;
    }
    if (!chairpersonPassword) {
      setSetupError('Please create your password.');
      return;
    }
    if (!chairpersonConfirmPassword) {
      setSetupError('Please confirm your password.');
      return;
    }
    if (chairpersonPassword !== chairpersonConfirmPassword) {
      setSetupError('Password and Confirm Password do not match.');
      return;
    }

    const checks = validatePassword(chairpersonPassword);
    if (!checks.minLength || !checks.hasUpper || !checks.hasLower || !checks.hasNumber || !checks.hasSymbol) {
      setSetupError('Password does not meet all security criteria listed below.');
      return;
    }

    setIsSettingUp(true);
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !supabaseAnonKey) {
        setSetupError('This invitation link has already been used or has expired. Please log in normally or contact the Super Admin.');
        return;
      }
      const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
      const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
      const inviteSession = sessionData.session;
      let setupAccessToken = '';
      if (inviteSession) {
        if (
          sessionError ||
          inviteSession.user.user_metadata?.setup_completed !== false ||
          inviteSession.user.app_metadata?.setup_completed !== false ||
          inviteSession.user.email?.toLowerCase() !== cleanEmail
        ) {
          setSetupError('This invitation link has already been used or has expired. Please log in normally or contact the Super Admin.');
          return;
        }
        setupAccessToken = inviteSession.access_token;
      } else if (forceChairpersonSetup) {
        const apiToken = kabisigApi.getToken();
        const setupUser = apiToken ? await kabisigApi.getCurrentUser() : null;
        if (
          !apiToken
          || !setupUser
          || setupUser.email?.toLowerCase() !== cleanEmail
          || Number(setupUser.role_id) !== 2
          || setupUser.setup_completed === true
        ) {
          setSetupError('A valid Chairperson session is required. Please open the latest invitation email or contact the Super Admin.');
          return;
        }
        setupAccessToken = apiToken;
      } else {
        setSetupError('This invitation link has already been used or has expired. Please log in normally or contact the Super Admin.');
        return;
      }

      const res = await kabisigApi.setupChairpersonPassword({
        email: cleanEmail,
        password: chairpersonPassword,
        confirmPassword: chairpersonConfirmPassword,
        full_name: chairpersonFullName.trim() || 'Hon. SK Chairperson',
      }, setupAccessToken);

      if (!res.success || !res.user) {
        setSetupError(res.message || 'Password setup failed. Please check your inputs and try again.');
        setIsSettingUp(false);
        return;
      }

      const dbUser = res.user;
      const targetTenant = dbUser.tenant_id || setupTenantId || 'b0222222-2222-4000-8000-000000000012';

      // Automatically log in as Barangay Admin to route directly into Chairperson Dashboard
      onLogin(cleanEmail, 'Barangay Admin', targetTenant, dbUser);
    } catch (err: any) {
      setSetupError(err.message || 'Network error setting up Chairperson password.');
    } finally {
      setIsSettingUp(false);
    }
  };

  const handleSignUpSubmit = async () => {
    if (!signUpForm.birthdate || calculateAgeFromISODate(signUpForm.birthdate) < 15 || calculateAgeFromISODate(signUpForm.birthdate) > 30) {
      setCustomError('Youth constituents must be between 15 and 30 years old.');
      setSignUpStep(1);
      return;
    }
    if (!signUpForm.educational_status || !signUpForm.course.trim() || !signUpForm.school.trim() || !signUpForm.employment_status || !signUpForm.youthSector) {
      showPopup("Please go back to Step 3 and complete the education, employment, and youth sector fields.");
      setSignUpStep(3);
      return;
    }
    if (!signUpForm.educational_status || !signUpForm.employment_status) {
      showPopup("Please go back to Step 3 and fill out Educational Attainment and Employment Status.");
      setSignUpStep(3);
      return;
    }
    if (!signUpForm.educational_status || !signUpForm.employment_status) {
      setCustomError("Please go back to Step 3 and fill out Educational Attainment and Employment Status.");
      setSignUpStep(3);
      return;
    }
    if (!signUpForm.idFrontFile) {
      showPopup("A valid ID is required to register. Please upload your ID to continue.");
      setSignUpStep(4);
      return;
    }

    const resolvedBarangayId = signUpBarangayId || '';
    if (!resolvedBarangayId) {
      setCustomError('Please select a Barangay first before proceeding.');
      return;
    }
    if (!signUpForm.sex) {
      showPopup('Please select your gender.');
      setSignUpStep(1);
      return;
    }
    if (!signUpForm.registeredRole) {
      showPopup('Please select your Desired KABISIG Role.');
      return;
    }
    if (!signUpForm.email.trim()) {
      showPopup('Please enter your KABISIG email address.');
      return;
    }
    if (!signUpForm.privacy_consent) {
      showPopup('Please consent to the Data Privacy guidelines before proceeding.');
      return;
    }

    const checks = validatePassword(signUpForm.password);
    if (!checks.minLength || !checks.hasUpper || !checks.hasLower || !checks.hasNumber || !checks.hasSymbol) {
      showPopup('Password is not secure! It must be at least 8 characters long and include at least one uppercase letter, one lowercase letter, one number, and one symbol.');
      return;
    }

    if (signUpForm.password !== signUpForm.confirmPassword) {
      showPopup('Passwords do not match.');
      return;
    }

    setIsSubmittingSignUp(true);

    try {
      // Rules file: only youth can self-register. Officials invited by SA.
      const isOfficial = false;
      if (isOfficial) {
        const res = await kabisigApi.registerOfficial({
          email: signUpForm.email.trim(),
          password: signUpForm.password,
          full_name: signUpFullName,
          barangay_id: resolvedBarangayId,
          role: signUpForm.registeredRole || 'SK_OFFICIAL',
          phone: signUpForm.mobile.trim(),
        });
                if (!res.success) {
          const errorData = (res as any).details || res.error || {};
          let errorMessage = res.message || 'Error occurred.';
          
          if (typeof errorData === 'object' && errorData !== null) {
            const fieldErrors = Object.entries(errorData)
              .map(([field, msgs]) => `• ${field.replace(/_/g, ' ').toUpperCase()}: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`)
              .join('\n');
            if (fieldErrors) errorMessage += `\n\nPlease fix the following fields:\n${fieldErrors}`;
          } else if (typeof errorData === 'string' && errorData !== 'Unknown error') {
            errorMessage += `\n\n${errorData}`;
          }
          
          const isExistingEmail = (res as any).error?.code === 'EMAIL_ALREADY_REGISTERED';
          if (isExistingEmail) {
            errorMessage += '\n\nPlease use the Login tab for this account, or register with a different email address.';
          }
          
          setCustomError(errorMessage);
          setIsSubmittingSignUp(false);
          return;
        }
      } else {
         const educationalStatus = (signUpForm.educational_status || undefined) as 'Elementary' | 'High School' | 'Vocational' | 'College' | 'Post-Graduate' | 'Out of School Youth' | undefined;
         const employmentStatus = (signUpForm.employment_status || undefined) as 'Employed' | 'Unemployed' | 'Self-Employed' | 'Student' | undefined;

        const _compressAndReadB64 = (file: File): Promise<string> => {
          return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
              const img = new Image();
              img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800;
                const MAX_HEIGHT = 800;
                let width = img.width;
                let height = img.height;
                if (width > height) {
                  if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
                } else {
                  if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (ctx) ctx.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.7); // 70% quality
                const commaIdx = dataUrl.indexOf(',');
                resolve(commaIdx >= 0 ? dataUrl.substring(commaIdx + 1) : dataUrl);
              };
              img.onerror = reject;
              img.src = e.target?.result as string;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
        };

        let _idFrontBase64: string | undefined = undefined;
        if (signUpForm.idFrontFile) {
          _idFrontBase64 = await _compressAndReadB64(signUpForm.idFrontFile as File);
        }
        let _idBackBase64: string | undefined = undefined;
        if (signUpForm.idBackFile) {
          _idBackBase64 = await _compressAndReadB64(signUpForm.idBackFile as File);
        }

        const res = await kabisigApi.registerYouth({
          email: signUpForm.email.trim(),
          password: signUpForm.password,
          full_name: signUpFullName,
          first_name: signUpForm.firstName.trim(),
          middle_name: signUpForm.middleName.trim() || null,
          last_name: signUpForm.lastName.trim(),
          suffix: signUpForm.suffix.trim() || null,
          barangay_id: resolvedBarangayId,
          phone: signUpForm.mobile.trim(),
          guardian_name: signUpForm.guardianName.trim(),
          guardian_contact: signUpForm.guardianContact.trim(),
          profile_pic: typeof signUpForm.profilePic === 'string' ? signUpForm.profilePic : undefined,
          birthdate: (() => {
            const raw = signUpForm.birthdate;
            if (!raw) return '';
            const parts = raw.split(/[\/\-]/);
            if (parts.length === 3) {
              if (parts[0].length === 4) return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`; // YYYY-MM-DD
              if (parts[2].length === 4) return `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`; // MM-DD-YYYY
            }
            return raw;
          })(),
          sex: signUpForm.sex,
      address: signUpForm.address,
      zone: signUpForm.zone,
          educational_status: educationalStatus,
          employment_status: employmentStatus,
          scholar_status: signUpForm.scholar_status || 'Non-Scholar',
          scholarship_source: signUpForm.scholarshipSource || undefined,
          scholarship_source_detail: signUpForm.scholarshipSource === 'Other' ? signUpForm.scholarshipSourceDetail.trim() : '',
          civil_status: signUpForm.civil_status || 'Single',
          marital_status: signUpForm.civil_status || 'Single',
          is_pwd: signUpForm.is_pwd || signUpForm.youthSector === 'Youth with Special Needs / PWD',
          is_solo_parent: signUpForm.is_solo_parent || signUpForm.youthSector === 'Solo Parent Youth',
          is_registered_voter: signUpForm.is_registered_voter,
          privacy_consent: signUpForm.privacy_consent,
          id_type: signUpForm.idFrontFile ? signUpForm.idType : undefined,
          id_number: signUpForm.idFrontFile ? signUpForm.idNumber.trim() : undefined,
          youth_sector: signUpForm.youthSector,
          course: signUpForm.course,
          school: signUpForm.school,
          year: signUpForm.year,
          id_document_name: signUpForm.idFrontFile ? signUpForm.idFrontFile.name : undefined,
          id_document_mime: signUpForm.idFrontFile ? signUpForm.idFrontFile.type : undefined,
          id_document_base64: _idFrontBase64,
          id_back_document_name: signUpForm.idBackFile ? signUpForm.idBackFile.name : undefined,
          id_back_document_mime: signUpForm.idBackFile ? signUpForm.idBackFile.type : undefined,
          id_back_document_base64: _idBackBase64,
        });
                if (!res.success) {
          const errorData = (res as any).details || res.error || {};
          let errorMessage = res.message || 'Error occurred.';
          
          if (typeof errorData === 'object' && errorData !== null) {
            const fieldErrors = Object.entries(errorData)
              .map(([field, msgs]) => `• ${field.replace(/_/g, ' ').toUpperCase()}: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`)
              .join('\n');
            if (fieldErrors) errorMessage += `\n\nPlease fix the following fields:\n${fieldErrors}`;
          } else if (typeof errorData === 'string' && errorData !== 'Unknown error') {
            errorMessage += `\n\n${errorData}`;
          }
          
          const isExistingEmail = (res as any).error?.code === 'EMAIL_ALREADY_REGISTERED';
          if (isExistingEmail) {
            errorMessage += '\n\nPlease use the Login tab for this account, or register with a different email address.';
          }
          
          setCustomError(errorMessage);
          setIsSubmittingSignUp(false);
          return;
        }
      }

      showPopup('Registration submitted successfully!\n\nYour profile has been saved into the database and is pending validation by your Sangguniang Kabataan officials.', 'success');
      resetSignUpState();
      setActiveTab('login');
    } catch (err: any) {
      showPopup(`Registration error: ${err.message || 'Network error.'}`);
    } finally {
      setIsSubmittingSignUp(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 relative overflow-x-hidden">
      <main className="flex-grow">
        {(activeTab === 'home' || activeTab === 'login') && (
          <section className="relative min-h-screen">
            <div className="relative flex min-h-screen w-full items-center justify-center bg-[#f8fafc] px-4 py-12 sm:px-8">
              <DecorativeBackground />

            <div className="relative z-10 w-full max-w-[440px] flex flex-col items-center animate-in fade-in zoom-in-95 duration-300">
              {!isChairpersonSetup && <button onClick={() => setActiveTab('_landing')} className="self-start mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#091d64] cursor-pointer transition-colors"><ChevronLeft className="w-4 h-4" /> Back to Home</button>}
              <div className="w-full bg-white rounded-[2rem] border border-slate-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8 sm:p-10 flex flex-col items-center">
                {!isChairpersonSetup && <KabisigLogo className="mb-4" />}
                
                <div className="w-6 h-0.5 bg-amber-400 rounded-full mb-2"></div>
                
                {isChairpersonSetup ? (
                  <>
                    <div className="flex justify-center mb-4">
                      <img src="/images/kabisig_logo.jpg" alt="KABISIG" className="w-24 h-24 rounded-full object-cover shadow-lg border-2 border-white" />
                    </div>
                    <div className="mb-4 text-center">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-[#091d64] border border-blue-100 rounded-full text-[10px] font-black uppercase tracking-wider mb-2">
                        <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
                        SK Chairperson First-Time Setup
                      </span>
                      <p className="text-lg font-black uppercase tracking-[0.14em] text-[#091d64]">
                        Create Chairperson Password
                      </p>
                      <p className="text-xs text-slate-500 mt-1 max-w-xs">
                        {setupBarangayName ? `Jurisdiction: Barangay ${setupBarangayName}` : 'Set up your password to activate your official account'}
                      </p>
                    </div>

                    <div className="w-full space-y-3.5">
                      {/* Chairperson Email */}
                      <div>
                        <label className="block text-xs font-bold text-slate-900 mb-1 font-sans">
                          Official Email Address <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative w-full">
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors font-mono text-xs"
                            placeholder=""
                            required
                          />
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      {/* Chairperson Full Name (Optional) */}
                      <div>
                        <label className="block text-xs font-bold text-slate-900 mb-1 font-sans">
                          Chairperson Full Name <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <div className="relative w-full">
                          <input
                            type="text"
                            value={chairpersonFullName}
                            onChange={(e) => setChairpersonFullName(e.target.value)}
                            className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                            placeholder=""
                          />
                          <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      {/* Create Password */}
                      <div>
                        <label className="block text-xs font-bold text-slate-900 mb-1 font-sans">
                          Create Password <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative w-full">
                          <input
                            type={showChairpersonPass ? "text" : "password"}
                            value={chairpersonPassword}
                            onChange={(e) => setChairpersonPassword(e.target.value)}
                            className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                            placeholder=""
                            required
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <button
                            type="button"
                            onClick={() => setShowChairpersonPass(!showChairpersonPass)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                          >
                            {showChairpersonPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Confirm Password */}
                      <div>
                        <label className="block text-xs font-bold text-slate-900 mb-1 font-sans">
                          Confirm Password <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative w-full">
                          <input
                            type={showChairpersonConfirm ? "text" : "password"}
                            value={chairpersonConfirmPassword}
                            onChange={(e) => setChairpersonConfirmPassword(e.target.value)}
                            className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                            placeholder=""
                            required
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <button
                            type="button"
                            onClick={() => setShowChairpersonConfirm(!showChairpersonConfirm)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                          >
                            {showChairpersonConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Password Checklist */}
                      {(() => {
                        const checks = validatePassword(chairpersonPassword);
                        const match = chairpersonPassword.length > 0 && chairpersonPassword === chairpersonConfirmPassword;
                        const allPass = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasNumber && checks.hasSymbol && match;
                        if (allPass) return null;
                        return (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-[11px]">
                            <p className="font-bold text-slate-600 mb-1">Password Requirements:</p>
                            <div className="grid grid-cols-2 gap-1 text-[10px]">
                              <div className={`flex items-center gap-1.5 ${checks.minLength ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                                {checks.minLength ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />}
                                <span>8+ characters</span>
                              </div>
                              <div className={`flex items-center gap-1.5 ${checks.hasUpper ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                                {checks.hasUpper ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />}
                                <span>Uppercase (A-Z)</span>
                              </div>
                              <div className={`flex items-center gap-1.5 ${checks.hasLower ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                                {checks.hasLower ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />}
                                <span>Lowercase (a-z)</span>
                              </div>
                              <div className={`flex items-center gap-1.5 ${checks.hasNumber ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                                {checks.hasNumber ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />}
                                <span>Number (0-9)</span>
                              </div>
                              <div className={`flex items-center gap-1.5 ${checks.hasSymbol ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                                {checks.hasSymbol ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />}
                                <span>Symbol (!@#$...)</span>
                              </div>
                              <div className={`flex items-center gap-1.5 ${match ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                                {match ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />}
                                <span>Passwords match</span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {setupError && (
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2 animate-in fade-in">
                          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                          <span className="leading-snug">{setupError}</span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isSettingUp}
                        onClick={handleSetupChairpersonPassword}
                        className="w-full py-3.5 bg-[#133285] hover:bg-[#112d75] disabled:opacity-60 text-white font-sans font-bold rounded-xl shadow-sm transition-all active:scale-[0.99] text-xs flex items-center justify-center gap-2 cursor-pointer mt-2"
                      >
                        {isSettingUp ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-white" />
                            <span>Configuring Chairperson Account...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-4 h-4 text-amber-300" />
                            <span>Save Password & Open Chairperson Dashboard</span>
                          </>
                        )}
                      </button>

                    </div>
                  </>
                ) : (
                  <>
                    <div className="mb-4 text-center">
                      <p className="text-lg font-black uppercase tracking-[0.18em] text-[#091d64]">Welcome to KABISIG</p>
                    </div>

                    <div className="w-full space-y-4">
                      {/* Email */}
                      <div>
                        <label className="block text-xs font-bold text-slate-900 mb-1.5 font-sans">
                          Email
                        </label>
                        <div className="relative w-full">
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !isLoggingIn) { e.preventDefault(); handleSignIn(); } }}
                            className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder="Enter Email"
                            required
                          />
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      {/* Password */}
                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="block text-xs font-bold text-slate-900 font-sans">
                            Password
                          </label>
                          <button type="button" onClick={async () => { if (!email.trim()) { showPopup('Please enter your registered email address first, then click Forgot Password.'); return; } try { const res = await kabisigApi.requestPasswordReset(email.trim()); showPopup(res.success ? 'Password reset instructions have been sent to ' + email + '. Check your email for the reset link.' : 'Error: ' + (res.message || 'Could not send reset link.'), res.success ? 'success' : 'error'); } catch (err: any) { showPopup('Error: ' + (err.message || 'Could not send reset link.')); } }} className="text-xs text-[#1a237e] font-bold hover:underline cursor-pointer">Forgot Password?</button>
                        </div>
                        <div className="relative w-full">
                          <input
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !isLoggingIn) { e.preventDefault(); handleSignIn(); } }}
                            className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder="Enter Password"
                            required
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Link to Chairperson First-Time Setup */}
                      <div className="text-center pt-0.5">
                      </div>

                      {/* Login Error Notification */}
                      {loginError && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2 animate-in fade-in">
                          <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                          <span className="leading-snug">{loginError}</span>
                        </div>
                      )}

                      <button
                        disabled={isLoggingIn}
                        onClick={handleSignIn}
                        className="w-full py-3.5 bg-[#133285] hover:bg-[#112d75] disabled:opacity-60 text-white font-sans font-bold rounded-xl shadow-sm transition-all active:scale-[0.99] text-sm flex items-center justify-center gap-2 cursor-pointer mt-2"
                      >
                        {isLoggingIn ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-white" />
                            <span>Authenticating with Database...</span>
                          </>
                        ) : (
                          <span>Sign In to Portal</span>
                        )}
                      </button>
                    </div>
                  </>
                )}
                
                <div className="relative flex py-5 items-center w-full">
                  <div className="flex-grow border-t border-slate-100"></div>
                  <span className="flex-shrink mx-4 text-xs text-slate-400 font-normal">or</span>
                  <div className="flex-grow border-t border-slate-100"></div>
                </div>

                {/* Transparency Button */}
                <div className="w-full">
                  <button
                    onClick={() => onLogin('viewer@kabisig.ph', 'Viewer')}
                    className="w-full py-3 bg-[#eef2ff] hover:bg-[#e0e7ff] text-[#4f46e5] font-sans font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-[#4f46e5]" />
                    View Public Transparency Portal
                  </button>
                </div>

                {/* Register Link */}
                <div className="mt-6 text-center text-xs text-slate-500 font-sans">
                  New to KABISIG?{' '}
                  <button 
                    onClick={() => { resetSignUpState(); setActiveTab('signup'); }}
                    className="text-[#1a237e] font-bold hover:underline transition-colors cursor-pointer"
                  >
                    Create Account
                  </button>
                </div>
              </div>
            </div>
            </div>
          </section>
        )}

        {/* YOUTH SIGN UP MULTI-STEP PAGE */}
        {activeTab === 'transparency' && (
          <div className="min-h-screen bg-slate-50 p-8">
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="text-center mb-8">
                <h1 className="text-3xl font-black text-[#091d64]">Public Transparency Portal</h1>
                <p className="text-slate-500 mt-2">Access public records, budget summaries, and SK programs.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                  <h3 className="font-bold text-slate-800 mb-2">Budget Transparency</h3>
                  <p className="text-xs text-slate-500">View public expenses, itemized budgets, and COA-ready reports.</p>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                  <h3 className="font-bold text-slate-800 mb-2">SK Programs</h3>
                  <p className="text-xs text-slate-500">Browse active programs, schedules, and accomplishment reports.</p>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                  <h3 className="font-bold text-slate-800 mb-2">Announcements</h3>
                  <p className="text-xs text-slate-500">Read official SK announcements and public advisories.</p>
                </div>
              </div>
              <div className="text-center pt-8">
                <button onClick={() => setActiveTab('home')} className="px-6 py-2 bg-[#091d64] text-white rounded-lg font-bold text-sm">Back to Landing Page</button>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'signup' && (
          <section className="relative min-h-screen flex flex-col items-center justify-center bg-white px-4 py-12">
            <DecorativeBackground />

            <div className="relative z-10 w-full max-w-[500px]">
              <div id="signup-card" className="bg-white rounded-3xl border border-slate-100 shadow-xl overflow-hidden p-8 sm:p-10 relative">
                {signUpStep === 1 && (
                <button
                  type="button"
                  onClick={() => { resetSignUpState(); setActiveTab('login'); }}
                  className="absolute top-4 left-4 flex items-center gap-1.5 text-xs text-slate-500 hover:text-[#091d64] font-bold cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                </button>
                )}
                
                {signUpStep > 1 && (
                  <button 
                    type="button"
                    onClick={() => setSignUpStep(signUpStep - 1)}
                    className="absolute top-6 left-6 text-slate-500 hover:text-slate-800 flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Back
                  </button>
                )}

                <div className="flex flex-col items-center mb-4">
                  <KabisigLogo className="mb-2" />
                  <div className="w-6 h-0.5 bg-amber-400 rounded-full mb-3"></div>
                </div>

                <div className="flex w-full p-1 bg-slate-100 rounded-xl mb-5 border border-slate-200/70">
                  <button
                    type="button"
                    onClick={() => { resetSignUpState(); setActiveTab('login'); }}
                    className="flex-1 py-2 text-xs font-bold rounded-lg transition-all text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => { resetSignUpState(); setActiveTab('signup'); }}
                    className="flex-1 py-2 text-xs font-bold rounded-lg transition-all bg-white text-[#133285] shadow-xs cursor-pointer"
                  >
                    Create Account
                  </button>
                </div>

                <div className="text-center mb-6">
                  {signUpStep === 1 && (
                    <>
                      <h2 className="font-sans font-extrabold text-[#091d64] text-lg tracking-[0.1em] uppercase mb-1.5">
                        CREATE YOUTH PROFILE
                      </h2>
                      <p className="text-xs text-slate-500">
                        Provide your basic personal details to create your youth profile.
                      </p>
                    </>
                  )}
                  {signUpStep === 2 && (
                    <>
                      <h2 className="font-sans font-extrabold text-[#091d64] text-lg tracking-[0.1em] uppercase mb-1.5">
                        CONTACT & RESIDENCY
                      </h2>
                      <p className="text-xs text-slate-500">
                        Provide your current phone number and purok/zone.
                      </p>
                    </>
                  )}
                  {signUpStep === 3 && (
                    <>
                      <h2 className="font-sans font-extrabold text-[#091d64] text-lg tracking-[0.1em] uppercase mb-1.5">
                        EDUCATION & STATUS
                      </h2>
                      <p className="text-xs text-slate-500">
                        Specify your current status and school or institution.
                      </p>
                    </>
                  )}
                  {signUpStep === 4 && (
                    <>
                      <h2 className="font-sans font-extrabold text-[#091d64] text-lg tracking-[0.1em] uppercase mb-1.5">
                        CREATE YOUR ACCOUNT
                      </h2>
                      <p className="text-xs text-slate-500">
                        Fill in the details below to complete your KABISIG account.
                      </p>
                    </>
                  )}
                </div>

                <div className="space-y-4">
                  {signUpStep === 1 && (
                    <div className="space-y-4">
                      {/* Barangay Selection */}
                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="block text-xs font-bold text-slate-700 font-sans">
                            Home Barangay<span className="text-red-500">*</span>
                          </label>
                          <a 
                            href="#barangay-info" 
                            onClick={(e) => { e.preventDefault(); showPopup('Barangay information is sourced from the official KABISIG registry and is used for tenant association.', 'info'); }}
                            className="text-[10px] text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded"
                          >
                            27 Naga Barangays
                          </a>
                        </div>
                        <div className="relative w-full">
                          <select 
                            value={signUpBarangayId || ""}
                            onChange={(e) => setSignUpBarangayId(e.target.value)}
                            disabled={!hasOpenBarangays}
                            className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors font-bold cursor-pointer appearance-none"
                          >
                            <option value="">Select a Barangay</option>
                            {barangays.map(barangay => (
                              <option
                                key={barangay.id}
                                value={barangay.id}
                                disabled={!barangay.is_registration_open}
                              >
                                {barangay.name}
                                {!barangay.is_registration_open && ' (No active Chairperson assigned)'}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                        {!hasOpenBarangays && (
                          <p className="mt-2 text-xs text-slate-500">
                            Registration is currently closed for all barangays pending chairperson setup.
                          </p>
                        )}
                      </div>

                      {/* Rule #1: Split name fields */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            First Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={signUpForm.firstName}
                            onChange={(e) => setSignUpForm({...signUpForm, firstName: e.target.value})}
                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder=""
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Last Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={signUpForm.lastName}
                            onChange={(e) => setSignUpForm({...signUpForm, lastName: e.target.value})}
                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder=""
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Middle Name <span className="text-slate-400 font-normal">(Optional)</span>
                          </label>
                          <input
                            type="text"
                            value={signUpForm.middleName}
                            onChange={(e) => setSignUpForm({...signUpForm, middleName: e.target.value})}
                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder=""
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Suffix <span className="text-slate-400 font-normal">(Optional)</span>
                          </label>
                          <select
                            value={signUpForm.suffix}
                            onChange={(e) => setSignUpForm({...signUpForm, suffix: e.target.value})}
                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors cursor-pointer"
                          >
                            <option value="">None</option>
                            <option value="Jr.">Jr.</option>
                            <option value="Sr.">Sr.</option>
                            <option value="II">II</option>
                            <option value="III">III</option>
                            <option value="IV">IV</option>
                            <option value="V">V</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Biological Sex <span className="text-red-500">*</span>
                          </label>
                          <div className="relative w-full">
                            <select 
                              value={signUpForm.sex}
                              onChange={(e) => setSignUpForm({...signUpForm, sex: e.target.value as typeof signUpForm.sex})}
                              className="w-full pl-3.5 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none appearance-none cursor-pointer"
                              required
                            >
                              <option value="" disabled>Select Gender</option>
                              <option value="Male">Male</option>
                              <option value="Female">Female</option>
                              <option value="Prefer not to say">Prefer not to say</option>
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Birthdate <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="date"
                            autoComplete="bday"
                            max={getPhilippineDateString()}
                            value={signUpForm.birthdate}
                            onChange={(event) => {
                              setBirthdateError('');
                              setSignUpForm(previous => ({ ...previous, birthdate: event.target.value }));
                            }}
                            onBlur={() => {
                              const age = calculateAgeFromISODate(signUpForm.birthdate);
                              setBirthdateError(!signUpForm.birthdate || age < 15 || age > 30 ? 'Age must be between 15 and 30.' : '');
                            }}
                            placeholder="YYYY-MM-DD"
                            aria-label="Birthdate"
                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none"
                            required
                          />
                          {birthdateError && <p className="mt-1 text-[10px] font-semibold text-rose-600">{birthdateError}</p>}
                        </div>
                      </div>
                    </div>
                  )}

                  {signUpStep === 2 && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                          Mobile Phone Number <span className="text-red-500">*</span>
                        </label>
                        <div className="relative w-full">
                      <input
                        type="tel"
                        maxLength={11}
                        className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                        value={signUpForm.mobile}
                        onChange={(e) => setSignUpForm({ ...signUpForm, mobile: e.target.value.replace(/[^0-9]/g, '') })}
                        placeholder=""
                      />
                          <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-4">
                        <div className="col-span-2">
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Street Address <span className="text-red-500">*</span>
                          </label>
                          <div className="relative w-full">
                            <input
                              type="text"
                              value={signUpForm.address}
                              onChange={(e) => setSignUpForm({...signUpForm, address: e.target.value})}
                              className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none"
                              placeholder=""
                              required
                            />
                            <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Zone / Purok <span className="text-red-500">*</span>
                          </label>
                          <div className="relative w-full">
                            <input
                              type="text"
                              value={signUpForm.zone}
                              onChange={(e) => setSignUpForm({...signUpForm, zone: e.target.value})}
                              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none"
                              placeholder=""
                              required
                            />
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Parent / Guardian Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={signUpForm.guardianName}
                            onChange={(e) => setSignUpForm(previous => ({ ...previous, guardianName: e.target.value }))}
                            className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none"
                            placeholder=""
                            maxLength={200}
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                            Parent / Guardian Contact <span className="text-red-500">*</span>
                          </label>
                      <input
                        type="tel"
                        maxLength={11}
                        className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none"
                        value={signUpForm.guardianContact}
                        onChange={(e) => setSignUpForm({ ...signUpForm, guardianContact: e.target.value.replace(/[^0-9]/g, '') })}
                        placeholder=""
                      />
                        </div>
                      </div>
                    </div>
                  )}

                  {signUpStep === 3 && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">Educational Attainment <span className="text-red-500">*</span></label>
<select value={signUpForm.educational_status || ''} onChange={(e) => {
  const educationalStatus = e.target.value;
  setSignUpForm(previous => ({
    ...previous,
    educational_status: educationalStatus,
    youthSector: youthSectorManuallySet
      ? previous.youthSector
      : getSuggestedYouthSector(previous.employment_status, educationalStatus, previous.youthSector),
  }));
}} className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none appearance-none cursor-pointer" required>
  <option value="" disabled>Select Educational Level</option>
  <option value="Elementary">Elementary</option>
  <option value="High School">High School (Junior/Senior)</option>
  <option value="College">College</option>
  <option value="Vocational">Vocational / Tech-Voc</option>
  <option value="Post-Graduate">Post-Graduate</option>
  <option value="Out of School Youth">Out of School Youth</option>
</select>

                <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans mt-4">Course / Program <span className="text-rose-500">*</span></label>
                <input type="text" value={signUpForm.course || ''} onChange={(e) => setSignUpForm({...signUpForm, course: e.target.value})} placeholder="" className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none" required />

                <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans mt-4">School / University <span className="text-rose-500">*</span></label>
                <input type="text" value={signUpForm.school || ''} onChange={(e) => setSignUpForm({...signUpForm, school: e.target.value})} placeholder="" className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none" required />

<label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans mt-4">Employment Status <span className="text-red-500">*</span></label>
<select value={signUpForm.employment_status || ''} onChange={(e) => {
  const employmentStatus = e.target.value;
  setSignUpForm(previous => ({
    ...previous,
    employment_status: employmentStatus,
    youthSector: youthSectorManuallySet
      ? previous.youthSector
      : getSuggestedYouthSector(employmentStatus, previous.educational_status, previous.youthSector),
  }));
}} className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none appearance-none cursor-pointer" required>
  <option value="" disabled>Select Employment Status</option>
  <option value="Student">Student</option>
  <option value="Employed">Employed</option>
  <option value="Self-Employed">Self-Employed</option>
  <option value="Unemployed">Unemployed</option>
</select>

<label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans mt-4">Youth Sector <span className="text-red-500">*</span></label>
<select
  value={signUpForm.youthSector}
  onChange={(e) => {
    setYouthSectorManuallySet(true);
    setSignUpForm(previous => ({ ...previous, youthSector: e.target.value }));
  }}
  className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none appearance-none cursor-pointer"
  required
>
  <option value="" disabled>Select Youth Sector</option>
  {YOUTH_SECTOR_OPTIONS.map((option) => (
    <option key={option.value} value={option.value}>{option.label}</option>
  ))}
</select>

                <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans mt-4">Year Level <span className="text-red-500">*</span></label>
                <input type="text" value={signUpForm.year || ""} onChange={(e) => setSignUpForm({...signUpForm, year: e.target.value})} placeholder="" className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none" required />


<label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans mt-4">Scholarship Status <span className="text-red-500">*</span></label>
<select value={signUpForm.scholar_status || 'Non-Scholar'} onChange={(e) => setSignUpForm({...signUpForm, scholar_status: e.target.value, scholarshipSource: e.target.value === 'Scholar' ? signUpForm.scholarshipSource : '', scholarshipSourceDetail: e.target.value === 'Scholar' && signUpForm.scholarshipSource === 'Other' ? signUpForm.scholarshipSourceDetail : ''})} className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none appearance-none cursor-pointer" required>
  <option value="Non-Scholar">Non-Scholar</option>
  <option value="Scholar">Scholar / Grantee</option>
</select>

{signUpForm.scholar_status === 'Scholar' && (
  <div className="mt-4">
    <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
      Scholarship Source <span className="text-rose-500">*</span>
    </label>
    <select
      value={signUpForm.scholarshipSource}
      onChange={(e) => setSignUpForm({
        ...signUpForm,
        scholarshipSource: e.target.value as typeof signUpForm.scholarshipSource,
        scholarshipSourceDetail: e.target.value === 'Other' ? signUpForm.scholarshipSourceDetail : '',
      })}
      className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none appearance-none cursor-pointer"
      required
    >
      <option value="" disabled>Select Scholarship Source</option>
      <option value="Government">Government (DOST, CHED, CMO, etc.)</option>
      <option value="Private">Private (Corporate, Foundation)</option>
      <option value="Academic">Academic (University-funded)</option>
      <option value="NGO">NGO / Civic Organization</option>
      <option value="Other">Other (specify below)</option>
    </select>
    {signUpForm.scholarshipSource === 'Other' && (
      <input
        type="text"
        placeholder="e.g., Barangay-funded sports scholarship"
        value={signUpForm.scholarshipSourceDetail}
        onChange={(e) => setSignUpForm({ ...signUpForm, scholarshipSourceDetail: e.target.value })}
        className="w-full px-4 py-3 border border-slate-200 rounded-lg text-sm mt-2"
        required
      />
    )}
  </div>
)}

<label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans mt-4">Civil Status <span className="text-red-500">*</span></label>
<select value={signUpForm.civil_status || 'Single'} onChange={(e) => setSignUpForm({...signUpForm, civil_status: e.target.value as NonNullable<YouthProfile['civilStatus']>})} className="w-full pl-3 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none appearance-none cursor-pointer" required>
  <option value="Single">Single</option>
  <option value="Married">Married</option>
  <option value="Widowed">Widowed</option>
  <option value="Separated">Separated</option>
</select>

<div className="mt-5">
  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
    <input type="checkbox" checked={signUpForm.is_registered_voter} onChange={e => setSignUpForm({...signUpForm, is_registered_voter: e.target.checked})} className="w-4 h-4 rounded border-slate-300 text-[#091d64] focus:ring-[#091d64]" />
    Registered Voter
  </label>
</div>
                      </div>

                      
                    </div>
                  )}

                  {signUpStep === 4 && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                          Email
                        </label>
                        <div className="relative w-full">
                          <input
                            type="email"
                            name="youth-email"
                            autoComplete="off"
                            value={signUpForm.email}
                            onChange={(e) => setSignUpForm({...signUpForm, email: e.target.value})}
                            className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder="Enter Email"
                            required
                          />
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                          Password
                        </label>
                        <div className="relative w-full">
                          <input
                            type={showPassword ? "text" : "password"}
                            name="youth-password"
                            autoComplete="new-password"
                            value={signUpForm.password}
                            onChange={(e) => setSignUpForm({...signUpForm, password: e.target.value})}
                            className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder="Enter Password"
                            required
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        
                        {(() => {
                          const checks = validatePassword(signUpForm.password);
                          const allPass = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasNumber && checks.hasSymbol;
                          if (allPass) return null;
                          return (
                            <div className="mt-2 p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1.5 text-[11px]">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                                Password Requirements:
                              </span>
                              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                                <div className={`flex items-center gap-1.5 ${checks.minLength ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                                  <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${checks.minLength ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                                    {checks.minLength ? '✓' : '•'}
                                  </span>
                                  <span>At least 8 characters</span>
                                </div>
                                <div className={`flex items-center gap-1.5 ${checks.hasUpper ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                                  <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${checks.hasUpper ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                                    {checks.hasUpper ? '✓' : '•'}
                                  </span>
                                  <span>1 Uppercase (A-Z)</span>
                                </div>
                                <div className={`flex items-center gap-1.5 ${checks.hasLower ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                                  <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${checks.hasLower ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                                    {checks.hasLower ? '✓' : '•'}
                                  </span>
                                  <span>1 Lowercase (a-z)</span>
                                </div>
                                <div className={`flex items-center gap-1.5 ${checks.hasNumber ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                                  <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${checks.hasNumber ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                                    {checks.hasNumber ? '✓' : '•'}
                                  </span>
                                  <span>1 Number (0-9)</span>
                                </div>
                                <div className={`flex items-center gap-1.5 col-span-2 ${checks.hasSymbol ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                                  <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${checks.hasSymbol ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                                    {checks.hasSymbol ? '✓' : '•'}
                                  </span>
                                  <span>1 Symbol (!@#$%^&*...)</span>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5 font-sans">
                          Confirm Password
                        </label>
                        <div className="relative w-full">
                          <input
                            type={showConfirmPassword ? "text" : "password"}
                            name="youth-confirm-password"
                            autoComplete="new-password"
                            value={signUpForm.confirmPassword}
                            onChange={(e) => setSignUpForm({...signUpForm, confirmPassword: e.target.value})}
                            className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300 focus:border-slate-300 transition-colors"
                            placeholder=""
                            required
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                          >
                            {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* ID Verification (Panel rec #12 - Option A) */}
                      <div className="p-3 bg-blue-50/50 border border-blue-100 rounded-lg space-y-3">
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-[#091d64] block mb-1">Identity Verification</span>
                          <p className="text-[10px] text-slate-500">Upload a valid ID. This helps the SK Chairperson approve your account faster.</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-700 mb-1">ID Type</label>
                            <select
                              value={signUpForm.idType}
                              onChange={(e) => setSignUpForm({ ...signUpForm, idType: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#091d64] cursor-pointer"
                            >
                      <option value="Philippine Passport">Philippine Passport</option>
                      <option value="Driver's License">Driver's License</option>
                      <option value="PRC ID">PRC ID</option>
                      <option value="UMID">UMID</option>
                      <option value="PhilHealth ID">PhilHealth ID</option>
                      <option value="SSS ID">SSS ID</option>
                      <option value="Pag-IBIG ID">Pag-IBIG ID</option>
                      <option value="Voter's ID (COMELEC)">Voter's ID (COMELEC)</option>
                      <option value="Postal ID">Postal ID</option>
                      <option value="NBI Clearance">NBI Clearance</option>
                      <option value="Police Clearance">Police Clearance</option>
                      <option value="PhilSys National ID">PhilSys National ID</option>
                      <option value="Student ID">Student ID</option>
                      <option value="Barangay Certificate">Barangay Certificate</option>
                              <option value="Other">Other</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-700 mb-1">ID Number <span className="text-red-500">*</span></label>
                            <input
                              type="text"
                              value={signUpForm.idNumber} required
                              onChange={(e) => setSignUpForm({ ...signUpForm, idNumber: e.target.value })}
                              placeholder=""
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-1">Upload ID - Front Side <span className="text-rose-500">*</span> <span className="text-slate-400 font-normal">(JPG / PNG / WEBP, 5 MB max)</span></label>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => {
                              const f = e.target.files && e.target.files[0] ? e.target.files[0] : null;
                              if (f && f.size > 5 * 1024 * 1024) {
                                showPopup('File must be 5 MB or smaller.');
                                e.target.value = '';
                                return;
                              }
                              setSignUpForm({ ...signUpForm, idFrontFile: f });
                            }}
                            className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-[#091d64] file:text-white hover:file:bg-[#102a83] file:cursor-pointer"
                          />
                          {signUpForm.idFrontFile && (
                            <div className="mt-2 flex items-center gap-3">
                              <p className="text-[10px] text-slate-500">Front: <strong>{signUpForm.idFrontFile.name}</strong></p>
                              {idImagePreviewUrls.front && (
                                <button
                                  type="button"
                                  onClick={() => window.open(idImagePreviewUrls.front, '_blank', 'noopener,noreferrer')}
                                  aria-label="Open front side ID preview in a new tab"
                                  className="cursor-zoom-in"
                                >
                                  <img src={idImagePreviewUrls.front} alt="Uploaded front side ID preview" className="h-14 w-20 rounded border border-slate-200 object-cover" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-1">Upload ID - Back Side <span className="text-rose-500">*</span> <span className="text-slate-400 font-normal">(JPG / PNG / WEBP, 5 MB max)</span></label>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => {
                              const f = e.target.files && e.target.files[0] ? e.target.files[0] : null;
                              if (f && f.size > 5 * 1024 * 1024) {
                                showPopup('File must be 5 MB or smaller.');
                                e.target.value = '';
                                return;
                              }
                              setSignUpForm({ ...signUpForm, idBackFile: f });
                            }}
                            className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-[#091d64] file:text-white hover:file:bg-[#102a83] file:cursor-pointer"
                          />
                          {signUpForm.idBackFile && (
                            <div className="mt-2 flex items-center gap-3">
                              <p className="text-[10px] text-slate-500">Back: <strong>{signUpForm.idBackFile.name}</strong></p>
                              {idImagePreviewUrls.back && (
                                <button
                                  type="button"
                                  onClick={() => window.open(idImagePreviewUrls.back, '_blank', 'noopener,noreferrer')}
                                  aria-label="Open back side ID preview in a new tab"
                                  className="cursor-zoom-in"
                                >
                                  <img src={idImagePreviewUrls.back} alt="Uploaded back side ID preview" className="h-14 w-20 rounded border border-slate-200 object-cover" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>


                      <div className="flex items-start gap-2 text-left mt-2 bg-slate-50 p-2.5 rounded-lg border border-slate-100 text-[10px] text-slate-500 leading-snug font-sans">
                        <input 
                          type="checkbox" 
                          id="privacy-consent" 
                          checked={signUpForm.privacy_consent}
                          onChange={(e) => setSignUpForm({...signUpForm, privacy_consent: e.target.checked})}
                          className="mt-0.5 h-4 w-4 rounded border border-slate-300 bg-slate-200 accent-[#091d64] checked:bg-[#091d64] checked:border-[#091d64] focus:ring-0" 
                        />
                        <label htmlFor="privacy-consent" className="cursor-pointer select-none">
                          I voluntarily consent to the secure collection and processing of my profiling data per <a href="/privacy-consent.html" target="_blank" rel="noopener noreferrer" className="text-[#091d64] font-bold underline hover:text-blue-700">RA 10173 Privacy guidelines</a>.
                        </label>
                      </div>
                    </div>
                  )}

{signUpStep < 4 ? (
              <div className="flex gap-2">
                {signUpStep > 1 && (
                  <button type="button" onClick={() => setSignUpStep(signUpStep - 1)} className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors">Back</button>
                )}
                    <button
                      type="button"
                      onClick={() => {
                        if (signUpStep === 1) {
                          if (!signUpForm.registeredRole) { showPopup('Please select your Desired KABISIG Role.'); return; }
                          if (!signUpForm.firstName.trim() || !signUpForm.lastName.trim()) { showPopup('First Name and Last Name are required.'); return; }
                          const age = calculateAgeFromISODate(signUpForm.birthdate);
                          if (!signUpForm.birthdate || age < 15 || age > 30) {
                            showPopup('Birthdate must be valid and the registrant must be between 15 and 30 years old.');
                            return;
                          }
                          if (!signUpForm.sex) {
                            showPopup('Please select your gender.');
                            return;
                          }
                        }
                        if (signUpStep === 2) {
                          if (!signUpForm.mobile.trim()) { showPopup('Mobile phone number is required.'); return; }
                          if (/[a-zA-Z]/i.test(signUpForm.mobile)) { showPopup('Mobile phone number can only contain numbers and cannot accept alphabetic letters.'); return; }
      if (!/^09\d{9}$/.test(signUpForm.mobile.trim())) { showPopup('Mobile number must be exactly 11 digits starting with 09 (e.g., 09171234567).'); return; }
                          if (!signUpForm.address.trim()) { showPopup('Street address is required.'); return; }
                          if (!signUpForm.guardianName.trim()) { showPopup('Parent or guardian name is required.'); return; }
                          if (!signUpForm.guardianContact.trim()) { showPopup('Parent or guardian contact number is required.'); return; }
                        }
                        if (signUpStep === 3) {
                          if (!signUpForm.educational_status.trim() || !signUpForm.course.trim() || !signUpForm.school.trim() || !signUpForm.employment_status.trim() || !signUpForm.youthSector) { showPopup('Education, course/program, school, employment status, and youth sector are required.'); return; }
                        }
                        setSignUpStep(signUpStep + 1);
                      }}
                      disabled={
                        (signUpStep === 1 && (!signUpForm.birthdate || calculateAgeFromISODate(signUpForm.birthdate) < 15 || calculateAgeFromISODate(signUpForm.birthdate) > 30))
                        || (signUpStep === 3 && (!signUpForm.educational_status.trim() || !signUpForm.course.trim() || !signUpForm.school.trim() || !signUpForm.employment_status.trim() || !signUpForm.youthSector))
                      }
                      className="w-full mt-4 py-3 bg-[#091d64] hover:bg-[#061344] text-white font-bold rounded-lg shadow-sm transition-all active:scale-[0.99] text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Continue
                    </button>
                  </div>) : (
                    <button
                      type="button"
                      disabled={isSubmittingSignUp || !signUpForm.privacy_consent}
                      onClick={handleSignUpSubmit}
                      className={`w-full mt-4 py-3 font-bold rounded-lg shadow-sm transition-all active:scale-[0.99] text-xs uppercase tracking-wider flex items-center justify-center gap-2 ${
                        signUpForm.privacy_consent
                          ? 'bg-[#091d64] hover:bg-[#061344] text-white cursor-pointer'
                          : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isSubmittingSignUp ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Saving to Database...</span>
                        </>
                      ) : (
                        <span>Complete Registration</span>
                      )}
                    </button>
                  )}
                </div>

                <div className="relative flex py-4 items-center w-full">
                  <div className="flex-grow border-t border-slate-100"></div>
                  <span className="flex-shrink mx-4 text-xs text-slate-400 font-normal">or</span>
                  <div className="flex-grow border-t border-slate-100"></div>
                </div>

                <div className="text-center text-xs text-slate-700 font-sans">
                  Already have an account?{' '}
                  <button 
                    type="button"
                    onClick={() => { resetSignUpState(); setActiveTab('login'); }}
                    className="text-[#091d64] font-bold hover:underline transition-colors"
                  >
                    Log in
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>
          {customError && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl text-center">
            <div className="w-12 h-12 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="w-6 h-6 text-rose-600" />
            </div>
            <h3 className="text-lg font-black text-slate-900 mb-2">Registration Failed</h3>
            <p className="text-xs text-slate-500 mb-6 whitespace-pre-wrap leading-relaxed text-left">
              {customError.split('\n').map((line, i) => {
                if (line.startsWith('Reason:')) {
                  const parts = line.split('Reason:');
                  return <span key={i} className="block mt-2 text-sm font-bold text-slate-800"><span className="text-rose-600">Reason:</span> {parts[1]}</span>;
                }
                return <span key={i} className="block">{line}</span>;
              })}
            </p>
            <button 
              onClick={() => setCustomError(null)}
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs transition-colors"
            >
              Okay, I understand
            </button>
          </div>
        </div>
      )}
      <PopupDialog notice={popupMsg} onClose={() => setPopupMsg(null)} />
    </div>
  );
}
