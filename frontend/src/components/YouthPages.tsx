import { ShieldAlert } from 'lucide-react';
import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import { formatBirthdate, getPhilippineDateString } from '../lib/dateUtils';
import { getYouthSectorDisplay, YOUTH_SECTOR_OPTIONS } from '../lib/youthSectorOptions';
import { 
  User, 
  Users,
  Calendar, 
  Check, 
  X, 
  Search, 
  Filter, 
  HeartHandshake, 
  FileText, 
  Award, 
  TrendingUp, 
  MapPin, 
  Phone, 
  Mail, 
  BookOpen, 
  Download, 
  Printer, 
  Lock, 
  QrCode, 
  Star, 
  Vote, 
  Bell, 
  ChevronRight,
  ShieldCheck,
  Eye,
  Building,
  CheckCircle2,
  LogOut,
  Menu,
  ChevronDown,
  LayoutDashboard,
  ClipboardList,
  Coins,
  Folder,
  BarChart3,
  Megaphone,
  Settings as SettingsIcon,
  HelpCircle,
  MoreVertical,
  Clock,
  History,
  Loader2
, Upload, AlertCircle, ImageIcon
} from 'lucide-react';
import { composeFullName, splitFullName } from '../lib/name';
import { QRCodeSVG } from 'qrcode.react';
import { 
  Program, 
  YouthProfile, 
  Registration, 
  FeedbackRecord, 
  ResolutionRecord,
  BarangayTenant,
  AnnouncementRecord
} from '../types';
import { DEFAULT_BARANGAY_LOGOS } from '../data';
import { 
  classifyDemographics, 
  calculateEngagementScore, 
  recommendPrograms 
} from '../lib/intelligence';
import { KabisigLogo } from './PublicPages'
import NotificationMenu from './NotificationMenu';
import { UserMenu } from './UserMenu';
import ProfileAvatar from './ProfileAvatar';
import ImageCropModal from './ImageCropModal';
import kabisigApi, { getFirstValidationError } from '../lib/api';
import PopupDialog, { PopupMessage } from './PopupDialog';
interface YouthPagesProps {
  currentYouth: YouthProfile;
  programs: Program[];
  registrations: Registration[];
  feedback: FeedbackRecord[];
  resolutions: ResolutionRecord[];
    pollsError?: string | null;
  announcements: AnnouncementRecord[];
  currentTenant?: BarangayTenant | null;
  tenants?: BarangayTenant[];
  onRegisterProgram: (pId: string) => Promise<Registration>;
  onSubmitFeedback: (feed: FeedbackRecord) => void;
  onVoteResolution: (rId: string, voteType: string) => Promise<ResolutionRecord>;
  onUpdateYouthProfile?: (updated: YouthProfile) => void;
  onLogout: () => void;
  notifications?: any[];
}
const hasProgramEnded = (endDate?: string | Date | null): boolean => {
  if (!endDate) return false;
  const end = new Date(endDate);
  if (Number.isNaN(end.getTime())) return false;
  end.setHours(23, 59, 59, 999);
  return end < new Date();
};

function isOutsideYouthAgeRange(profile: YouthProfile): boolean {
  if (profile.is_age_out === true) return true;
  const birthdate = new Date(profile.birthdate || '');
  if (Number.isNaN(birthdate.getTime())) {
    const age = Number(profile.age);
    return Number.isFinite(age) && age > 0 && (age < 15 || age > 30);
  }
  const today = new Date();
  let age = today.getFullYear() - birthdate.getFullYear();
  if (today.getMonth() < birthdate.getMonth()
    || (today.getMonth() === birthdate.getMonth() && today.getDate() < birthdate.getDate())) age -= 1;
  return age < 15 || age > 30;
}

type YouthRosterEntry = {
  full_name: string;
  avatar_url: string | null;
  zone: string;
};

type ProgramParticipant = {
  full_name: string;
  avatar_url: string | null;
  zone: string;
};

export default function YouthPages({
  currentYouth,
  programs,
  registrations,
  feedback,
  resolutions,
    pollsError = null,
  announcements = [],
  currentTenant,
  tenants = [],
  onRegisterProgram,
  onSubmitFeedback,
  onVoteResolution,
  onUpdateYouthProfile,
  onLogout,
  notifications = [],
}: YouthPagesProps) {
  const [youthProfiles, setYouthProfiles] = useState<YouthRosterEntry[]>([]);
  const [isLoadingYouthRoster, setIsLoadingYouthRoster] = useState(false);
  const [youthRosterError, setYouthRosterError] = useState<string | null>(null);
  const [viewingParticipantsProgram, setViewingParticipantsProgram] = useState<Program | null>(null);
  const [programParticipants, setProgramParticipants] = useState<ProgramParticipant[]>([]);
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  const [participantsError, setParticipantsError] = useState<string | null>(null);
  const resolvedTenant = currentTenant?.id === currentYouth.barangayId
    ? currentTenant
    : tenants.find(tenant => tenant.id === currentYouth.barangayId) || currentTenant;
  const barangayLogo = resolvedTenant?.logo_url || resolvedTenant?.logo || DEFAULT_BARANGAY_LOGOS[resolvedTenant?.name || ''] || '/images/default-barangay.png';
  // Navigation inside Youth Portal corresponding exactly to Image 4 Sidebar:
  // 'dashboard' | 'profile' | 'programs' | 'registrations' | 'feedback' | 'resolutions' | 'announcements' | 'settings'
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [activeMenu, setActiveMenu] = useState<
    'dashboard' | 'programs' | 'registrations' | 'feedback' | 'profile' | 'resolutions' | 'announcements' | 'settings'
   | 'directory' | 'directory'>(
     String(currentYouth.status || '').toLowerCase() === 'pending'
       || String(currentYouth.verificationStatus || (currentYouth as any).verification_status || 'pending').toLowerCase() !== 'verified'
       ? 'profile'
       : 'dashboard'
   );
  const [myEngagementMetrics, setMyEngagementMetrics] = useState<{
    attendance_count: number;
    active_program_count: number;
  } | null>(null);
  const [myEngagementMetricsLoaded, setMyEngagementMetricsLoaded] = useState(false);
  useEffect(() => {
    let isMounted = true;
    const refreshEngagementMetrics = async () => {
      try {
        const metrics = await kabisigApi.getMyEngagementMetrics();
        if (isMounted) setMyEngagementMetrics(metrics);
      } catch (error) {
        console.error('Failed to fetch personal engagement metrics:', error);
        if (isMounted) setMyEngagementMetrics(null);
      } finally {
        if (isMounted) setMyEngagementMetricsLoaded(true);
      }
    };

    refreshEngagementMetrics();
    const intervalId = window.setInterval(refreshEngagementMetrics, 30000);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [currentYouth.id]);
  useEffect(() => {
    if (activeMenu !== 'directory') return;

    let isMounted = true;
    setIsLoadingYouthRoster(true);
    setYouthRosterError(null);
    kabisigApi.getYouthRoster()
      .then((response) => {
        if (!response.success) {
          throw new Error(response.message || 'Failed to load the youth roster.');
        }
        if (isMounted) setYouthProfiles(response.data || []);
      })
      .catch((error: unknown) => {
        console.error('Failed to load youth roster:', error);
        if (isMounted) {
          setYouthRosterError(error instanceof Error ? error.message : 'Failed to load the youth roster.');
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingYouthRoster(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeMenu, currentYouth.id]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [popupMsg, setPopupMsg] = useState<{ title: string; text: string; type: 'success' | 'error' } | null>(null);
  const hasReactivationNotice = String(currentYouth?.status || '').toLowerCase() === 'approved'
    && Boolean(currentYouth?.suspension_reason);
  const [showReactivatedModal, setShowReactivatedModal] = useState(hasReactivationNotice);
  useEffect(() => {
    setShowReactivatedModal(hasReactivationNotice);
  }, [hasReactivationNotice]);
  const [confirmMsg, setConfirmMsg] = useState<PopupMessage | null>(null);
  const [programTab, setProgramTab] = useState<'browse' | 'registrations'>('browse');
  const [feedbackTab, setFeedbackTab] = useState<'suggestions' | 'resolutions'>('suggestions');
  // Local copy of profile for real-time editing & persistence
  const [youth, setYouth] = useState<YouthProfile>(currentYouth);
  const profileFullName = String(youth.full_name ?? youth.name ?? '').trim();
  const fallbackNameParts = splitFullName(profileFullName);
  const profileFirstName = String(youth.first_name ?? fallbackNameParts.first_name).trim() || '\u2014';
  const profileMiddleName = String(youth.middle_name ?? fallbackNameParts.middle_name).trim() || '\u2014';
  const profileLastName = String(youth.last_name ?? fallbackNameParts.last_name).trim() || '\u2014';
  const [isUploadingProfilePicture, setIsUploadingProfilePicture] = useState(false);
  const [profilePictureNotice, setProfilePictureNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState<YouthProfile>(currentYouth);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [showEditWarning, setShowEditWarning] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [contactFieldsTouched, setContactFieldsTouched] = useState({ mobile: false, guardianContact: false });
  const skipYouthPropSyncRef = useRef(false);
  const [showSuccessBanner, setShowSuccessBanner] = useState(false);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  // Panel rec #12: Identity verification state
  const [verificationStatus, setVerificationStatus] = useState<any>(
  currentYouth.verificationStatus ? { verification_status: currentYouth.verificationStatus } : null
);
  // Poll verification status every 15 seconds for instant updates
  useEffect(() => {
    const fetchVerificationStatus = async () => {
      try {
        const res = await kabisigApi.getVerificationStatus();
        if (res.success && res.data) {
          setVerificationStatus(res.data);
          setIsLoadingStatus(false);
          // One-time success banner for demoted chairs
          if (res.data.is_demoted_chair && res.data.verification_status === 'verified') {
            const seenKey = `seen_verify_success_${currentYouth.id}`;
            if (localStorage.getItem(seenKey) !== 'true') {
              setShowSuccessBanner(true);
              localStorage.setItem(seenKey, 'true');
            }
          }
        }
      } catch (e) {
        setIsLoadingStatus(false);
        // Silently fail
      }
    };

    fetchVerificationStatus(); // Initial fetch
    const interval = setInterval(fetchVerificationStatus, 15000);
    return () => clearInterval(interval);
  }, []);
      const currentVerifStatus = (verificationStatus?.verification_status || currentYouth.verificationStatus || (currentYouth as any).verification_status || 'pending').toLowerCase();
  const isAccountPending = String(currentYouth.status || '').toLowerCase() === 'pending';
  const isVerificationPending = currentVerifStatus !== 'verified';
  const isPendingProfileOnly = isAccountPending || isVerificationPending;
  const isVerified = String(currentYouth.status || '').toLowerCase() === 'approved'
    || currentVerifStatus === 'verified';
  const isInDemotionCompletion = (currentYouth as any).is_demoted === true && (currentYouth as any).has_edited_profile !== true;
  const isProfileLocked = isVerified && !isPendingProfileOnly && !isInDemotionCompletion;
  const isDemotedChair = verificationStatus?.is_demoted_chair === true;
    const isUnderReview = currentVerifStatus === 'submitted' || currentVerifStatus === 'pending_approval';
  const isRejected = currentVerifStatus === 'rejected';
  useEffect(() => {
    if (isPendingProfileOnly) {
      setActiveMenu('profile');
      setIsMobileMenuOpen(false);
    }
  }, [currentYouth.id, isPendingProfileOnly]);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [idType, setIdType] = useState('PhilSys National ID');
  const [idNumber, setIdNumber] = useState('');
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [uploadingId, setUploadingId] = useState(false);

  const handleIdUpload = async () => {
    if (!idType || !idNumber.trim() || !frontFile) {
      setPopupMsg({ title: 'Verification Details Required', text: 'Please fill in ID Type, ID Number, and upload the Front Image.', type: 'error' });
      return;
    }
    setUploadingId(true);
    try {
      const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = error => reject(error);
      });

      const frontB64 = await toBase64(frontFile);
      const backB64 = backFile ? await toBase64(backFile) : undefined;

      const parseBase64 = (dataUrl: string) => {
        const parts = dataUrl.split(',');
        const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
        return { base64: parts[1], mime };
      };

      const frontData = parseBase64(frontB64);
      const backData = backB64 ? parseBase64(backB64) : null;

      const res = await kabisigApi.uploadVerification({ 
        id_type: idType, 
        id_number: idNumber, 
        file_base64: frontData.base64,
        file_name: frontFile.name,
        mime_type: frontData.mime,
        ...(backData && backFile ? {
          id_back_document_base64: backData.base64,
          id_back_document_name: backFile.name,
          id_back_document_mime: backData.mime
        } : {})
      });
      
      if (res.success) {
        setPopupMsg({ title: 'ID Uploaded', text: 'ID uploaded successfully! Your Chairperson will review it shortly.', type: 'success' });
        setShowVerifyModal(false);
        setVerificationStatus({ verification_status: 'submitted' });
        // Delay reload to allow React state to visually update the banner
        
      } else {
        setPopupMsg({ title: 'Upload Failed', text: "Upload failed: " + (res.message || "Unknown error"), type: 'error' });
      }
    } catch (err: any) {
      setPopupMsg({ title: 'Upload Failed', text: "Error: " + err.message, type: 'error' });
    } finally {
      setUploadingId(false);
    }
  };
  const [verificationLoading, setVerificationLoading] = useState(false);
  const [verificationForm, setVerificationForm] = useState({
    id_type: 'Student ID',
    id_number: '',
    file: null as File | null,
    backFile: null as File | null,
  });
  const [isSubmittingVerification, setIsSubmittingVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [localRegs, setLocalRegs] = useState<Registration[]>(registrations);
  const [registeringProgramId, setRegisteringProgramId] = useState<string | null>(null);
  const [registrationNotice, setRegistrationNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const isAgeOut = isOutsideYouthAgeRange(currentYouth);
  // P13: Program budget transparency state
  const [expandedBudget, setExpandedBudget] = useState<string | null>(null);
  const [budgetCache, setBudgetCache] = useState<Record<string, any>>({});
  const [votingResolutionId, setVotingResolutionId] = useState<string | null>(null);
  const [resolutionVoteNotice, setResolutionVoteNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const youthQrPayload = (profile: YouthProfile): string => profile.userId
    ? JSON.stringify({ user_id: profile.userId })
    : /^(?:KAB-NAGA-|(?:KK|SK)-\d{4}-)/i.test(profile.qrCode || '')
      ? profile.qrCode || profile.id
      : profile.id;
  useEffect(() => {
    if (!currentYouth) return;
    if (skipYouthPropSyncRef.current) {
      skipYouthPropSyncRef.current = false;
      return;
    }
    if (isEditModalOpen || isEditingProfile) return;
    setYouth(currentYouth);
    setEditForm(ensureSplitName(currentYouth));
  }, [currentYouth, isEditModalOpen, isEditingProfile]);
  useEffect(() => {
    let isMounted = true;
    kabisigApi.getMyProgramRegistrations().then((rows) => {
      if (!isMounted || !rows) return;
      setLocalRegs(rows.map((row: any) => {
        const program = Array.isArray(row.program) ? row.program[0] : row.program;
        return {
          id: row.id,
          programId: row.program_id,
          programTitle: program?.title || 'Program',
          participantId: currentYouth.userId || currentYouth.id,
          participantName: currentYouth.name,
          dateRegistered: row.registered_at ? getPhilippineDateString(row.registered_at) : '',
          status: row.status === 'attended' ? 'Completed' : row.status === 'registered' ? 'Approved' : 'Pending',
          qrCode: currentYouth.qrCode || `QR-KK-${currentYouth.id}`,
        };
      }));
    }).catch((error: any) => console.warn('Could not restore program registrations:', error));
      const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      const res = await kabisigApi.uploadAvatar(base64, file.type);
      if (res.success && res.data?.avatar_url) {
        setYouth(prev => ({ ...prev, profilePic: res.data.avatar_url }));
      }
    };
    reader.readAsDataURL(file);
  };
  return () => { isMounted = false; };
  }, [currentYouth.id, currentYouth.name, currentYouth.qrCode]);
  const [cropImage, setCropImage] = useState<string | null>(null);

  const handleProfilePictureChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setProfilePictureNotice({ type: 'error', text: 'Choose a JPEG, PNG, or WebP image.' });
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setProfilePictureNotice({ type: 'error', text: 'Maximum file size is 3MB. Please compress your file.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setCropImage(reader.result as string);
    reader.onerror = () => setProfilePictureNotice({ type: 'error', text: 'Failed to read image.' });
    reader.readAsDataURL(file);
  };

  const handleCropConfirm = async (croppedBase64: string, mime: string) => {
    setCropImage(null);
    setIsUploadingProfilePicture(true);
    setProfilePictureNotice(null);
    try {
      const result = await kabisigApi.uploadAvatar(croppedBase64, mime);
      if (!result.success || !result.data?.avatar_url) {
        throw new Error(result.message || 'Profile photo upload failed.');
      }
      const updatedYouth = { ...youth, profilePic: result.data.avatar_url };
      setYouth(updatedYouth);
      setEditForm((previous) => ({ ...previous, profilePic: result.data.avatar_url }));
      onUpdateYouthProfile?.(updatedYouth);
      window.dispatchEvent(new CustomEvent('kabisig:avatar-updated', { detail: { avatar_url: result.data.avatar_url } }));
      setProfilePictureNotice({ type: 'success', text: 'Profile photo uploaded and saved.' });
    } catch (error: unknown) {
      setProfilePictureNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Upload failed.',
      });
    } finally {
      setIsUploadingProfilePicture(false);
    }
  };
  // --- RULE-BASED INTELLIGENCE ENGINE COMPUTATIONS ---
  const myDemographics = classifyDemographics(youth);
  const myEngagement = myEngagementMetrics
    ? calculateEngagementScore(myEngagementMetrics.attendance_count, myEngagementMetrics.active_program_count)
    : null;
  const myRecommendations = recommendPrograms(youth, programs, localRegs, myEngagement?.score);
  // Search & Filters
  const [programSearch, setProgramSearch] = useState('');
  const [programCategory, setFilterCategory] = useState('All');
  // Interactive Program detail modal
  const [selectedProg, setSelectedProg] = useState<Program | null>(null);
  // Civic Forum / Feedback state
  const [feedbackForm, setFeedbackForm] = useState({
    type: 'Suggestion' as 'Suggestion' | 'Complaint' | 'Evaluation' | 'Inquiry',
    title: '',
    content: '',
    anonymous: false
  });
  const [localFeedback, setLocalFeedback] = useState<FeedbackRecord[]>(feedback);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const feedbackSubmitInFlightRef = useRef(false);
  const [feedbackNotice, setFeedbackNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showSpamSuspensionModal, setShowSpamSuspensionModal] = useState(false);
  useEffect(() => {
    setLocalFeedback(feedback);
  }, [feedback]);
  useEffect(() => {
    let isMounted = true;
    const refreshMyFeedback = () => {
      kabisigApi.getFeedback().then((feeds) => {
        if (!isMounted) return;
        setLocalFeedback(feeds.map((feed: any): FeedbackRecord => ({
          id: feed.id,
          userId: feed.user_id || undefined,
          type: feed.category || 'General',
          title: feed.subject,
          content: feed.message,
          rating: feed.sentiment === 'positive' ? 5 : feed.sentiment === 'negative' ? 1 : 3,
          sentiment: feed.sentiment,
          anonymous: feed.is_anonymous || false,
          status: feed.status === 'resolved' ? 'Resolved'
            : feed.status === 'under_review' ? 'Reviewed'
              : feed.status === 'dismissed' ? 'Dismissed'
                : feed.status === 'spam' || feed.status === 'pending_review' || feed.status === 'flagged' ? feed.status
                  : 'Pending',
          dateSubmitted: feed.created_at ? getPhilippineDateString(feed.created_at) : '',
          submittedBy: feed.is_anonymous ? 'Anonymous' : feed.users?.full_name || youth.name,
          response: feed.response || '',
        })));
      }).catch((error: any) => console.warn('Could not refresh youth feedback history:', error));
    };
    const handleVisible = () => {
      if (document.visibilityState === 'visible') refreshMyFeedback();
    };
    refreshMyFeedback();
    window.addEventListener('focus', refreshMyFeedback);
    document.addEventListener('visibilitychange', handleVisible);
      const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      const res = await kabisigApi.uploadAvatar(base64, file.type);
      if (res.success && res.data?.avatar_url) {
        setYouth(prev => ({ ...prev, profilePic: res.data.avatar_url }));
      }
    };
    reader.readAsDataURL(file);
  };
  return () => {
      isMounted = false;
      window.removeEventListener('focus', refreshMyFeedback);
      document.removeEventListener('visibilitychange', handleVisible);
    };
  }, [youth.id, youth.name]);
  // Derived arrays
  const myRegistrations = localRegs.filter(r => r.participantId === youth.userId || r.participantId === youth.id);
  const myFeedback = localFeedback.filter(f => {
    // Always include the youth's own submissions, including anonymous ones.
    // Match by userId first (authoritative), fall back to submittedBy name.
    if (youth.userId && f.userId) return f.userId === youth.userId;
    return f.submittedBy === youth.name;
  });
  // Rule #1: ensure editForm has split fields populated for editing
  const ensureSplitName = (profile: YouthProfile): YouthProfile => {
    const scholarshipSource = profile.scholarshipSource || (profile as YouthProfile & { scholarship_source?: string }).scholarship_source || '';
    const scholarshipSourceDetail = profile.scholarshipSourceDetail || (profile as YouthProfile & { scholarship_source_detail?: string }).scholarship_source_detail || '';
    const parts = splitFullName(String(profile.full_name ?? profile.name ?? ''));
    return {
      ...profile,
      first_name: profile.first_name ?? parts.first_name,
      middle_name: profile.middle_name ?? parts.middle_name,
      last_name: profile.last_name ?? parts.last_name,
      suffix: profile.suffix ?? parts.suffix,
      scholarshipSource,
      scholarshipSourceDetail,
      youthSector: (
        profile.youthSector
          ?? (profile as YouthProfile & { youth_sector?: string }).youth_sector
          ?? ''
      ) as YouthProfile['youthSector'],
    };
  };
  const loadVerification = async () => {
    setVerificationLoading(true);
    try {
      const res = await kabisigApi.getVerificationStatus();
      if (res.success) setVerificationStatus(res.data);
          setIsLoadingStatus(false);
    } catch { /* no-op */ }
    finally { setVerificationLoading(false); }
  };
  const handleVerificationFile = (file: File | null, side: 'front' | 'back' = 'front') => {
    if (isProfileLocked) return;
    if (!file) {
      setVerificationForm((p) => side === 'back' ? { ...p, backFile: null } : { ...p, file: null });
      return;
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setVerificationNotice({ type: 'error', text: 'Only JPEG, PNG, or WEBP images are allowed.' });
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setVerificationNotice({ type: 'error', text: 'Maximum file size is 3MB. Please compress your file.' });
      return;
    }
    setVerificationNotice(null);
    if (side === 'back') {
      setVerificationForm((p) => ({ ...p, backFile: file }));
    } else {
      setVerificationForm((p) => ({ ...p, file }));
    }
  };
  const handleVerificationSubmit = async () => {
    if (isProfileLocked) return;
    const { id_type, id_number, file, backFile } = verificationForm;
    if (!id_number.trim()) {
      setVerificationNotice({ type: 'error', text: 'Please enter your ID number.' });
      return;
    }
    if (!file) {
      setVerificationNotice({ type: 'error', text: 'Please select an ID image to upload.' });
      return;
    }
    setIsSubmittingVerification(true);
    if (!backFile) {
      setVerificationNotice({ type: 'error', text: 'Please select the back side of your ID image.' });
      setIsSubmittingVerification(false);
      return;
    }
    setVerificationNotice(null);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.substring(commaIdx + 1) : result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const backB64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.substring(commaIdx + 1) : result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(backFile);
      });
      const res = await kabisigApi.uploadVerification({
        id_type,
        id_number: id_number.trim(),
        file_base64: b64,
        file_name: file.name,
        mime_type: file.type,
        back_file_base64: backB64,
        back_file_name: backFile.name,
        back_mime_type: backFile.type,
      });
      if (!res.success) {
        setVerificationNotice({ type: 'error', text: res.message || 'Upload failed.' });
        return;
      }
      setVerificationNotice({ type: 'success', text: res.message || 'ID uploaded. Awaiting review.' });
      setVerificationForm({ id_type, id_number: '', file: null, backFile: null });
      await loadVerification();
    } catch (err: any) {
      setVerificationNotice({ type: 'error', text: err.message || 'Upload failed.' });
    } finally {
      setIsSubmittingVerification(false);
    }
  };
  useEffect(() => {
    if (!isEditModalOpen) return;
    loadVerification();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditModalOpen]);
  const calculateAge = (birthdate: string) => {
    if (!birthdate) return 0;
    const today = new Date();
    const birthDate = new Date(birthdate);
    if (Number.isNaN(birthDate.getTime())) return 0;
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProfileLocked) return;
    setContactFieldsTouched({ mobile: true, guardianContact: true });
    const mobileIsValid = /^09\d{9}$/.test(editForm.mobile.trim());
    const guardianContactIsValid = /^09\d{9}$/.test(editForm.guardianContact.trim());
    if (!mobileIsValid || !guardianContactIsValid) {
      setPopupMsg({
        title: 'Invalid Contact Number',
        text: 'Mobile / Phone Number and Parent / Guardian Contact No. must each contain 11 digits and start with 09.',
        type: 'error',
      });
      return;
    }

    // Validation: demoted users get only ONE edit - force completeness
    if (currentYouth?.is_demoted === true) {
      const _missing: string[] = [];
      const _checkField = (label: string, val: any, placeholders: string[] = ['Not specified', 'Not provided', 'N/A', '']) => {
        const _str = String(val ?? '').trim();
        if (_str === '' || placeholders.includes(_str)) _missing.push(label);
      };
      const selectedYouthSector = String(
        editForm.youthSector
          ?? (editForm as YouthProfile & { youth_sector?: string }).youth_sector
          ?? ''
      ).trim();
      _checkField('Zone / Purok', editForm.zone);
      _checkField('Youth Sector', selectedYouthSector);
      _checkField('Employment Status', editForm.employmentStatus);
      _checkField('Guardian Name', editForm.guardianName);
      _checkField('Guardian Contact', editForm.guardianContact);
      if (_missing.length > 0) {
        setIsSavingProfile(false);
        setPopupMsg({ title: 'Required Fields Missing', text: 'Please fill in all required fields before saving.\n\nMissing: ' + _missing.join(', '), type: 'error' });
        return;
      }
    }
    setIsSavingProfile(true);
    
    // Calculate age from birthdate if provided
    let calculatedAge = editForm.age;
    if (editForm.birthdate) {
      const birthDate = new Date(editForm.birthdate);
      const birthYear = birthDate.getFullYear();
      const currentYear = new Date().getFullYear();
      if (!Number.isNaN(birthDate.getTime()) && birthYear > 1900 && birthYear <= currentYear) {
        calculatedAge = calculateAge(editForm.birthdate);
      }
    }
    const composedName = composeFullName({
      first_name: editForm.first_name,
      middle_name: editForm.middle_name,
      last_name: editForm.last_name,
      suffix: editForm.suffix,
    }) || editForm.name;
    const updatedProfile: YouthProfile = {
      ...editForm,
      scholarshipSource: editForm.scholarshipSource || '',
      scholarshipSourceDetail: editForm.scholarshipSourceDetail || '',
      youthSector: String(
        editForm.youthSector
          ?? (editForm as YouthProfile & { youth_sector?: string }).youth_sector
          ?? ''
      ).trim() as YouthProfile['youthSector'],
      name: composedName,
      age: calculatedAge
    };
    try {
      // Persist profile to Supabase PostgreSQL database via backend API
      const res = await kabisigApi.updateProfile({
        ...updatedProfile,
        scholarship_source: updatedProfile.scholarshipSource || null,
        scholarship_source_detail: updatedProfile.scholarshipSourceDetail || null,
        youth_sector: updatedProfile.youthSector || null,
        ...(isInDemotionCompletion ? { has_edited_profile: true } : {}),
      });
      if (!res.success) {
        throw new Error(getFirstValidationError(res) || res.message || 'The profile could not be saved.');
      }
      const savedFields = res.data || {};
      const savedProfile: YouthProfile = {
        ...updatedProfile,
        ...savedFields,
        name: savedFields.full_name ?? savedFields.name ?? updatedProfile.name,
        first_name: Object.prototype.hasOwnProperty.call(savedFields, 'first_name') ? savedFields.first_name : updatedProfile.first_name,
        middle_name: Object.prototype.hasOwnProperty.call(savedFields, 'middle_name') ? savedFields.middle_name : updatedProfile.middle_name,
        last_name: Object.prototype.hasOwnProperty.call(savedFields, 'last_name') ? savedFields.last_name : updatedProfile.last_name,
        suffix: Object.prototype.hasOwnProperty.call(savedFields, 'suffix') ? savedFields.suffix : updatedProfile.suffix,
        youthSector: savedFields.youth_sector ?? savedFields.youthSector ?? updatedProfile.youthSector,
        ...(isInDemotionCompletion ? { has_edited_profile: true } : {}),
      };
      setYouth(savedProfile);
      skipYouthPropSyncRef.current = true;
      if (onUpdateYouthProfile) {
        onUpdateYouthProfile(savedProfile);
      }
      setIsEditModalOpen(false);
      setIsEditingProfile(false);
      setPopupMsg({ title: 'Profile Saved', text: 'Your Katipunan ng Kabataan Profile (DILG Annex 4) has been updated and saved to the database successfully!', type: 'success' });
    } catch (err: any) {
      console.error('Error saving profile changes:', err);
      setPopupMsg({ title: 'Profile Save Failed', text: `Your profile was not saved: ${err.message || 'Backend database sync failed.'}`, type: 'error' });
    } finally {
      setIsSavingProfile(false);
    }
  };
  const handleRegisterProgramClick = async (progId: string) => {
    if (isAgeOut) {
      setRegistrationNotice({ type: 'error', text: 'Youth Constituents must be 15 to 30 years old to register for new programs.' });
      return;
    }
    const _prog = programs.find(p => p.id === progId);
    const programStatus = String(_prog?.status || '').toLowerCase();
    const programEndDate = (_prog as any)?.endDate || (_prog as any)?.end_date || (_prog as any)?.date || (_prog as any)?.startDate;
    if (_prog && (programStatus === 'completed' || programStatus === 'cancelled' || hasProgramEnded(programEndDate))) {
      setPopupMsg({ title: 'Registration Closed', text: 'This program has already ended. Registration is closed.', type: 'error' });
      return;
    }
    // Check if already registered
    const alreadyReg = localRegs.some(r => r.programId === progId && r.participantId === currentYouth.id);
    if (alreadyReg) {
      setPopupMsg({ title: 'Already Registered', text: 'You are already registered for this program.', type: 'error' });
      return;
    }
    const prog = programs.find(p => p.id === progId);
    if (!prog) return;
    setRegisteringProgramId(progId);
    setRegistrationNotice(null);
    try {
      const savedRegistration = await onRegisterProgram(progId);
      setLocalRegs(previous => [savedRegistration, ...previous.filter(registration => registration.id !== savedRegistration.id)]);
      setRegistrationNotice({ type: 'success', text: `Successfully registered for "${prog.title}".` });
      window.setTimeout(() => setRegistrationNotice(null), 4000);
    } catch (error: any) {
      setRegistrationNotice({ type: 'error', text: error.message || 'Program registration failed.' });
    } finally {
      setRegisteringProgramId(null);
    }
  };
  const handleViewParticipants = async (program: Program) => {
    setViewingParticipantsProgram(program);
    setProgramParticipants([]);
    setParticipantsError(null);
    setLoadingParticipants(true);
    try {
      const rows = await kabisigApi.getProgramRegistrations(program.id);
      setProgramParticipants(rows || []);
    } catch (error) {
      console.error('Failed to load program participants:', error);
      setParticipantsError(error instanceof Error ? error.message : 'Failed to load program participants.');
    } finally {
      setLoadingParticipants(false);
    }
  };
  const toggleBudget = async (program: Program) => {
    const programKey = program.id;
    if (expandedBudget === programKey) { setExpandedBudget(null); return; }
    setExpandedBudget(programKey);
    if (budgetCache[programKey]) return;
    const barangayName = tenants?.find(tenant => tenant.id === program.barangayId)?.name
      || (currentTenant && currentTenant.id === program.barangayId ? currentTenant.name : '');
    if (!program.publicStartDate || !program.publicEndDate || !barangayName) {
      setPopupMsg({
        title: 'Budget Details Unavailable',
        text: 'The public reference details for this program are incomplete.',
        type: 'error',
      });
      return;
    }
    try {
      const data = await kabisigApi.getPublicProgramBudget({
        title: program.title,
        start_date: program.publicStartDate,
        end_date: program.publicEndDate,
        barangay_name: barangayName,
      });
      if (data) setBudgetCache(prev => ({ ...prev, [programKey]: data }));
    } catch (error) {
      setPopupMsg({
        title: 'Budget Details Unavailable',
        text: error instanceof Error ? error.message : 'Public budget details could not be loaded.',
        type: 'error',
      });
    }
  };
  const handleFeedbackFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (feedbackSubmitInFlightRef.current) return;
    if (!feedbackForm.title.trim() || !feedbackForm.content.trim()) {
      setFeedbackNotice({ type: 'error', text: 'Please fill out all feedback fields.' });
      return;
    }
    feedbackSubmitInFlightRef.current = true;
    setIsSubmittingFeedback(true);
    setFeedbackNotice(null);
    try {
      const result = await kabisigApi.submitFeedback({
        subject: feedbackForm.title.trim(),
        message: feedbackForm.content.trim(),
        category: feedbackForm.type,
        is_anonymous: feedbackForm.anonymous,
      });
      if (!result.success && result.status === 403 && result.message === 'Account suspended due to repeated spam.') {
        setShowSpamSuspensionModal(true);
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!supabaseUrl || !supabaseAnonKey) {
          console.error('Cannot sign out of Supabase: public URL or anon key is not configured.');
        } else {
          try {
            const supabase = createClient(supabaseUrl, supabaseAnonKey, {
              auth: { persistSession: true, autoRefreshToken: true },
            });
            const { error: signOutError } = await supabase.auth.signOut();
            if (signOutError) console.error('Supabase sign-out failed after spam suspension:', signOutError);
          } catch (signOutError) {
            console.error('Supabase sign-out failed after spam suspension:', signOutError);
          }
        }
        kabisigApi.logout();
        return;
      }
      const saved = result.data?.feedback;
      if (!result.success || !saved) throw new Error(result.message || 'Feedback could not be saved.');
      const sentiment = result.data?.sentiment_analysis?.sentiment;
      const newFeed: FeedbackRecord = {
        id: saved.id,
        userId: saved.user_id || currentYouth.userId,
        type: saved.category,
        title: saved.subject,
        content: saved.message,
        rating: sentiment === 'positive' ? 5 : sentiment === 'negative' ? 1 : 3,
        sentiment,
        anonymous: (saved as any).is_anonymous ?? (saved as any).feedback?.is_anonymous ?? false,
        status: saved.status === 'spam' || saved.status === 'pending_review' || saved.status === 'flagged'
          ? saved.status
          : 'Pending',
        dateSubmitted: saved.created_at ? getPhilippineDateString(saved.created_at) : getPhilippineDateString(),
        createdAt: saved.created_at || new Date().toISOString(),
        submittedBy: ((saved as any).is_anonymous ?? (saved as any).feedback?.is_anonymous) ? 'Anonymous' : currentYouth.name,
      };
      onSubmitFeedback(newFeed);
      setLocalFeedback(previous => [newFeed, ...previous.filter(item => item.id !== newFeed.id)]);
      setFeedbackForm({ type: 'Suggestion', title: '', content: '', anonymous: false });
      const savedStatus = (saved as any).status;
      const wasFlagged = savedStatus === 'flagged';
      const needsReview = wasFlagged || savedStatus === 'pending_review' || savedStatus === 'spam';
      setFeedbackNotice({
        type: needsReview ? 'error' : 'success',
        text: needsReview
          ? savedStatus === 'spam'
            ? 'Feedback was recorded as spam and flagged for review by the SK Kagawad.'
            : 'Feedback received and flagged for manual review by the SK Kagawad.'
          : 'Feedback saved. Sentiment analysis: ' + (sentiment || 'neutral') + '.',
      });
    } catch (error: any) {
      const _msg = error.message || 'Feedback could not be saved.';
      setFeedbackNotice({ type: 'error', text: _msg });
    } finally {
      feedbackSubmitInFlightRef.current = false;
      setIsSubmittingFeedback(false);
    }
  };
  const handleResolutionVote = async (resId: string, voteType: string) => {
    if (!currentYouth.userId) {
      setResolutionVoteNotice({ type: 'error', text: 'Your authenticated youth account could not be verified.' });
      return;
    }
    const resolution = resolutions.find(item => item.id === resId);
    if (resolution?.votedUsers.includes(currentYouth.userId)) {
      setResolutionVoteNotice({ type: 'error', text: 'You have already voted in this poll.' });
      return;
    }
    setVotingResolutionId(resId);
    setResolutionVoteNotice(null);
    try {
      await onVoteResolution(resId, voteType);
      setResolutionVoteNotice({ type: 'success', text: 'Your vote was recorded.' });
      window.setTimeout(() => setResolutionVoteNotice(null), 4000);
    } catch (error: any) {
      setResolutionVoteNotice({ type: 'error', text: error.message || 'Your vote could not be recorded.' });
    } finally {
      setVotingResolutionId(null);
    }
  };
    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      const res = await kabisigApi.uploadAvatar(base64, file.type);
      if (res.success && res.data?.avatar_url) {
        setYouth(prev => ({ ...prev, profilePic: res.data.avatar_url }));
      }
    };
    reader.readAsDataURL(file);
  };
  useEffect(() => {
    if (currentYouth?.status === 'suspended') {
      const timer = setTimeout(() => {
        try { kabisigApi.logout(); } catch (e) {
        setIsLoadingStatus(false);}
        try { localStorage.clear(); sessionStorage.clear(); } catch (e) {
        setIsLoadingStatus(false);}
        window.location.href = '/';
      }, 5000); // Auto-logout after 5 seconds of seeing the message
      return () => clearTimeout(timer);
    }
  }, [currentYouth?.status]);

  // Dynamically count filled fields for the Youth Profile
  const countCompletedFields = (() => {
    const y = youth as any;
    const resident = y.resident_profile ?? y.resident ?? {};
    const age = calculateAge(y.birthdate) || y.age;
    const civilStatus = y.civilStatus || y.civil_status || resident.civil_status || resident.marital_status;
    const zone = y.zone || y.zone_name || resident.zone;
    const employmentStatus = y.employmentStatus || y.employment_status || resident.employment_status;
    const guardianName = y.guardianName || y.guardian_name || resident.guardian_name;
    const guardianContact = y.guardianContact || y.guardian_contact || resident.guardian_contact;
    const phone = y.phone || y.mobile || resident.phone || resident.mobile;
    const email = y.email || y.contact || resident.email;
    const digitalYouthId = y.digital_youth_id ?? y.id;
    const fields = [
      y.name || y.fullName, y.sex, y.birthdate, age, civilStatus,
      y.address, zone, phone, email, y.education || y.educationalLevel || resident.educational_status,
      y.school, y.course, y.yearLevel || y.year, employmentStatus,
      y.scholarStatus, y.youthSector,
      guardianName && guardianContact ? `${guardianName} ${guardianContact}` : null,
      digitalYouthId
    ];
    return fields.filter(f => f && String(f).trim() !== "" && f !== "Not specified" && f !== "N/A").length;
  })();

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-[#f8fafc] overflow-hidden font-sans text-slate-800">
      {/* @ts-ignore */}
      {currentYouth?.status === 'suspended' && (
        <div className='fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4'>
          <div className='bg-white rounded-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto p-6 text-center shadow-2xl'>
            <div className='w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4'>
              <ShieldAlert className='w-8 h-8' />
            </div>
            <h2 className='text-xl font-extrabold text-slate-900 mb-2'>Account Suspended</h2>
            {/* @ts-ignore */}
            <p className='text-sm text-slate-600 mb-6'>{currentYouth?.suspension_reason || 'Violation of community guidelines.'}</p>
            <button type="button" onClick={() => setConfirmMsg({
              title: 'Submit Appeal?',
              message: 'Submit appeal to the SK Chairperson? You will be signed out after.',
              type: 'info',
              confirmLabel: 'Submit Appeal',
              onConfirm: () => {
                try { kabisigApi.logout(); } catch (e) {
                  setIsLoadingStatus(false); console.error(e);
                }
                try { localStorage.clear(); sessionStorage.clear(); } catch (e) {
                  setIsLoadingStatus(false); console.error(e);
                }
                setTimeout(() => window.location.href = '/', 300);
              }
            })} className="w-full py-2.5 bg-[#091d64] hover:bg-[#0a2578] text-white font-bold rounded-xl text-sm transition-colors">
              Appeal to SK Chairperson
            </button>
          </div>
        </div>
      )}

      {/* @ts-ignore */}
      {showReactivatedModal && hasReactivationNotice && (
        <div className='fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4'>
          <div className='relative z-[101] bg-white rounded-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto p-6 text-center shadow-2xl'>
            <div className='w-16 h-16 bg-amber-100 text-slate-900 rounded-full flex items-center justify-center mx-auto mb-4'>
              <ShieldAlert className='w-8 h-8' />
            </div>
            <h2 className='text-xl font-extrabold text-slate-900 mb-2'>Account Reactivated</h2>
            {/* @ts-ignore */}
            <p className='text-sm text-slate-600 mb-6'>{currentYouth?.suspension_reason}</p>
            <button type="button" onClick={async () => {
              try {
                const result = await kabisigApi.acknowledgeWarning();
                if (!result.success) {
                  throw new Error(result.message || 'The reactivation notice could not be acknowledged.');
                }
                setShowReactivatedModal(false);
              } catch (error) {
                setPopupMsg({
                  title: 'Unable to Acknowledge Notice',
                  text: error instanceof Error ? error.message : 'The reactivation notice could not be acknowledged.',
                  type: 'error',
                });
              } finally {
                setIsLoadingStatus(false);
              }
            }} className='w-full py-2.5 bg-[#091d64] hover:bg-[#0a2578] text-white font-bold rounded-xl text-sm transition-colors'>
              I Understand
            </button>
          </div>
        </div>
      )}
      {registrationNotice && (
        <div
          role={registrationNotice.type === 'error' ? 'alert' : 'status'}
          className={`fixed top-4 right-4 z-[70] max-w-sm rounded-lg px-4 py-3 text-xs font-bold shadow-lg ${registrationNotice.type === 'success' ? 'bg-emerald-700 text-white' : 'bg-rose-700 text-white'}`}
        >
          {registrationNotice.text}
        </div>
      )}
      
      {/* MOBILE TOP HEADER BAR */}
      <div className="lg:hidden bg-[#091d64]/95 backdrop-blur-md text-white px-3 py-2 flex flex-wrap justify-between items-center gap-2 sticky top-0 z-50 shadow-sm border-b border-white/10 min-h-14">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div className="h-10 px-1.5 rounded-lg bg-white shadow-md ring-1 ring-white/30 flex items-center justify-center overflow-hidden flex-shrink-0">
            <img
              src="/images/Kabisig_logo.png"
              alt="KABISIG"
              className="h-9 w-auto object-contain"
            />
          </div>
          {resolvedTenant && (
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <img
                src={barangayLogo}
                alt={`${resolvedTenant.name} Seal`}
                className="h-7 w-7 shrink-0 rounded-full object-cover"
              />
              <span className="min-w-0 max-w-[76px] whitespace-normal break-words text-[9px] font-bold leading-tight text-white">Brgy. {resolvedTenant.name}</span>
            </div>
          )}
          <span className="hidden shrink-0 whitespace-nowrap rounded bg-[#1e3a8a] px-1.5 py-0.5 text-[9px] font-bold text-amber-300 sm:inline-flex">Youth Portal</span>
        </div>
        <div className="flex items-center gap-2">
          <NotificationMenu
            userRole="Youth Constituent"
            items={notifications || []}
            buttonClassName="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20"
            onNavigate={(link) => {
              if (isPendingProfileOnly) {
                setActiveMenu('profile');
                return;
              }
              const target = link.toLowerCase();
              if (target.includes('feedback') || target.includes('resolution')) setActiveMenu('feedback');
              else if (target.includes('program') || target.includes('announcement') || target.includes('calendar')) setActiveMenu('programs');
              else if (target.includes('profile')) setActiveMenu('profile');
              else if (target.includes('registration') || target.includes('participation')) setActiveMenu('registrations');
              else setActiveMenu('dashboard');
            }}
          />
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-all cursor-pointer"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>
      {/* MOBILE DRAWER OVERLAY */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 lg:hidden flex flex-col justify-between p-6 animate-in fade-in duration-200">
          <div className="space-y-6 overflow-y-auto">
            <div className="flex justify-between items-center border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <ProfileAvatar name={currentYouth.name} src={currentYouth.profilePic} alt={currentYouth.name} className="w-10 h-10 rounded-full border-2 border-amber-400" />
                <div>
                  <h4 className="text-xs font-bold text-white">{currentYouth.name}</h4>
                  <p className="text-[10px] text-slate-300">KK Registered Constituent</p>
                </div>
              </div>
              <button 
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
                        <nav className="space-y-2">
              <div className="text-[10px] font-black text-slate-300 uppercase tracking-wider mb-2">
                Youth Constituent Desk
              </div>
              {!isPendingProfileOnly && <button onClick={() => { setActiveMenu('dashboard'); setIsMobileMenuOpen(false); }} className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'dashboard' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}>
                <LayoutDashboard className="w-4.5 h-4.5 text-amber-400" />
                Dashboard
              </button>}
              {!isPendingProfileOnly && <button onClick={() => { setActiveMenu('directory'); setIsMobileMenuOpen(false); }} className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'directory' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}>
                <Users className="w-4.5 h-4.5 text-amber-400" />
                Youth Roster
              </button>}
              {!isPendingProfileOnly && <button onClick={() => { setActiveMenu('programs'); setIsMobileMenuOpen(false); }} className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'programs' || activeMenu === 'registrations' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}>
                <ClipboardList className="w-4.5 h-4.5 text-amber-400" />
                Programs & Activities
              </button>}
              {!isPendingProfileOnly && <button onClick={() => { setActiveMenu('feedback'); setIsMobileMenuOpen(false); }} className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'feedback' || activeMenu === 'resolutions' ? 'bg-[#091d64] text-white shadow-md': 'text-slate-200 hover:bg-white/10'}`}>
                <HeartHandshake className="w-4.5 h-4.5 text-amber-400" />
                Boses ng Kabataan
              </button>}
              <button onClick={() => { setActiveMenu('profile'); setIsMobileMenuOpen(false); }} className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'profile' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}>
                <User className="w-4.5 h-4.5 text-amber-400" />
                My KK Profile & Digital ID
              </button>
            </nav>
          </div>
          <div className="pt-4 border-t border-white/10">
            <button
              onClick={onLogout}
              className="w-full py-3 bg-rose-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Log Out
            </button>
          </div>
        </div>
      )}
      {/* ==================== LEFT SIDEBAR - DESKTOP ONLY ==================== */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-100 flex-col justify-between h-full flex-shrink-0 z-40 shadow-sm">
        <div className="flex flex-col h-full overflow-y-auto">
          {/* Logo Brand Header - Using Official Logo */}
          <div className="p-6 border-b border-slate-50">
            <div className="flex flex-col items-center">
              <KabisigLogo className="w-40" />
            </div>
          </div>
          {/* Navigation Links matching Section 2.1 Youth Constituent */}
                    <nav className="p-4 space-y-1 flex-1">
            {!isPendingProfileOnly && <button onClick={() => setActiveMenu('dashboard')} className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${activeMenu === 'dashboard' ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'}`}>
              <LayoutDashboard className={`w-4.5 h-4.5 ${activeMenu === 'dashboard' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Dashboard
            </button>}
            {!isPendingProfileOnly && <button onClick={() => setActiveMenu('directory')} className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${activeMenu === 'directory' ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'}`}>
              <Users className={`w-4.5 h-4.5 ${activeMenu === 'directory' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Youth Roster
            </button>}
            {!isPendingProfileOnly && <button onClick={() => setActiveMenu('programs')} className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${activeMenu === 'programs' || activeMenu === 'registrations' ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'}`}>
              <ClipboardList className={`w-4.5 h-4.5 ${activeMenu === 'programs' || activeMenu === 'registrations' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Programs & Activities
            </button>}
            {!isPendingProfileOnly && <button onClick={() => setActiveMenu('feedback')} className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${activeMenu === 'feedback' || activeMenu === 'resolutions' ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'}`}>
              <HeartHandshake className={`w-4.5 h-4.5 ${activeMenu === 'feedback' || activeMenu === 'resolutions' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Boses ng Kabataan
            </button>}
            <button onClick={() => setActiveMenu('profile')} className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${activeMenu === 'profile' ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'}`}>
              <User className={`w-4.5 h-4.5 ${activeMenu === 'profile' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              My Profile
            </button>
            <div className="pt-4 border-t border-slate-50">
              <button onClick={onLogout} className="w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 text-rose-600 hover:bg-rose-50 hover:text-rose-700">
                <LogOut className="w-4 h-4 text-rose-500" />
                Log Out
              </button>
            </div>
          </nav>
        </div>
      </aside>
      {/* ==================== MAIN WORKSPACE ==================== */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        
        {/* DESKTOP HEADER BLOCK */}
        <header className="hidden lg:flex bg-white border-b border-slate-100 h-20 items-center justify-between px-8 flex-shrink-0 z-30">
          <div className="flex items-center gap-3">
            <img
              src={barangayLogo}
              alt={`${resolvedTenant?.name || 'Barangay'} Seal`}
              className="w-10 h-10 sm:w-12 sm:h-12 object-cover rounded-full shadow-sm mr-3 shrink-0"
            />
            <div className="flex flex-col">
              <div className="flex items-center gap-3">
                <h1 className="font-sans font-bold text-[#091d64] text-2xl tracking-tight leading-none">
                  {activeMenu === 'dashboard' && 'Youth Constituent Dashboard'}
                  {activeMenu === 'directory' && 'Katipunan ng Kabataan Roster'}
                  {(activeMenu === 'programs' || activeMenu === 'registrations') && 'Programs & Activities'}
                  {(activeMenu === 'feedback' || activeMenu === 'resolutions') && 'Boses ng Kabataan - Civic Desk'}
                  {activeMenu === 'profile' && 'My Profile'}
                  {activeMenu === 'announcements' && 'Announcements'}
                  {activeMenu === 'settings' && 'Settings'}
                </h1>
                <span className="text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-1 rounded bg-[#091d64] text-white">
                  Youth
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-sans tracking-wide font-semibold mt-1">
                Web-Based Kabataan Information System for Inclusive Governance
              </span>
            </div>
          </div>
          {/* User Profile Block */}
          <div className={isVerificationPending ? "flex items-center gap-5 opacity-50 pointer-events-none" : "flex items-center gap-5"}>
            {!isPendingProfileOnly && <NotificationMenu
  userRole="Youth Constituent" 
  items={notifications || []} 
  buttonClassName="p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-100 relative"
  onNavigate={(link) => {
    if (isPendingProfileOnly) {
      setActiveMenu('profile');
      return;
    }
    const target = link.toLowerCase();
    if (target.includes('feedback') || target.includes('resolution')) setActiveMenu('feedback');
    else if (target.includes('program') || target.includes('announcement') || target.includes('calendar')) setActiveMenu('programs');
    else if (target.includes('profile')) setActiveMenu('profile');
    else if (target.includes('registration') || target.includes('participation')) setActiveMenu('registrations');
    else setActiveMenu('dashboard');
  }}
/>}
            <UserMenu 
              userName={currentYouth.name}
              role="KK Registered Youth"
              avatarUrl={currentYouth.profilePic}
              onLogout={onLogout}
              onNavigateProfile={() => setActiveMenu('profile')}
            />
          </div>
        </header>
        {/* WORKSPACE AREA */}
        <div className="flex-grow p-3.5 sm:p-6 lg:p-8 pb-24 sm:pb-8 overflow-y-auto bg-[#f8fafc]">
          
          {/* ==================== 1. DASHBOARD VIEW (Image 4) ==================== */}
          {!isPendingProfileOnly && activeMenu === 'dashboard' && (
            <div className="space-y-6">
              {currentYouth?.is_demoted === true && !isProfileLocked && countCompletedFields < 18 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="bg-amber-100 p-2 rounded-lg text-slate-900 shrink-0">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-amber-900">Your profile is incomplete ({countCompletedFields}/18 required fields)</h3>
                      <p className="text-xs text-amber-700 mt-0.5">Please update your details (Zone, Employment, Guardian Info) to ensure you receive accurate program recommendations.</p>
                    </div>
                  </div>
                  <button onClick={() => setActiveMenu('profile')} className="w-full sm:w-auto px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg transition-colors shrink-0 cursor-pointer">
                    Complete Profile Now
                  </button>
                </div>
              )}
              {(isAccountPending || (!isLoadingStatus && (isVerificationPending || showSuccessBanner))) && (
                <div role="status" className={`rounded-xl border px-4 py-3 text-sm flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm ${isAccountPending ? 'border-amber-200 bg-amber-50 text-amber-900' : showSuccessBanner ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : isRejected ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                  <span className="font-semibold">
                    {isAccountPending
                      ? 'Your account is pending Chairperson approval.'
                      : showSuccessBanner
                      ? "Your account has been successfully verified! You now have full access to the KABISIG system."
                      : isRejected
                      ? "Your uploaded ID was rejected by your SK Chairperson. Please upload a valid ID again to verify your account."
                      : isUnderReview
                      ? "Your uploaded ID is currently under review by your SK Chairperson. You will be able to join programs once approved."
                      : "Your account is pending verification. Please wait for your SK Chairperson to approve your profile."}
                  </span>
                  {(isRejected || currentVerifStatus === 'pending' || currentVerifStatus === 'not_submitted') && currentVerifStatus !== 'verified' && (
                    <button onClick={() => setShowVerifyModal(true)} className={`whitespace-nowrap px-4 py-2 text-white font-bold rounded-lg text-xs transition-colors cursor-pointer bg-rose-600 hover:bg-rose-700`}>
                      Upload Valid ID
                    </button>
                  )}
                </div>
              )}
              {/* Latest Announcements Preview */}
              <div className="bg-white rounded-xl border border-slate-100 shadow-xs p-4">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-[#091d64]" />
                    <h4 className="text-sm font-bold text-slate-800 uppercase tracking-tight">Latest SK Announcements</h4>
                  </div>
                  <button
                    onClick={() => setActiveMenu('announcements')}
                    className="text-[10px] font-extrabold text-[#091d64] hover:underline bg-blue-50 px-3 py-1 rounded-full cursor-pointer"
                  >
                    View All &rarr;
                  </button>
                </div>
                <div className="space-y-3">
                  {announcements
                    .filter(a => a.status === 'published')
                    .slice(0, 2)
                    .map(a => (
                      <div key={a.id} className="rounded-lg border border-slate-100 p-2.5 hover:bg-slate-50 transition-colors">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="rounded border border-blue-100 bg-blue-50 px-2 py-0.5 text-[9px] font-bold uppercase text-blue-700">
                            {a.category}
                          </span>
                          <span className="text-[10px] text-slate-400 font-semibold">{a.datePosted}</span>
                        </div>
                        <p className="text-sm sm:text-base font-bold text-slate-800 truncate">{a.title}</p>
                        <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed font-normal line-clamp-2 mb-1">{a.content}</p>
                      </div>
                    ))}
                  {announcements.filter(a => a.status === 'published').length === 0 && (
                    <p className="py-6 text-center text-xs text-slate-400 font-semibold">
                      No announcements yet from your SK Council.
                    </p>
                  )}
                </div>
              </div>
              
              {/* TOP ROW: DIGITAL YOUTH ID CARD (LEFT) & METRIC BOXES (RIGHT) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                
                {/* Horizontal digital ID preview - Refined Premium Design */}
                <div className="bg-white text-slate-800 rounded-2xl shadow-xs p-6 border border-slate-200 flex flex-col justify-between relative overflow-hidden lg:col-span-1 group transition-all hover:shadow-sm">
                  {/* Subtle Philippine Flag Accent */}
                  <div className="absolute top-0 right-0 w-1 h-full bg-rose-200 z-20"></div>
                  <div className="absolute top-0 right-1 w-1 h-full bg-blue-100 z-20"></div>
                  
                  <div className="flex justify-between items-start z-10">
                    <div className="flex items-center gap-3">
                      <div className="relative w-11 h-11 rounded-full bg-white p-0.5 border-2 border-slate-200 shadow-xs flex items-center justify-center overflow-hidden flex-shrink-0">
                        {barangayLogo ? (
                          <img src={barangayLogo} alt={`${resolvedTenant?.name || 'Barangay'} official seal`} className="w-full h-full object-contain" />
                        ) : (
                          <KabisigLogo className="w-28" />
                        )}
                      </div>
                      <div>
                        <span className="text-[8px] font-black text-[#091d64] uppercase tracking-widest bg-blue-50 px-2 py-0.5 rounded border border-blue-100 inline-block mb-1">
                          Barangay Official Seal
                        </span>
                        <h4 className="font-sans font-black text-[#091d64] text-sm tracking-tight leading-none uppercase">
                          BARANGAY {resolvedTenant?.name || 'UNASSIGNED'}
                        </h4>
                        <span className="text-[8px] text-slate-500 block font-mono font-bold mt-1 uppercase tracking-[0.15em]">
                          Katipunan ng Kabataan Registry {'\u2022'} Naga City
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-5 items-center mt-6 z-10">
                    <div className="relative">
                      <ProfileAvatar name={currentYouth.name} src={currentYouth.profilePic} alt={currentYouth.name} className="w-20 h-20 rounded-xl border-2 border-white/20 shadow-lg" />
                      <div className="absolute -bottom-1 -right-1 bg-green-500 w-4 h-4 rounded-full border-2 border-white flex items-center justify-center">
                        <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
                      </div>
                    </div>
                    <div className="flex-1">
                      <h5 className="font-sans font-black text-base leading-none tracking-tight text-slate-900 mb-1.5 uppercase">{currentYouth.name}</h5>
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[8px] text-slate-400 font-bold uppercase tracking-widest w-12">Serial:</span>
                          <span className="text-[10px] text-[#091d64] font-mono font-bold">{currentYouth.id}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[8px] text-slate-400 font-bold uppercase tracking-widest w-12">Address:</span>
                          <span className="text-[10px] text-slate-600 font-bold">{currentYouth.address}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[8px] text-slate-400 font-bold uppercase tracking-widest w-12">Status:</span>
                          <span className={`text-[9px] font-extrabold uppercase tracking-tight ${isVerificationPending ? 'text-slate-900' : 'text-green-600'}`}>
                            {(verificationStatus?.verification_status === 'submitted' || currentYouth.verificationStatus === 'submitted') ? 'Under Review' : isVerificationPending ? 'Pending Verification' : 'Verified Resident'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-between items-end mt-6 pt-4 border-t border-slate-100 z-10">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1 text-[9px] text-slate-500 font-bold uppercase tracking-widest">
                        <Building className="w-3 h-3" /> Naga City LGU
                      </div>
                      <div className="text-[7px] text-slate-400 font-mono leading-none">SECURE DIGITAL IDENTIFICATION SYSTEM</div>
                    </div>
                    
                    <div className="bg-white p-1.5 rounded-lg border border-slate-200 shadow-xs">
                      <QRCodeSVG value={youthQrPayload(currentYouth)} size={52} fgColor="#091d64" />
                    </div>
                  </div>
                </div>
                {/* Metric cards grid */}
                <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Card 1: Registered Youth */}
                  <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-xs flex items-center gap-4 hover:shadow-sm transition-shadow">
                    <div className="w-12 h-12 rounded-full bg-blue-50 text-[#091d64] flex items-center justify-center flex-shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase block">Youth in this barangay</span>
                      <h4 className="text-2xl font-extrabold text-[#091d64] leading-none mt-1">
                        {resolvedTenant?.youthPopulationAvailable ? resolvedTenant.youthPopulation : '\u2014'}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-semibold mt-1">
                        {resolvedTenant?.youthPopulationAvailable
                          ? 'Active Youth Constituent accounts'
                          : 'Live registry count unavailable'}
                      </p>
                    </div>
                  </div>
                  {/* Card 2: Active Programs */}
                  <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-xs flex items-center gap-4 hover:shadow-sm transition-shadow">
                    <div className="w-12 h-12 rounded-full bg-amber-50 text-slate-900 flex items-center justify-center flex-shrink-0">
                      <ClipboardList className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase block">Ongoing Programs</span>
                      <h4 className="text-2xl font-extrabold text-[#091d64] leading-none mt-1">
                        {programs.filter(program => program.status === 'Upcoming' || program.status === 'Ongoing').length}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-semibold mt-1">Available for Registration</p>
                    </div>
                  </div>
                  {/* Card 3: My Active Slots */}
                  <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-xs flex items-center gap-4 hover:shadow-sm transition-shadow">
                    <div className="w-12 h-12 rounded-full bg-green-50 text-green-600 flex items-center justify-center flex-shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase block">My Participation</span>
                      <h4 className="text-2xl font-extrabold text-[#091d64] leading-none mt-1">{myRegistrations.length}</h4>
                      <p className="text-[10px] text-slate-400 font-semibold mt-1">Confirmed Slots</p>
                    </div>
                  </div>
                  {/* Card 4: Resolutions */}
                  <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-xs flex items-center gap-4 hover:shadow-sm transition-shadow">
                    <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center flex-shrink-0">
                      <Vote className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase block">Active Polls</span>
                      <h4 className="text-2xl font-extrabold text-[#091d64] leading-none mt-1">{resolutions.filter(r => r.status === 'Voting Open').length}</h4>
                      <p className="text-[10px] text-slate-400 font-semibold mt-1">Pending Resolution Votes</p>
                    </div>
                  </div>
                </div>
              </div>
              {/* PERSONALIZED KABISIG RULE-BASED HUB (Rule-Based Suite) */}
              <div className="bg-gradient-to-r from-blue-50/50 to-indigo-50/30 rounded-xl border border-blue-100 p-6 space-y-6 text-left">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <h4 className="text-sm font-black text-[#091d64] uppercase tracking-tight flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-amber-500" />
                      Personalized KABISIG Rule-Based Hub
                    </h4>
                    <p className="text-[11px] text-slate-400 font-semibold mt-0.5">Real-time profile categorization, engagement scoring, and rule-based recommendations</p>
                  </div>
                  
                  <div className="flex items-start gap-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-slate-600">
                        Engagement Score: <span className="text-[#091d64] font-black">{myEngagement?.score ?? '\u2014'}</span>/100
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">
                        How to increase: Join programs, attend events, and participate in surveys.
                      </span>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                      !myEngagement ? 'bg-slate-100 text-slate-500' :
                      myEngagement.classification === 'Highly Active' ? 'bg-emerald-100 text-emerald-800' :
                      myEngagement.classification === 'Active' ? 'bg-blue-100 text-blue-800' :
                      myEngagement.classification === 'Moderately Active' ? 'bg-amber-100 text-amber-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {myEngagement?.classification || (myEngagementMetricsLoaded ? 'Unavailable' : 'Loading')}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Demographic Classifications Panel */}
                  <div className="bg-white p-4 rounded-xl border border-blue-50 shadow-2xs space-y-3">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Your Demographic Classification</span>
                    <div className="flex flex-wrap gap-2">
                      {myDemographics.map((cat, index) => (
                        <span key={index} className="bg-[#091d64] hover:bg-opacity-95 text-white text-[10px] font-black px-3 py-1 rounded-md transition-colors uppercase tracking-wider">
                          {cat}
                        </span>
                      ))}
                      {myDemographics.length === 0 && (
                        <span className="text-slate-400 text-xs font-semibold block py-2">General Youth Constituent</span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-relaxed font-medium mt-2">
                      Categorizations are calculated using official DILG Katipunan ng Kabataan profiling inputs.
                    </p>
                  </div>
                  {/* Program Recommendations Panel */}
                  <div className="bg-white p-4 rounded-xl border border-blue-50 shadow-2xs space-y-3 md:col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Rule-Based Program Recommendations</span>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {myRecommendations.map((rec, index) => {
                        const isRegistered = myRegistrations.some(reg => reg.programId === rec.program.id);
                          const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      const res = await kabisigApi.uploadAvatar(base64, file.type);
      if (res.success && res.data?.avatar_url) {
        setYouth(prev => ({ ...prev, profilePic: res.data.avatar_url }));
      }
    };
    reader.readAsDataURL(file);
  };
  return (
                          <div key={index} className="p-3 rounded-lg border border-slate-50 bg-slate-50/50 flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-bold text-slate-800 block line-clamp-1">{rec.program.title}</span>
                                {isRegistered && (
                                  <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded uppercase">
                                    Enrolled
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-[#091d64] font-extrabold block">Rule Match:</span>
                              <span className="text-[10px] text-slate-500 font-medium block mt-0.5 leading-tight">{rec.reason}</span>
                            </div>
                            <div className="mt-3 flex justify-end">
                              {!isRegistered ? (
                                <button
                                  type="button"
                                  disabled={registeringProgramId !== null || isAgeOut}
                                  title={isAgeOut ? 'Registration is unavailable because you are outside the eligible age range (15-30).' : undefined}
                                  onClick={() => handleRegisterProgramClick(rec.program.id)}
                                  className="text-[10px] bg-red-600 hover:bg-red-700 text-white font-extrabold px-2.5 py-1 rounded transition-colors disabled:opacity-60"
                                >
                                  {registeringProgramId === rec.program.id ? <Loader2 className="w-3 h-3 inline animate-spin" /> : 'Instantly Register \u2192'}
                                </button>
                              ) : (
                                <span className="text-[10px] text-slate-900 font-extrabold">Slot Confirmed</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {myRecommendations.length === 0 && (
                        <div className="col-span-2 py-4 text-center text-xs text-slate-400 font-bold">
                          No matching recommendations found for your profile. Explore our program list below!
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              {/* UPCOMING BARANGAY PROGRAMS SECTION */}
              <div className="bg-white rounded-xl border border-slate-100 shadow-xs p-4">
                <div className="flex justify-between items-center mb-6">
                  <div>
                    <h4 className="text-sm font-bold text-slate-800 uppercase tracking-tight">Upcoming Barangay Programs</h4>
                    <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Explore scheduled initiatives and secure your slot</p>
                  </div>
                  <button 
              disabled={isVerificationPending}
              onClick={() => setActiveMenu('programs')}
                    className="text-[10px] font-extrabold text-[#091d64] hover:underline bg-blue-50 px-3 py-1 rounded-full cursor-pointer"
                  >
                    Browse Full Registry &rarr;
                  </button>
                </div>
                <div className="space-y-4 divide-y divide-slate-50">
                  {programs
                    .filter(program => program.status === 'Upcoming' || program.status === 'Ongoing')
                    .slice(0, 3)
                    .map(program => {
                      const alreadyReg = myRegistrations.some(r => r.programId === program.id);
                        const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      const res = await kabisigApi.uploadAvatar(base64, file.type);
      if (res.success && res.data?.avatar_url) {
        setYouth(prev => ({ ...prev, profilePic: res.data.avatar_url }));
      }
    };
    reader.readAsDataURL(file);
  };
  return (
                      <div key={program.id} className="flex flex-col sm:flex-row justify-between items-start sm:items-center py-4 first:pt-0 gap-4">
                        <div className="flex gap-4 items-start">
                          <div className="w-10 h-10 rounded-full bg-blue-50 text-[#091d64] flex items-center justify-center flex-shrink-0">
                            <ClipboardList className="w-5 h-5" />
                          </div>
                          <div>
                            <h5 className="font-bold text-sm text-slate-800">{program.title}</h5>
                            <span className="text-[10px] text-slate-400 font-bold block mt-0.5">
                              {program.startDate || 'Date to be announced'}{program.endDate ? ` - ${program.endDate}` : ''}
                            </span>
                            <p className="line-clamp-3 text-xs text-slate-500 mt-1.5 leading-relaxed">
                              {program.description || 'Program details will be announced by the Sangguniang Kabataan.'}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-start sm:items-end w-full sm:w-auto gap-2">
                          <span className="text-[11px] font-extrabold text-slate-700 font-mono bg-slate-50 px-2 py-0.5 rounded">
                            {program.registeredCount || 0} / {program.maxParticipants || 0} registered
                          </span>
                          {alreadyReg ? (
                            <div className="flex items-center gap-2 text-green-600">
                              <div className="bg-green-50 p-1 rounded-full">
                                <CheckCircle2 className="w-4 h-4" />
                              </div>
                              <span className="text-[11px] font-extrabold uppercase tracking-widest">Registered</span>
                            </div>
                          ) : (
                            <button
                              disabled={registeringProgramId !== null || isAgeOut}
                              title={isAgeOut ? 'Registration is unavailable because you are outside the eligible age range (15-30).' : undefined}
                              onClick={() => handleRegisterProgramClick(program.id)}
                              className="px-4 py-1.5 bg-[#091d64] hover:bg-[#122878] text-white font-bold rounded-lg text-[10px] transition-all transform active:scale-95 cursor-pointer disabled:opacity-60"
                            >
                              {registeringProgramId === program.id ? 'Registering...' : 'Register Now'}
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  {programs.filter(program => program.status === 'Upcoming' || program.status === 'Ongoing').length === 0 && (
                    <p className="py-6 text-center text-xs text-slate-400 font-semibold">
                      No upcoming programs have been published for your Barangay yet.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
          {/* ==================== 2. PROFILE VIEW (DILG MC No. 2022-033 ANNEX 4 COMPLIANT) ==================== */}
          {activeMenu === 'profile' && (
            <div className="space-y-6 text-left">
              <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-100 shadow-sm space-y-6">
                
                {/* DILG MC 2022-033 HEADER BADGE */}
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-gradient-to-r from-[#091d64] to-[#1e3a8a] p-5 rounded-2xl text-white shadow-md">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-amber-400/20 border border-amber-400/30 flex items-center justify-center flex-shrink-0">
                      <ShieldCheck className="w-6 h-6 text-amber-400" />
                    </div>
                    <div>
                      <span className="text-[10px] font-mono font-bold tracking-widest text-amber-300 uppercase block">DILG MC No. 2022-033 (Annex 4) & RA 10742</span>
                      <h3 className="font-sans font-black text-lg text-white">Katipunan ng Kabataan (KK) Official Youth Profile</h3>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                      isPendingProfileOnly
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    }`}>
                      {isPendingProfileOnly
                        ? <Clock className="w-3.5 h-3.5" />
                        : <CheckCircle2 className="w-3.5 h-3.5" />}
                      {isPendingProfileOnly ? 'Pending Chairperson Approval' : 'Verified KK Member'}
                    </span>
                  </div>
                </div>
                {/* PROFILE PICTURE & SUMMARY */}
                <div className="flex flex-col lg:flex-row lg:items-start gap-6 pb-6 border-b border-slate-100">
                  <div className="flex flex-col items-center gap-3 flex-shrink-0">
                    <div className="relative group">
                      <ProfileAvatar name={youth.name} src={youth.profilePic} alt="Profile Picture" className="w-28 h-28 rounded-full border-2 border-white shadow-md transition-transform group-hover:scale-105" />
                      <div className="absolute -top-1 -right-1 bg-green-500 text-white p-1 rounded-full border-2 border-white">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                    </div>
                    <input
                      id="youth-profile-picture-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={handleProfilePictureChange}
                      disabled={isUploadingProfilePicture}
                    />
                    <button
                      type="button"
                      onClick={() => document.getElementById('youth-profile-picture-input')?.click()}
                      disabled={isUploadingProfilePicture}
                      className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#091d64] transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isUploadingProfilePicture ? 'Uploading...' : 'Upload Photo'}
                    </button>
                    {profilePictureNotice && (
                      <p className={`max-w-48 text-center text-[10px] font-semibold ${profilePictureNotice.type === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {profilePictureNotice.text}
                      </p>
                    )}
                  </div>
                  <div className="text-center sm:text-left flex-1 min-w-0">
                    <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h4 className="min-w-0 break-words text-2xl font-black text-slate-900 leading-tight">{youth.name}</h4>
                        <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-2">
                          <span className="text-[10px] bg-blue-50 text-[#091d64] border border-blue-100 px-3 py-1 rounded-full font-extrabold uppercase tracking-widest">
                            Resident ID: <span className="font-mono text-slate-900">{youth.id}</span>
                          </span>
                          <span className="text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-100 px-3 py-1 rounded-full font-bold uppercase tracking-widest">
                            {youth.zone || 'Not specified'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-2 font-medium flex items-center justify-center sm:justify-start gap-1">
                          <Building className="w-3.5 h-3.5 text-slate-400" /> {youth.address}, Naga City
                        </p>
                      </div>
                    </div>
                  </div>
                  {/* QR CODE DISPLAY */}
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-col items-center gap-1 shadow-2xs self-center lg:self-start flex-shrink-0">
                    <QRCodeSVG value={youthQrPayload(youth)} size={88} fgColor="#091d64" />
                    <span className="text-[9px] font-mono font-bold text-slate-400">Digital ID QR Code</span>
                  </div>
                </div>
                {/* KK YOUTH PROFILE DATA FIELDS TABLE (DILG MC NO. 2022-033 ANNEX 4) */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                    <div>
                      <h4 className="font-sans font-bold text-slate-800 text-sm uppercase tracking-wider flex items-center gap-2">
                        Profile Information
                      </h4>
                  
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-md">
                        {countCompletedFields} / 18 Required Fields Complete
                      </span>
                      {currentYouth.is_demoted === true && currentYouth.has_edited_profile !== true && !isEditingProfile && (
                        <button
                          onClick={() => setShowEditWarning(true)}
                          className="px-3 py-1.5 bg-[#091d64] hover:bg-[#0a2578] text-white text-[10px] font-bold rounded-md transition-colors shadow-sm cursor-pointer whitespace-nowrap"
                        >
                          Edit Profile
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-2xs">
              {!isEditingProfile && (
                    <table className="w-full text-left text-xs text-slate-700">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        <tr>
                          <th className="py-3 px-4">Data Field</th>
                          <th className="py-3 px-4">Registered Constituent Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        
                        {/* 1. Full Name */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">1. Full Name</td>
                          <td className="py-2.5 px-4 font-bold">
                            <div className="space-y-1">
                              <div className="flex items-baseline gap-2">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 w-16 flex-shrink-0">First Name:</span>
                                <span className="text-slate-900 font-bold">{profileFirstName}</span>
                              </div>
                              <div className="flex items-baseline gap-2">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 w-16 flex-shrink-0">Middle Name:</span>
                                <span className="text-slate-900 font-bold">{profileMiddleName}</span>
                              </div>
                              <div className="flex items-baseline gap-2">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 w-16 flex-shrink-0">Last Name:</span>
                                <span className="text-slate-900 font-bold">{profileLastName}</span>
                              </div>
                              <div className="flex items-baseline gap-2">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 w-16 flex-shrink-0">Suffix:</span>
                                <span className="text-slate-900 font-bold">{(youth as any).suffix || "None"}</span>
                              </div>
                            </div>
                          </td>
                        </tr>
                        {/* 2. Sex */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">2. Sex</td>
                          <td className="py-2.5 px-4 font-bold">{youth.sex || 'Not specified'}</td>
                        </tr>
                        {/* 3. Birthdate */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">3. Birthdate</td>
                          <td className="py-2.5 px-4 font-bold font-mono">{formatBirthdate(youth.birthdate) || 'Not provided'}</td>
                        </tr>
                        {/* 4. Age */}
                        <tr className="hover:bg-slate-50/50 bg-blue-50/20">
                          <td className="py-2.5 px-4 font-bold text-slate-900">4. Age</td>
                          <td className="py-2.5 px-4 font-black text-slate-900">{youth.birthdate ? `${calculateAge(youth.birthdate)} Years Old` : 'Not specified'}</td>
                        </tr>
                        {/* 5. Civil Status */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">5. Civil Status</td>
                          <td className="py-2.5 px-4 font-bold">{youth.civilStatus || 'Not Specified'}</td>
                        </tr>
                        {/* 6. Address */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">6. Address</td>
                          <td className="py-2.5 px-4 font-bold">{youth.address}</td>
                        </tr>
                        {/* 7. Zone / Purok */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">7. Zone / Purok</td>
                          <td className="py-2.5 px-4 font-extrabold text-slate-900">{youth.zone || 'Not specified'}</td>
                        </tr>
                        {/* 8. Contact Number */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">8. Contact Number</td>
                          <td className="py-2.5 px-4 font-bold font-mono">{youth.mobile}</td>
                        </tr>
                        {/* 9. Email Address */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">9. Email Address</td>
                          <td className="py-2.5 px-4 font-bold">{youth.email || 'None'}</td>
                        </tr>
                        {/* 10. Educational Level */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">10. Educational Level</td>
                          <td className="py-2.5 px-4 font-bold">{youth.educationalLevel}</td>
                        </tr>
                        {/* 11. School */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">11. School</td>
                          <td className="py-2.5 px-4 font-bold">{youth.school || 'Ateneo de Naga University'}</td>
                        </tr>
                        {/* 12. Course */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">12. Course</td>
                          <td className="py-2.5 px-4 font-bold">{youth.course || 'BS Information Technology'}</td>
                        </tr>
                        {/* 13. Year Level */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">13. Year Level</td>
                          <td className="py-2.5 px-4 font-bold">{(youth as any).yearLevel || youth.year || 'Not specified'}</td>
                        </tr>
                        {/* 14. Employment Status */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">14. Employment Status</td>
                          <td className="py-2.5 px-4 font-bold">{youth.employmentStatus || 'Not specified'}</td>
                        </tr>
                        {/* 15. Scholar Status */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">15. Scholar Status</td>
                          <td className="py-2.5 px-4 font-bold text-slate-900">{(youth.scholarStatus || 'Not specified')} {youth.scholarshipType ? `(${youth.scholarshipType})` : ''}</td>
                        </tr>
                        {/* 16. Youth Sector */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">16. Youth Sector</td>
                          <td className="py-2.5 px-4 font-bold text-slate-900">
                            {getYouthSectorDisplay(
                              youth.youthSector ?? (youth as YouthProfile & { youth_sector?: string }).youth_sector,
                              youth.employmentStatus || youth.employment
                                || (youth as YouthProfile & { employment_status?: string }).employment_status
                            )}
                          </td>
                        </tr>
                        {/* 17. Parent/Guardian Information */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">17. Parent/Guardian Info</td>
                          <td className="py-2.5 px-4 font-bold">
                            {youth.guardianName || 'Not provided'}{youth.guardianContact ? <span className="text-slate-400 text-[11px] font-mono"> ({youth.guardianContact})</span> : null}
                          </td>
                        </tr>
                        {/* 18. Profile Picture */}
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">18. Profile Picture</td>
                          <td className="py-2.5 px-4 font-bold text-slate-900">Attached / Uploaded</td>
                        </tr>
                        {/* 19. Resident ID */}
                        <tr className="hover:bg-slate-50/50 bg-amber-50/20">
                          <td className="py-2.5 px-4 font-bold text-slate-900">19. Resident ID</td>
                          <td className="py-2.5 px-4 font-black font-mono text-slate-900 break-all">{youth.id}</td>
                        </tr>
                      </tbody>
                    </table>
              )}
                  </div>
                </div>
              </div>
            </div>
          )}
          {/* ==================== 2.5 DIRECTORY VIEW ==================== */}
          {!isPendingProfileOnly && activeMenu === 'directory' && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-x-auto pb-4">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#091d64] text-white font-bold uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Youth Constituent</th>
                      <th className="px-4 py-3">Zone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {isLoadingYouthRoster ? (
                      <tr><td colSpan={2} className="px-4 py-8 text-center text-slate-500">Loading verified youth roster...</td></tr>
                    ) : youthRosterError ? (
                      <tr><td colSpan={2} className="px-4 py-8 text-center text-rose-700">{youthRosterError}</td></tr>
                    ) : youthProfiles.length === 0 ? (
                      <tr><td colSpan={2} className="px-4 py-8 text-center text-slate-500">No verified youth records found.</td></tr>
                    ) : youthProfiles.map((yp, index) => (
                      <tr key={`${yp.full_name}-${yp.zone}-${index}`} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-bold text-slate-800">
                          <div className="flex items-center gap-3">
                            <ProfileAvatar name={yp.full_name} src={yp.avatar_url || undefined} alt={yp.full_name} className="w-9 h-9 rounded-full" />
                            <span>{yp.full_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{yp.zone || 'N/A'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==================== 3. PROGRAMS VIEW ==================== */}
          {!isPendingProfileOnly && (activeMenu === 'programs' || activeMenu === 'registrations') && (
            <div className="space-y-6">
              {/* Programs Tab Switcher */}
              <div className="bg-white p-2 rounded-xl border border-slate-100 shadow-xs flex gap-2">
                <button 
              disabled={isVerificationPending}
              onClick={() => setActiveMenu('programs')}
                  className={`flex-1 py-2.5 px-4 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    isVerificationPending ? 'opacity-50 cursor-not-allowed' : activeMenu === 'programs' 
                      ? 'bg-[#091d64] text-white shadow-xs' 
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ClipboardList className="w-4 h-4" />
                  Upcoming Barangay Programs
                </button>
                <button 
                  onClick={() => setActiveMenu('registrations')}
                  className={`flex-1 py-2.5 px-4 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    activeMenu === 'registrations' 
                      ? 'bg-[#091d64] text-white shadow-xs' 
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  My Confirmed Participation ({myRegistrations.length})
                </button>
              </div>
              {activeMenu === 'programs' ? (
                <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs">
                  <div className="mb-8">
                    <h3 className="font-sans font-bold text-slate-800 text-base">Community Programs Registry</h3>
                    <p className="text-xs text-slate-400 mt-1">Direct access to Sangguniang Kabataan initiatives. Browse, learn, and exercise your right to participate.</p>
                  </div>
                  
                  <div className="space-y-6">
                    {(() => {
                      const _isCompleted = (p: any) => {
                        const st = String(p.status || "").toLowerCase();
                        if (st === "completed" || st === "cancelled") return true;
                        const endDate = p.endDate || p.end_date || p.date || p.startDate;
                        return hasProgramEnded(endDate);
                      };
                      const _activePrograms = programs.filter((p: any) => !_isCompleted(p)).sort((a: any, b: any) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
                      const _completedPrograms = programs.filter((p: any) => _isCompleted(p)).sort((a: any, b: any) => new Date(b.endDate || b.startDate).getTime() - new Date(a.endDate || a.startDate).getTime());
                      const _renderCard = (p: any) => {
                        const alreadyReg = myRegistrations.some(r => r.programId === p.id);
                        const programEnded = _isCompleted(p);
                        return (
                        <div key={p.id} className="group p-5 border border-slate-100 rounded-2xl bg-white hover:border-[#091d64]/20 hover:shadow-md transition-all flex flex-col justify-between overflow-hidden">
                          {(p.imageUrl || p.image_url) && (
                            <img
                              src={p.imageUrl || p.image_url}
                              alt={`Program image for ${p.title}`}
                              className="w-full h-32 object-cover rounded-t-lg mb-3"
                              onClick={() => setLightboxImg(p.imageUrl || p.image_url)}
                              role="button"
                              tabIndex={0}
                            />
                          )}
                          <div>
                            <div className="flex justify-between items-start gap-3 mb-2">
                              <h4 className="text-base font-bold text-slate-800 group-hover:text-[#091d64] transition-colors leading-snug">{p.title}</h4>
                              <span className="bg-blue-50 text-[#091d64] border border-blue-100 text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-widest shrink-0">
                                {p.category}
                              </span>
                            </div>
                            <div className="flex flex-col gap-1 mt-3">
                              <span className="text-[11px] text-slate-500 font-bold flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-slate-300" />
                                {p.startDate} - {p.endDate}
                              </span>
                              <span className="text-[11px] text-slate-500 font-bold flex items-center gap-1.5">
                                <Building className="w-3.5 h-3.5 text-slate-300" />
                                {p.location || "Venue TBA"}
                              </span>
                            </div>
                            <p className="line-clamp-3 text-xs text-slate-500 mt-4 leading-relaxed font-medium">
                              {p.description}
                            </p>
                          </div>
                          
                          <div className="flex justify-between items-center border-t border-slate-50 mt-6 pt-4">
                            <div>
                              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block mb-0.5">Availability</span>
                              <span className="text-xs font-bold text-slate-700 font-mono">{p.registeredCount} / {p.maxParticipants} Slots Filled</span>
                            </div>
                            {alreadyReg ? (
                              <div className="flex items-center gap-2 text-green-600">
                                <div className="bg-green-50 p-1 rounded-full">
                                  <CheckCircle2 className="w-4 h-4" />
                                </div>
                                <span className="text-[11px] font-extrabold uppercase tracking-widest">Confirmed Slot</span>
                              </div>
                            ) : (
                              <button
                                disabled={registeringProgramId !== null || programEnded || isAgeOut}
                                title={isAgeOut ? 'Registration is unavailable because you are outside the eligible age range (15-30).' : undefined}
                                onClick={() => handleRegisterProgramClick(p.id)}
                                className={`px-5 py-2 text-white font-bold rounded-lg text-xs transition-all transform active:scale-95 shadow-sm ${
                                  programEnded
                                    ? 'bg-slate-400 cursor-not-allowed opacity-60'
                                    : 'bg-[#091d64] hover:bg-[#122878] cursor-pointer'
                                }`}
                              >
                                {programEnded
                                  ? 'Program Completed' 
                                  : (registeringProgramId === p.id ? 'Registering...' : 'Join Program')}
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleBudget(p)}
                            className="w-full mt-3 text-[11px] font-bold text-[#091d64] bg-white hover:bg-slate-100 border border-slate-200 rounded-lg py-2 transition-colors cursor-pointer"
                          >
                            {expandedBudget === p.id ? "Hide Budget Breakdown" : "View Budget Breakdown"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleViewParticipants(p)}
                            className="w-full mt-2 text-[11px] font-bold text-[#091d64] bg-white hover:bg-slate-100 border border-slate-200 rounded-lg py-2 transition-colors cursor-pointer"
                          >
                            View Participants
                          </button>
                          {expandedBudget === p.id && budgetCache[p.id] && (
                            <div className="mt-3 bg-slate-50 rounded-lg border border-slate-200 p-3 space-y-2 text-[10px]">
                              {Array.isArray(budgetCache[p.id].expenses) && budgetCache[p.id].expenses.length > 0 ? (
                                <div className="w-full overflow-x-auto">
                                  <table className="w-full min-w-[520px] text-left">
                                    <thead className="text-[9px] uppercase tracking-wide text-slate-500">
                                      <tr>
                                        <th className="py-2 pr-3">Item / Description</th>
                                        <th className="py-2 px-2 text-right">Gross Amount</th>
                                        <th className="py-2 px-2 text-right">Tax Withheld</th>
                                        <th className="py-2 pl-2 text-right">Net Amount</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {budgetCache[p.id].expenses.map((e: any, expenseIndex: number) => (
                                        <tr key={`${e.title}-${e.expense_date}-${expenseIndex}`} className="border-t border-slate-200">
                                          <td className="py-2 pr-3 text-slate-700 font-medium">
                                            <span>{e.title || 'Expense'}</span>
                                            {e.expense_date && <span className="block text-[9px] text-slate-400">{e.expense_date}</span>}
                                          </td>
                                          <td className="py-2 px-2 text-right font-mono text-slate-800">{'\u20B1'}{Number(e.gross_amount || 0).toLocaleString()}</td>
                                          <td className="py-2 px-2 text-right font-mono text-slate-600">
                                            {'\u20B1'}{Number(e.tax_amount || 0).toLocaleString()}
                                            {e.tax_type && <span className="block text-[8px] uppercase text-slate-400">{String(e.tax_type).replace('_', '-')}</span>}
                                          </td>
                                          <td className="py-2 pl-2 text-right font-mono font-semibold text-slate-800">{'\u20B1'}{Number(e.net_amount || 0).toLocaleString()}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <p className="py-3 text-center text-slate-500">
                                  No itemized expenses have been logged for this program yet.
                                </p>
                              )}
                              <div className="pt-2 border-t border-slate-200 space-y-1">
                                <div className="flex justify-between font-semibold text-slate-700">
                                  <span>Total Allocation</span>
                                  <span className="font-mono">{'\u20B1'}{Number(budgetCache[p.id].summary?.total_allocated || 0).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between font-semibold text-slate-700">
                                  <span>Total Spent</span>
                                  <span className="font-mono text-rose-600">{'\u20B1'}{Number(budgetCache[p.id].summary?.total_spent || 0).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between font-semibold text-slate-700">
                                  <span>Remaining</span>
                                  <span className="font-mono text-slate-900">{'\u20B1'}{Number(budgetCache[p.id].summary?.remaining_balance || 0).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between font-bold text-[#091d64] pt-1 border-t border-slate-200">
                                  <span>Utilization</span>
                                  <span>{Number(budgetCache[p.id].summary?.utilization_rate || 0)}%</span>
                                </div>
                              </div>
                            </div>
                          )}


                        </div>
                        );
                      };
                      return (
                        <>
                          {_activePrograms.length > 0 && (
                            <div>
                              <div className="flex items-center gap-2 mb-3 mt-2">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">Upcoming & Ongoing ({_activePrograms.length})</h3>
                              </div>
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                {_activePrograms.map((p: any) => _renderCard(p))}
                              </div>
                            </div>
                          )}
                          {_completedPrograms.length > 0 && (
                            <div className="mt-2">
                              <div className="flex items-center gap-2 mb-3">
                                <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                                <h3 className="text-sm font-black text-slate-500 uppercase tracking-wider">Completed Programs ({_completedPrograms.length})</h3>
                              </div>
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                {_completedPrograms.map((p: any) => _renderCard(p))}
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              ) : (
                <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs">
                  <div className="mb-8">
                    <h3 className="font-sans font-bold text-slate-800 text-base">My Confirmed Participation & Event Passes</h3>
                    <p className="text-xs text-slate-400 mt-1">Manage your confirmed event slots. Present your single Digital Youth ID QR code at event entry check-in points.</p>
                  </div>
                  {myRegistrations.length === 0 ? (
                    <div className="text-center py-20 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                      <ClipboardList className="w-12 h-12 text-slate-200 mx-auto mb-4" />
                      <h5 className="text-sm font-bold text-slate-400">No active program slots found</h5>
                      <button 
              disabled={isVerificationPending}
              onClick={() => setActiveMenu('programs')}
                        className="mt-4 px-4 py-2 bg-[#091d64] text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Browse Programs
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {myRegistrations.map(r => (
                        <div key={r.id} className="relative bg-white border border-slate-100 rounded-2xl shadow-xs overflow-hidden flex flex-col sm:flex-row group transition-all hover:shadow-md">
                          {/* Decorative side accent */}
                          <div className="absolute top-0 left-0 h-full w-1.5 bg-emerald-500"></div>
                          
                          <div className="p-6 flex-1">
                            <div className="flex justify-between items-start mb-3">
                              <span className="bg-emerald-50 text-emerald-700 text-[10px] font-extrabold px-2.5 py-1 rounded uppercase tracking-widest border border-emerald-100">
                                Confirmed Slot
                              </span>
                            </div>
                            <h4 className="text-base font-bold text-slate-800">{r.programTitle}</h4>
                            <div className="mt-3 space-y-1.5">
                              <div className="flex items-center gap-2 text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                                <span className="w-20">Registration ID</span>
                                <span className="text-slate-600 font-mono">{r.id}</span>
                              </div>
                              <div className="flex items-center gap-2 text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                                <span className="w-20">Date Joined</span>
                                <span className="text-slate-600">{r.dateRegistered}</span>
                              </div>
                            </div>
                          </div>
                          <div className="bg-slate-50/60 p-5 flex flex-col items-center justify-center border-l border-slate-100 sm:w-44 text-center gap-1.5">
                            <div className="bg-white p-2 rounded-xl shadow-2xs border border-slate-100">
                              <QRCodeSVG value={youthQrPayload(currentYouth)} size={80} fgColor="#091d64" />
                            </div>
                            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">Youth ID QR Code</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {/* ==================== 5. FEEDBACK VIEW ==================== */}
          {!isPendingProfileOnly && (activeMenu === 'feedback' || activeMenu === 'resolutions') && (
            <div className="space-y-6">
              {/* Feedback Sub-Tab Switcher */}
              <div className="bg-white p-2 rounded-xl border border-slate-100 shadow-xs flex gap-2">
                <button 
              disabled={isVerificationPending} onClick={() => setActiveMenu('feedback')}
                  className={`flex-1 py-2.5 px-4 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    isVerificationPending ? 'opacity-50 cursor-not-allowed' : activeMenu === 'feedback' 
                      ? 'bg-[#091d64] text-white shadow-xs' 
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <HeartHandshake className="w-4 h-4" />
                  Submit Feedback & History
                </button>
                <button 
                  onClick={() => setActiveMenu('resolutions')}
                  className={`flex-1 py-2.5 px-4 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    activeMenu === 'resolutions' 
                      ? 'bg-[#091d64] text-white shadow-xs' 
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Vote className="w-4 h-4" />
                  Active Community Polls & Resolutions ({resolutions.length})
                </button>
              </div>
              {activeMenu === 'feedback' ? (
                <>
                  {/* Submission Form */}
                  <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs">
                    <h3 className="text-lg font-extrabold text-[#091d64] mb-2">Submit Your Voice</h3>
                    <p className="text-xs text-slate-400 mb-6">Submit suggestions, concerns, or inquiries directly to your SK Council. You can choose to remain anonymous.</p>
                    
                    <form onSubmit={handleFeedbackFormSubmit} className="space-y-4">
                      {feedbackNotice && (
                        <div role={feedbackNotice.type === 'error' ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-xs font-semibold ${feedbackNotice.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                          {feedbackNotice.text}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] text-slate-400 font-bold uppercase mb-1.5">Feedback Category</label>
                          <select 
                            value={feedbackForm.type}
                            onChange={(e) => setFeedbackForm({...feedbackForm, type: e.target.value as any})}
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          >
                            <option value="Suggestion">General Suggestion</option>
                            <option value="Complaint">Formal Complaint</option>
                            <option value="Inquiry">Direct Inquiry</option>
                            <option value="Evaluation">Program Evaluation</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 font-bold uppercase mb-1.5">Anonymity Preference</label>
                          <select 
                            value={feedbackForm.anonymous ? 'True' : 'False'}
                            onChange={(e) => setFeedbackForm({...feedbackForm, anonymous: e.target.value === 'True'})}
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          >
                            <option value="False">Show My Full Profile</option>
                            <option value="True">Submit as Anonymous User</option>
                          </select>
                        </div>
                      </div>
                      <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left"><div className="flex items-start gap-2"><div><p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">Community Guidelines</p><p className="text-xs text-slate-500 leading-relaxed mt-1">Boses ng Kabataan is a safe space for youth voices. Please avoid profanity, spam, sexual content, or personal attacks. Flagged submissions are reviewed by the SK Kagawad before publishing.</p></div></div></div>
                      <div>
                        <label className="block text-[10px] text-slate-400 font-bold uppercase mb-1.5">Topic/Subject Title</label>
                        <input 
                          type="text" 
                          value={feedbackForm.title}
                          onChange={(e) => setFeedbackForm({...feedbackForm, title: e.target.value})}
                          placeholder="e.g. Community Garden Proposal"
                          className="w-full border border-slate-200 rounded-lg p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 font-bold uppercase mb-1.5">Detailed Message</label>
                        <textarea 
                          value={feedbackForm.content}
                          onChange={(e) => setFeedbackForm({...feedbackForm, content: e.target.value})}
                          placeholder="Describe your suggestion or concern in detail..."
                          className="w-full border border-slate-200 rounded-lg p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          rows={4}
                          required
                        />
                      </div>
                      <button type="submit" disabled={isSubmittingFeedback} className="w-full py-3 bg-[#091d64] text-white font-extrabold rounded-xl text-xs hover:bg-[#122878] transition-all transform active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
                        {isSubmittingFeedback ? 'Submitting...' : 'Submit Official Feedback'}
                      </button>
                    </form>
                  </div>
                  {/* History List */}
                  <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs">
                    <h3 className="text-lg font-extrabold text-[#091d64] mb-2">My Submission History</h3>
                    <p className="text-xs text-slate-400 mb-6">Track the status and responses to the topics you have previously submitted.</p>
                    <div className="space-y-3">
                      {myFeedback.map(f => (
                        <div key={f.id} className="p-4 border rounded-xl bg-slate-50/50 border-slate-100">
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="bg-blue-50 text-[#091d64] border border-blue-50 text-[10px] font-bold px-2 py-0.5 rounded-full inline-block">
                                {f.type}
                              </span>
                              {(((f as any).is_anonymous === true || (f as any).anonymous === true || f.submittedBy === 'Anonymous')) && (
                                <span className="ml-2 bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold px-2 py-0.5 rounded-full inline-block align-middle">
                                  Anonymous
                                </span>
                              )}
                              <h4 className="text-sm font-extrabold text-slate-800 mt-1.5">{f.title}</h4>
                            </div>
                            <span className="bg-amber-50 text-amber-700 text-[10px] font-bold px-2.5 py-0.5 rounded border border-amber-200">
                              {f.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 font-medium mt-2 leading-relaxed">{f.content}</p>
                          {f.response && (
                            <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/70 p-3">
                              <span className="block text-[9px] font-extrabold uppercase tracking-wider text-[#091d64]">SK Council Response</span>
                              <p className="mt-1 text-xs leading-relaxed text-slate-700">{f.response}</p>
                            </div>
                          )}
                          <span className="text-[9px] text-slate-400 block mt-2 font-mono">Logged on: {f.dateSubmitted}</span>
                        </div>
                      ))}
                      {myFeedback.length === 0 && (
                        <div className="text-center py-12 text-slate-400 text-xs">No feedback topics logged yet.</div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs">
                  <div className="mb-6">
                    <h3 className="font-sans font-bold text-slate-800 text-base">SK Legislative Resolution Assembly Polls</h3>
                    <p className="text-xs text-slate-400 mt-1">Review resolutions formulated by Sangguniang Kabataan and exercise your direct voting eligibility.</p>
                  </div>
                  {resolutionVoteNotice && (
                    <div role={resolutionVoteNotice.type === 'error' ? 'alert' : 'status'} className={`mb-4 rounded-lg px-3 py-2 text-xs font-semibold ${resolutionVoteNotice.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                      {resolutionVoteNotice.text}
                    </div>
                  )}
                  {pollsError && (
                    <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                      Polls could not be loaded: {pollsError}
                    </p>
                  )}
                  <div className="space-y-4">
                    {resolutions.length === 0 && !pollsError && (
                      <p className="py-8 text-center text-xs text-slate-400">No active polls are available for your barangay yet.</p>
                    )}
                    {resolutions.map(res => (
                      <div key={res.id} className="p-5 border border-slate-100 rounded-xl bg-white space-y-3 shadow-xs">
                        <div className="flex justify-between items-center border-b border-slate-50 pb-2">
                          <span className="text-[10px] font-mono font-bold text-[#091d64] px-2 py-0.5 rounded bg-blue-50 tracking-wider uppercase">{res.resolutionNumber}</span>
                          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-widest">Closes {res.validityPeriod.split(' - ')[1] || 'per poll schedule'}</span>
                        </div>
                        <h4 className="font-bold text-slate-800 text-sm mt-2 leading-snug">{res.title}</h4>
                        <p className="text-xs text-slate-500 leading-relaxed font-medium">{res.content}</p>
                        <div className="flex flex-wrap gap-2 justify-end pt-3">
                          {Boolean(res.userVote || (currentYouth.userId && res.votedUsers.includes(currentYouth.userId))) ? (
                            <span role="status" className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">
                              {res.userVote ? `You voted: ${res.userVote}` : 'You have already voted on this resolution.'}
                            </span>
                          ) : (
                            (Array.isArray(res.options) && res.options.length > 0 ? res.options : ['Support', 'Oppose']).map(option => (
                              <button
                                key={option}
                                disabled={votingResolutionId !== null}
                                onClick={() => handleResolutionVote(res.id, option)}
                                className={`px-4 py-2 rounded-lg font-bold text-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${option === 'Support' ? 'bg-emerald-500 hover:bg-emerald-600 text-white' : option === 'Oppose' ? 'bg-rose-500 hover:bg-rose-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
                              >
                                {votingResolutionId === res.id ? <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" /> : null}
                                {option}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {/* ==================== 7. ANNOUNCEMENTS VIEW ==================== */}
          {!isPendingProfileOnly && activeMenu === 'announcements' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs">
                <div className="mb-6">
                  <h3 className="font-sans font-bold text-slate-800 text-base">Official SK Bulletins & Advisories</h3>
                  <p className="text-xs text-slate-400 mt-1">Stay informed with direct advisories published by your Sangguniang Kabataan Council.</p>
                </div>
                
                <div className="space-y-4">
                  {announcements.filter(announcement => announcement.status === 'published').map(announcement => {
                    const announcementImageUrls = announcement.imageUrls?.length
                      ? announcement.imageUrls
                      : announcement.imageUrl ? [announcement.imageUrl] : [];
                    return (
                    <article key={announcement.id} className="rounded-xl border border-slate-100 bg-white p-5 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded border border-blue-100 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-blue-700">{announcement.category}</span>
                        <span className="text-[10px] font-semibold text-slate-400">{announcement.datePosted}</span>
                      </div>
                      <h4 className="mt-3 text-sm font-black leading-tight text-slate-900">{announcement.title}</h4>
                      {announcementImageUrls.length > 0 && (
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {announcementImageUrls.map((imageUrl, index) => (
                            <button
                              key={`${announcement.id}-image-${index}`}
                              type="button"
                              onClick={() => setZoomImage(imageUrl)}
                              className="overflow-hidden rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                              aria-label={`View image ${index + 1} for ${announcement.title}`}
                            >
                              <img
                                src={imageUrl}
                                alt={`Pubmat ${index + 1} for ${announcement.title}`}
                                className="h-56 w-full object-contain transition-opacity hover:opacity-90"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        {announcement.what && <p><strong className="text-slate-800">What:</strong> {announcement.what}</p>}
                        {announcement.where && <p><strong className="text-slate-800">Where:</strong> {announcement.where}</p>}
                        {announcement.when && <p><strong className="text-slate-800">When:</strong> {announcement.when}</p>}
                      </div>
                      <div className="mt-3 border-t border-slate-100 pt-3">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Body Content</p>
                        <p className="mt-1 whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600">{announcement.content}</p>
                      </div>
                      {announcement.hashtags && <p className="mt-3 border-t border-slate-100 pt-3 text-xs font-semibold text-blue-700">{announcement.hashtags}</p>}
                      <div className="mt-3 border-t border-slate-100 pt-3 text-[10px] font-bold text-slate-400">
                        Published by <span className="text-[#091d64]">{announcement.author}</span>
                        {announcement.barangay && <span> &middot; {announcement.barangay}</span>}
                      </div>
                    </article>
                    );
                  })}
                  {announcements.filter(announcement => announcement.status === 'published').length === 0 && (
                    <p className="py-8 text-center text-xs font-semibold text-slate-400">No published announcements for your Barangay yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
          {/* ==================== 8. SETTINGS VIEW ==================== */}
          {!isPendingProfileOnly && activeMenu === 'settings' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs text-left max-w-2xl">
                <h3 className="text-lg font-extrabold text-[#091d64] mb-2">KK Constituent System Settings</h3>
                <p className="text-xs text-slate-400 mb-6">Configure Sangguniang Kabataan profiling options, resident checks, and notifications under the KABISIG framework.</p>
                
                <div className="space-y-6">
                  {/* Profiling Compliance Group */}
                  <div className="p-4 border border-slate-100 rounded-xl bg-slate-50/50 space-y-4 text-xs font-semibold">
                    <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-green-600" />
                      Katipunan ng Kabataan Verification
                    </h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Demographic Zone</span>
                        <span className="text-slate-800 font-bold block">
                          {currentYouth.zone} (Verified {resolvedTenant?.name || 'Barangay'} Resident)
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Voter Registration State</span>
                        <select className="border border-slate-200 rounded p-1 text-xs bg-white mt-1 w-full font-bold">
                          <option>Registered SK Voter (Naga City)</option>
                          <option>Non-Registered</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  {/* Scholastic Settings */}
                  <div className="p-4 border border-slate-100 rounded-xl bg-slate-50/50 space-y-4 text-xs font-semibold">
                    <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-slate-900" />
                      Scholastic & Educational Status
                    </h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="text-slate-400 block mb-1 text-[10px] uppercase tracking-wider">Scholar State</span>
                        <select className="border border-slate-200 rounded p-1.5 text-xs bg-white w-full font-bold">
                          <option>Naga City SK Educational Aid Beneficiary</option>
                          <option>{youth.scholarStatus || "Non-Scholar"}</option>
                          <option>Working Student</option>
                        </select>
                      </div>
                      <div>
                        <span className="text-slate-400 block mb-1 text-[10px] uppercase tracking-wider">Educational Status</span>
                        <select className="border border-slate-200 rounded p-1.5 text-xs bg-white w-full font-bold">
                          <option>Tertiary (College)</option>
                          <option>Senior High School</option>
                          <option>Junior High School</option>
                          <option>Vocational</option>
                          <option>Out of School Youth (OSY)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  {/* Privacy & Notification Settings */}
                  <div className="p-4 border border-slate-100 rounded-xl bg-slate-50/50 space-y-3 text-xs font-semibold">
                    <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                      <Lock className="w-4 h-4 text-[#091d64]" />
                      Communication & Digital ID options
                    </h4>
                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                      <div>
                        <span className="text-slate-700 block">Show Public Accomplishments on Profile</span>
                        <span className="text-[10px] text-slate-400 font-medium">Allow other KK members to view your sports fest participation records</span>
                      </div>
                      <input type="checkbox" defaultChecked className="rounded text-[#091d64] focus:ring-[#091d64] w-4 h-4" />
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <div>
                        <span className="text-slate-700 block">Notify via Email on SK Resolutions</span>
                        <span className="text-[10px] text-slate-400 font-medium">Receive direct bulletins when new legislative votes are active</span>
                      </div>
                      <input type="checkbox" defaultChecked className="rounded text-[#091d64] focus:ring-[#091d64] w-4 h-4" />
                    </div>
                  </div>
                  {/* Save button */}
                  <div className="text-right">
                    <button 
                      onClick={() => setPopupMsg({ title: 'Configuration Saved', text: 'Youth profiling configuration successfully saved to KABISIG database!', type: 'success' })}
                      className="px-5 py-2.5 bg-[#091d64] text-white hover:bg-opacity-95 font-bold rounded-lg text-xs cursor-pointer"
                    >
                      Save Profiling Changes
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        {/* EDIT PROFILE MODAL DIALOG */}
        {isEditModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 text-left relative">
              
              <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-900 bg-amber-50 px-2.5 py-0.5 rounded border border-amber-200 uppercase tracking-wider">
                    DILG MC No. 2022-033 Annex 4
                  </span>
                  <h3 className="text-lg font-black text-[#091d64] mt-1">Update Youth Constituent Profile</h3>
                  <p className="text-xs text-slate-400">Self-service updates for personal information, contact details, and educational/employment status.</p>
                </div>
                <button 
                  onClick={() => { setIsEditModalOpen(false); setIsEditingProfile(false); }}
                  className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-slate-600 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {isEditingProfile && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 mb-6 shadow-sm">
                  <h4 className="text-sm font-bold text-rose-800 mb-1">One-Time Edit Warning</h4>
                  <p className="text-xs text-rose-700">Please review your details carefully. You can only edit your profile once after being demoted to a Youth Constituent. If you make a mistake, you will need to contact the SK Federation President to correct it.</p>
                </div>
              )}
              {isEditingProfile && (
              <form onSubmit={handleSaveProfile} className="space-y-6">
                {isProfileLocked && !isInDemotionCompletion && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                    <p className="text-xs text-amber-800">
                      <strong>Identity fields are locked</strong> after verification. Contact the SK Chairperson to request name or address corrections.
                    </p>
                  </div>
                )}
                {isInDemotionCompletion && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                    <p className="text-xs text-amber-800">
                      As a demoted SK Chairperson, please complete your personal information and upload a valid ID. This is a one-time step.
                    </p>
                  </div>
                )}
                {/* SECTION 1: PERSONAL INFORMATION */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase text-[#091d64] tracking-wider border-b border-slate-100 pb-1">
                    1. Personal Information
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">First Name <span className="text-rose-500">*</span></label>
                      <input 
                        type="text" 
                        value={editForm.first_name || ''} 
                        onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Last Name <span className="text-rose-500">*</span></label>
                      <input 
                        type="text" 
                        value={editForm.last_name || ''} 
                        onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Middle Name</label>
                      <input 
                        type="text" 
                        value={editForm.middle_name || ''} 
                        onChange={(e) => setEditForm({ ...editForm, middle_name: e.target.value })}
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Suffix</label>
                      <select 
                        value={editForm.suffix || ''} 
                        onChange={(e) => setEditForm({ ...editForm, suffix: e.target.value })}
                        disabled={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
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
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Sex</label>
                      <select 
                        value={editForm.sex || 'Male'} 
                        onChange={(e) => setEditForm({ ...editForm, sex: e.target.value as 'Male' | 'Female' })}
                        disabled={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Birthdate</label>
                      <input 
                        type="date" 
                        value={(editForm.birthdate || '').slice(0, 10)}
                        onChange={(e) => setEditForm({ ...editForm, birthdate: e.target.value })}
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Civil Status</label>
                      <select 
                        value={editForm.civilStatus || 'Single'} 
                        onChange={(e) => setEditForm({ ...editForm, civilStatus: e.target.value as YouthProfile['civilStatus'] })}
                        disabled={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      >
                        <option value="Single">Single</option>
                        <option value="Married">Married</option>
                        <option value="Single Parent">Single Parent</option>
                        <option value="Widowed">Widowed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Address (Street & Subdivision)</label>
                      <input 
                        type="text" 
                        value={editForm.address} 
                        onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Zone / Purok</label>
                      <input
                        type="text"
                        value={editForm.zone} 
                        onChange={(e) => setEditForm({ ...editForm, zone: e.target.value })}
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      />
                    </div>
                  </div>
                </div>
                {/* SECTION 1.5: IDENTITY VERIFICATION (Panel rec #12) */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase text-[#091d64] tracking-wider border-b border-slate-100 pb-1">
                    Identity Verification
                  </h4>
                  {verificationLoading && (
                    <div className="p-4 text-center text-slate-400 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading verification status...
                    </div>
                  )}
                  {!verificationLoading && verificationStatus && verificationStatus.verification_status && verificationStatus.verification_status !== 'not_submitted' && (
                    <div className={`p-3 rounded-xl border text-xs ${
                      verificationStatus.verification_status === 'verified' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
                      verificationStatus.verification_status === 'submitted' ? 'bg-blue-50 border-blue-200 text-blue-800' :
                      verificationStatus.verification_status === 'rejected' ? 'bg-rose-50 border-rose-200 text-rose-800' :
                      'bg-slate-50 border-slate-200 text-slate-700'
                    }`}>
                      <p className="font-black uppercase tracking-wider text-[10px] mb-1">
                        Status: {String(verificationStatus.verification_status).replace('_', ' ')}
                      </p>
                      {verificationStatus.id_type && <p>ID Type: <strong>{verificationStatus.id_type}</strong></p>}
                      {verificationStatus.id_number && <p>ID Number: <strong>{verificationStatus.id_number}</strong></p>}
                      {verificationStatus.verification_notes && (
                        <p className="mt-1 italic">Note: {verificationStatus.verification_notes}</p>
                      )}
                    </div>
                  )}
                  {!verificationLoading && (isDemotedChair || currentYouth.is_demoted === true || isAccountPending) && currentVerifStatus !== 'verified' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">ID Type <span className="text-rose-500">*</span></label>
                          <select
                            value={verificationForm.id_type}
                            onChange={(e) => setVerificationForm({ ...verificationForm, id_type: e.target.value })}
                            disabled={isProfileLocked}
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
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
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">ID Number <span className="text-rose-500">*</span></label>
                          <input
                            type="text"
                            value={verificationForm.id_number}
                            disabled={isProfileLocked || ['submitted','verified'].includes(String(verificationStatus?.verification_status || '').toLowerCase())}
                            readOnly={isProfileLocked}
                            onChange={(e) => setVerificationForm({ ...verificationForm, id_number: e.target.value })}
                            placeholder="e.g. 2024-12345"
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Upload Front of ID <span className="text-rose-500">*</span> <span className="text-slate-400 font-normal">(JPG / PNG / WEBP, &le; 3 MB)</span></label>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleVerificationFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
                          disabled={isProfileLocked || ['submitted','verified'].includes(String(verificationStatus?.verification_status || '').toLowerCase())}
                          readOnly={isProfileLocked}
                          className="w-full text-xs file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#091d64] file:text-white hover:file:bg-[#102a83] file:cursor-pointer"
                        />
                        {verificationForm.file && (
                          <p className="mt-1 text-[10px] text-slate-500">
                            Selected: <strong>{verificationForm.file.name}</strong> ({(verificationForm.file.size / 1024).toFixed(0)} KB)
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Upload Back of ID <span className="text-rose-500">*</span> <span className="text-slate-400 font-normal">(JPG / PNG / WEBP, &le; 3 MB)</span></label>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleVerificationFile(e.target.files && e.target.files[0] ? e.target.files[0] : null, 'back')}
                          disabled={isProfileLocked || ['submitted','verified'].includes(String(verificationStatus?.verification_status || '').toLowerCase())}
                          readOnly={isProfileLocked}
                          className="w-full text-xs file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#091d64] file:text-white hover:file:bg-[#102a83] file:cursor-pointer"
                        />
                        {verificationForm.backFile && (
                          <p className="mt-1 text-[10px] text-slate-500">
                            Selected: <strong>{verificationForm.backFile.name}</strong> ({(verificationForm.backFile.size / 1024).toFixed(0)} KB)
                          </p>
                        )}
                      </div>
                      {verificationNotice && (
                        <div className={`p-3 rounded-xl text-xs border ${
                          verificationNotice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}>
                          {verificationNotice.text}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleVerificationSubmit}
                        disabled={isSubmittingVerification || ['submitted','verified'].includes(String(verificationStatus?.verification_status || '').toLowerCase())}
                        className="w-full py-3 bg-[#091d64] hover:bg-[#102a83] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {isSubmittingVerification ? <><Loader2 className="w-4 h-4 animate-spin" /> Uploading...</> : <><Upload className="w-4 h-4" /> {String(verificationStatus?.verification_status || "").toLowerCase() === "submitted" ? "Under Review" : "Submit for Verification"}</>}
                      </button>
                    </>
                  )}
                  {!verificationLoading && verificationStatus && verificationStatus.verification_status === 'verified' && (
                    <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4" /> Your identity has been verified.
                    </div>
                  )}
                </div>
                {/* SECTION 2: CONTACT DETAILS & EMERGENCY CONTACT */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase text-[#091d64] tracking-wider border-b border-slate-100 pb-1">
                    2. Contact Details & Guardian Info
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Mobile / Phone Number</label>
                      <input 
                        type="tel"
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        value={editForm.mobile} 
                        onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
                        onBlur={() => setContactFieldsTouched((previous) => ({ ...previous, mobile: true }))}
                        onInvalid={() => setContactFieldsTouched((previous) => ({ ...previous, mobile: true }))}
                        maxLength={11}
                        minLength={11}
                        pattern={"^09\\d{9}$"}
                        className={`w-full border rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64] ${contactFieldsTouched.mobile && !/^09\d{9}$/.test(editForm.mobile.trim()) ? 'border-rose-400' : 'border-slate-200'}`}
                        required
                      />
                      {contactFieldsTouched.mobile && !/^09\d{9}$/.test(editForm.mobile.trim()) && (
                        <p role="alert" className="mt-1 text-[11px] font-semibold text-rose-600">Enter an 11-digit number starting with 09.</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Email Address</label>
                      <input 
                        type="email" 
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        value={editForm.email} 
                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Parent / Guardian Name</label>
                      <input 
                        type="text" 
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        value={editForm.guardianName} 
                        onChange={(e) => setEditForm({ ...editForm, guardianName: e.target.value })}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Parent / Guardian Contact No.</label>
                      <input 
                        type="tel"
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        value={editForm.guardianContact} 
                        onChange={(e) => setEditForm({ ...editForm, guardianContact: e.target.value })}
                        onBlur={() => setContactFieldsTouched((previous) => ({ ...previous, guardianContact: true }))}
                        onInvalid={() => setContactFieldsTouched((previous) => ({ ...previous, guardianContact: true }))}
                        maxLength={11}
                        minLength={11}
                        pattern={"^09\\d{9}$"}
                        className={`w-full border rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64] ${contactFieldsTouched.guardianContact && !/^09\d{9}$/.test(editForm.guardianContact.trim()) ? 'border-rose-400' : 'border-slate-200'}`}
                        required
                      />
                      {contactFieldsTouched.guardianContact && !/^09\d{9}$/.test(editForm.guardianContact.trim()) && (
                        <p role="alert" className="mt-1 text-[11px] font-semibold text-rose-600">Enter an 11-digit number starting with 09.</p>
                      )}
                    </div>
                  </div>
                </div>
                {/* SECTION 3: EDUCATIONAL & EMPLOYMENT STATUS */}
                <div className="space-y-4">
                  <h4 className="text-xs font-black uppercase text-[#091d64] tracking-wider border-b border-slate-100 pb-1">
                    3. Educational & Employment Status
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Educational Level</label>
                      <select 
                        disabled={isProfileLocked}
                        value={editForm.educationalLevel} 
                        onChange={(e) => setEditForm({ ...editForm, educationalLevel: e.target.value as any })}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      >
                        <option value="Elementary">Elementary</option>
                        <option value="High School">High School (Junior/Senior)</option>
                        <option value="College">College</option>
                        <option value="Vocational">Vocational / Tech-Voc</option>
                        <option value="Post-Graduate">Post-Graduate</option>
                        <option value="Out of School Youth">Out of School Youth</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">School / Institution</label>
                      <input 
                        type="text" 
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        value={editForm.school || ''} 
                        onChange={(e) => setEditForm({ ...editForm, school: e.target.value })}
                        placeholder="e.g. Ateneo de Naga University"
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Course / Degree Program</label>
                      <input 
                        type="text" 
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        value={editForm.course || ''} 
                        onChange={(e) => setEditForm({ ...editForm, course: e.target.value })}
                        placeholder="e.g. BS Information Technology"
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Year Level</label>
                      <input
                        type="text"
                        disabled={isProfileLocked}
                        readOnly={isProfileLocked}
                        value={editForm.year || ''}
                        onChange={(e) => setEditForm({ ...editForm, year: e.target.value })}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Employment Status</label>
                      <select 
                        disabled={isProfileLocked}
                        value={editForm.employmentStatus || 'Student'} 
                        onChange={(e) => setEditForm({ ...editForm, employmentStatus: e.target.value as YouthProfile['employmentStatus'] })}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      >
                        <option value="Student">Student</option>
                        <option value="Employed">Employed</option>
                        <option value="Unemployed">Unemployed</option>
                        <option value="Self-Employed">Self-Employed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Scholarship Status</label>
                      <select 
                        disabled={isProfileLocked}
                        value={editForm.scholarStatus} 
                        onChange={(e) => setEditForm({
                          ...editForm,
                          scholarStatus: e.target.value as 'Scholar' | 'Non-Scholar',
                          scholarshipSource: e.target.value === 'Scholar' ? editForm.scholarshipSource : '',
                          scholarshipSourceDetail: e.target.value === 'Scholar' && editForm.scholarshipSource === 'Other' ? editForm.scholarshipSourceDetail : '',
                        })}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                      >
                        <option value="Non-Scholar">Non-Scholar</option>
                        <option value="Scholar">Scholar / Grantee</option>
                      </select>
                    </div>
                    {editForm.scholarStatus === 'Scholar' && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Scholarship Source</label>
                        <select
                          disabled={isProfileLocked}
                          value={editForm.scholarshipSource || ''}
                          onChange={(e) => setEditForm({
                            ...editForm,
                            scholarshipSource: e.target.value,
                            scholarshipSourceDetail: e.target.value === 'Other' ? editForm.scholarshipSourceDetail : '',
                          })}
                          className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        >
                          <option value="">Select Scholarship Source</option>
                          <option value="Government">Government (DOST, CHED, CMO, etc.)</option>
                          <option value="Private">Private (Corporate, Foundation)</option>
                          <option value="Academic">Academic (University-funded)</option>
                          <option value="NGO">NGO / Civic Organization</option>
                          <option value="Other">Other (specify below)</option>
                        </select>
                        {editForm.scholarshipSource === 'Other' && (
                          <input
                            type="text"
                            placeholder="e.g., Barangay-funded sports scholarship"
                            disabled={isProfileLocked}
                            readOnly={isProfileLocked}
                            value={editForm.scholarshipSourceDetail || ''}
                            onChange={(e) => setEditForm({ ...editForm, scholarshipSourceDetail: e.target.value })}
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64] mt-2"
                            required
                          />
                        )}
                      </div>
                    )}
                    {editForm.scholarStatus === 'Scholar' && (
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Scholarship Grant Type / Name</label>
                        <input 
                          type="text" 
                          disabled={isProfileLocked}
                          readOnly={isProfileLocked}
                          value={editForm.scholarshipType || ''} 
                          onChange={(e) => setEditForm({ ...editForm, scholarshipType: e.target.value })}
                          placeholder="e.g. Naga City Educational Assistance Program"
                          className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        />
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Youth Sector</label>
                      <select 
                        value={editForm.youthSector || (editForm as YouthProfile & { youth_sector?: string }).youth_sector || ''}
                        onChange={(e) => {
                          const youthSector = e.currentTarget.value as YouthProfile['youthSector'];
                          setEditForm((previous) => ({ ...previous, youthSector }));
                        }}
                        disabled={isProfileLocked}
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        required
                      >
                        <option value="">Select Youth Sector</option>
                        {YOUTH_SECTOR_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={editForm.is_registered_voter === true}
                        disabled={isProfileLocked}
                        onChange={(e) => setEditForm({ ...editForm, is_registered_voter: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 text-[#091d64] focus:ring-[#091d64]"
                      />
                      Registered Voter
                    </label>
                  </div>
                </div>
                {/* FORM BUTTONS */}
                <div className="flex gap-3 justify-end pt-4 border-t border-slate-100">
                  <button 
                    type="button" 
                    onClick={() => { setIsEditModalOpen(false); setIsEditingProfile(false); }}
                    className="px-5 py-2.5 border border-slate-200 hover:bg-slate-50 text-slate-600 font-bold rounded-xl text-xs transition-colors cursor-pointer"
                  >
                    {isProfileLocked ? 'Close' : 'Cancel'}
                  </button>
                  <button 
                    type="submit" 
                    disabled={isSavingProfile || isProfileLocked}
                    className="px-6 py-2.5 bg-[#091d64] hover:bg-[#122878] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xs transition-colors shadow-md cursor-pointer flex items-center gap-2"
                  >
                    {isSavingProfile ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>Saving to Database...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Save Profile Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
              )}
            </div>
          </div>
        )}
        {/* FOOTER */}
        <footer className="h-12 border-t border-slate-100 bg-white flex items-center justify-center text-[11px] text-slate-400 font-sans tracking-wide flex-shrink-0">
          &copy; {new Date().getFullYear()} SK Federation Naga City. All rights reserved.
        </footer>
      </div>
      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-2 py-1.5 flex justify-around items-center z-40 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        {!isPendingProfileOnly && <button
          onClick={() => setActiveMenu('dashboard')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all cursor-pointer ${
            activeMenu === 'dashboard' ? 'text-[#091d64] font-extrabold bg-blue-50/80' : 'text-slate-400 font-medium hover:text-slate-600'
          }`}
        >
          <LayoutDashboard className={`w-5 h-5 ${activeMenu === 'dashboard' ? 'text-[#091d64] scale-110' : 'text-slate-400'} transition-transform`} />
          <span className="text-[10px] mt-0.5 tracking-tight font-sans">Home</span>
        </button>}
        {!isPendingProfileOnly && <button
              onClick={() => setActiveMenu('programs')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all cursor-pointer ${
            isVerificationPending ? 'opacity-50 cursor-not-allowed' : activeMenu === 'programs' || activeMenu === 'registrations' ? 'text-[#091d64] font-extrabold bg-blue-50/80' : 'text-slate-400 font-medium hover:text-slate-600'
          }`}
        >
          <ClipboardList className={`w-5 h-5 ${activeMenu === 'programs' || activeMenu === 'registrations' ? 'text-[#091d64] scale-110' : 'text-slate-400'} transition-transform`} />
          <span className="text-[10px] mt-0.5 tracking-tight font-sans">Programs</span>
        </button>}
        {!isPendingProfileOnly && <button
              onClick={() => setActiveMenu('directory')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all cursor-pointer ${
            isVerificationPending ? 'opacity-50 cursor-not-allowed' : activeMenu === 'directory' ? 'text-[#091d64] font-extrabold bg-blue-50/80' : 'text-slate-400 font-medium hover:text-slate-600'
          }`}
        >
          <Users className={`w-5 h-5 ${activeMenu === 'directory' ? 'text-[#091d64] scale-110' : 'text-slate-400'} transition-transform`} />
          <span className="text-[10px] mt-0.5 tracking-tight font-sans">Roster</span>
        </button>}
        {!isPendingProfileOnly && <button
              onClick={() => setActiveMenu('feedback')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all cursor-pointer ${
            isVerificationPending ? 'opacity-50 cursor-not-allowed' : activeMenu === 'feedback' || activeMenu === 'resolutions' ? 'text-[#091d64] font-extrabold bg-blue-50/80' : 'text-slate-400 font-medium hover:text-slate-600'
          }`}
        >
          <HeartHandshake className={`w-5 h-5 ${activeMenu === 'feedback' || activeMenu === 'resolutions' ? 'text-[#091d64] scale-110' : 'text-slate-400'} transition-transform`} />
          <span className="text-[10px] mt-0.5 tracking-tight font-sans">Civic Desk</span>
        </button>}
        <button
              onClick={() => setActiveMenu('profile')}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all cursor-pointer ${
            activeMenu === 'profile' ? 'text-[#091d64] font-extrabold bg-blue-50/80' : 'text-slate-400 font-medium hover:text-slate-600'
          }`}
        >
          <User className={`w-5 h-5 ${activeMenu === 'profile' ? 'text-[#091d64] scale-110' : 'text-slate-400'} transition-transform`} />
          <span className="text-[10px] mt-0.5 tracking-tight font-sans">My ID</span>
        </button>
      </div>
          {/* VERIFICATION UPLOAD MODAL */}
      {showVerifyModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 z-[9999] overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto p-6 space-y-5 relative">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-800 text-lg">Identity Verification</h3>
              <button onClick={() => setShowVerifyModal(false)} className="text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full p-1 transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            
            <div className="space-y-4 text-sm">
              <div>
                <label className="block font-bold text-slate-700 mb-1">ID Type <span className="text-red-500">*</span></label>
                <select value={idType} onChange={e => setIdType(e.target.value)} className="w-full border border-slate-300 rounded-lg p-2.5 focus:ring-2 focus:ring-[#091d64] outline-none">
                  <option value="PhilSys National ID">PhilSys National ID</option>
                  <option value="Student ID">Student ID</option>
                  <option value="Barangay Certificate">Barangay Certificate</option>
                  <option value="Driver's License">Driver's License</option>
                  <option value="Passport">Passport</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              
              <div>
                <label className="block font-bold text-slate-700 mb-1">ID Number <span className="text-red-500">*</span></label>
                <input type="text" value={idNumber} onChange={e => setIdNumber(e.target.value)} placeholder="Enter ID Number" className="w-full border border-slate-300 rounded-lg p-2.5 focus:ring-2 focus:ring-[#091d64] outline-none" />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Front Image (Required)</label>
                <label className="flex items-center justify-center w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 border-2 border-dashed border-slate-300 rounded-lg cursor-pointer transition-colors">
                  <span className="text-xs font-bold text-slate-600 truncate max-w-[200px]">
                    {frontFile ? frontFile.name : '\uD83D\uDCC1 Choose Front Image'}
                  </span>
                  <input type="file" accept="image/*" className="hidden" onChange={e => setFrontFile(e.target.files?.[0] || null)} />
                </label>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Back Image (Optional)</label>
                <label className="flex items-center justify-center w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 border-2 border-dashed border-slate-300 rounded-lg cursor-pointer transition-colors">
                  <span className="text-xs font-bold text-slate-600 truncate max-w-[200px]">
                    {backFile ? backFile.name : '\uD83D\uDCC1 Choose Back Image'}
                  </span>
                  <input type="file" accept="image/*" className="hidden" onChange={e => setBackFile(e.target.files?.[0] || null)} />
                </label>
              </div>
            </div>

            <button 
              onClick={handleIdUpload} 
              disabled={uploadingId}
              className="w-full py-3 bg-[#091d64] hover:bg-[#0a2578] text-white font-bold rounded-xl text-sm transition-colors disabled:opacity-50 mt-2 shadow-md"
            >
              {uploadingId ? 'Uploading...' : 'Submit ID for Verification'}
            </button>
          </div>
        </div>
      )}

      {showEditWarning && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto p-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-center w-14 h-14 rounded-full bg-amber-100 text-slate-900 mx-auto mb-4">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-black text-center text-slate-800 mb-2">One-Time Edit Warning</h3>
            <p className="text-sm text-center text-slate-600 mb-6 leading-relaxed">
              You can only edit your profile <strong className="text-slate-800">ONCE</strong>. If you make a mistake, you will need to contact the SK Federation President to correct it.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowEditWarning(false)}
                className="flex-1 py-2.5 border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowEditWarning(false);
                  setEditForm(ensureSplitName(currentYouth));
                  setContactFieldsTouched({ mobile: false, guardianContact: false });
                  setIsEditingProfile(true);
                  setIsEditModalOpen(true);
                }}
                className="flex-1 py-2.5 bg-[#091d64] hover:bg-[#0a2578] rounded-xl text-xs font-bold text-white transition-colors cursor-pointer"
              >
                Proceed to Edit
              </button>
            </div>
          </div>
        </div>
      )}

      {cropImage && (
        <ImageCropModal
          imageSrc={cropImage}
          aspect={1}
          outputSize={500}
          onComplete={handleCropConfirm}
          onCancel={() => setCropImage(null)}
        />
      )}

      {zoomImage && (
        <div 
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-4 animate-in fade-in duration-200 cursor-zoom-out"
          onClick={() => setZoomImage(null)}
        >
          <img 
            src={zoomImage} 
            alt="Zoomed Announcement" 
            className="max-w-full max-h-[95vh] object-contain rounded-lg shadow-2xl"
          />
          <button className="absolute top-4 right-4 text-white bg-white/20 hover:bg-white/40 p-2 rounded-full transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      )}
      {viewingParticipantsProgram && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto p-6">
            <div className="bg-[#091d64] p-4 text-white flex justify-between items-center">
              <div>
                <h3 className="font-bold text-sm">Program Participants</h3>
                <p className="text-[10px] text-blue-200 mt-0.5">{viewingParticipantsProgram.title}</p>
              </div>
              <button type="button" onClick={() => setViewingParticipantsProgram(null)} className="p-1 hover:bg-white/20 rounded-lg cursor-pointer" aria-label="Close participants">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto">
              {loadingParticipants ? (
                <p className="text-center text-xs text-slate-500 py-6">Loading...</p>
              ) : participantsError ? (
                <p className="text-center text-xs text-rose-700 py-6">{participantsError}</p>
              ) : programParticipants.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-6">No participants yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">Participant</th>
                      <th className="px-3 py-2">Zone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {programParticipants.map((participant, index) => (
                      <tr key={`${participant.full_name}-${participant.zone}-${index}`}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-3">
                            <ProfileAvatar
                              name={participant.full_name}
                              src={participant.avatar_url || undefined}
                              alt={participant.full_name}
                              className="w-8 h-8 rounded-full"
                            />
                            <span className="font-bold text-slate-800">{participant.full_name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-500">{participant.zone || 'N/A'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
      {popupMsg && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl">
            <div className={`w-12 h-12 rounded-full mx-auto flex items-center justify-center mb-4 ${popupMsg.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'}`}>
              {popupMsg.type === 'success' ? '\u2713' : '!'}
            </div>
            <h3 className="text-lg font-bold text-slate-800">{popupMsg.title}</h3>
            <p className="text-sm text-slate-600 mb-6">{popupMsg.text}</p>
            <button onClick={() => setPopupMsg(null)} className="w-full py-2 bg-[#091d64] text-white rounded-lg font-bold">Okay, I understand</button>
          </div>
        </div>
      )}
      {showSpamSuspensionModal && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/75 p-4" role="alertdialog" aria-modal="true" aria-labelledby="spam-suspension-title">
          <div className="w-full max-w-lg rounded-2xl border-4 border-rose-600 bg-white p-8 text-center shadow-2xl">
            <ShieldAlert className="mx-auto mb-4 h-16 w-16 text-rose-600" aria-hidden="true" />
            <h2 id="spam-suspension-title" className="mb-3 text-2xl font-black text-rose-700">Account Suspended</h2>
            <p className="mb-7 text-lg font-semibold leading-relaxed text-slate-800">
              Your account has been suspended for violating community guidelines (Spam).
            </p>
            <button
              type="button"
              onClick={() => {
                setShowSpamSuspensionModal(false);
                onLogout();
              }}
              className="w-full rounded-xl bg-rose-700 px-5 py-3 text-base font-bold text-white hover:bg-rose-800"
            >
              Return to Login
            </button>
          </div>
        </div>
      )}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[99999] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <img
            src={lightboxImg}
            alt="Program preview"
            className="max-w-full max-h-[90vh] object-contain rounded-lg"
          />
        </div>
      )}
      <PopupDialog notice={confirmMsg} onClose={() => setConfirmMsg(null)} />
</div>
  );
}
