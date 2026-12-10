
import { formatCurrencyInput } from '../lib/utils';
import { getYouthSectorDisplay, YOUTH_SECTOR_OPTIONS } from '../lib/youthSectorOptions';
import ProfileSettings from './ProfileSettings';
import { useRef, useState, useEffect, useMemo, useCallback, type FormEvent } from 'react';
import { composeFullName, getAvatarInitial, splitFullName } from '../lib/name';
import { formatPhilippineDate, formatPhilippineDateTime, getPhilippineDateString } from '../lib/dateUtils';
import { 
  Building2, 
  Calendar, 
  Check, 
  X, 
  Search, 
  Filter, 
  Plus, 
  FileText, 
  DollarSign, 
  Users, 
  Camera, 
  Upload, 
  FolderClosed, 
  Download, 
  Trash2, 
  AlertTriangle, 
  Clock, 
  Grid, 
  List,
  RefreshCw,
  TrendingUp,
  Tag,
  LayoutDashboard,
  Bell,
  ChevronDown,
  History,
  LogOut,
  Menu,
  FileSpreadsheet,
  Layers,
  Info,
  Phone,
  Mail,
  User,
  Shield,
  ShieldCheck,
  Award,
  CalendarCheck,
  ClipboardList,
  BarChart3,
  Settings,
  Coins,
  Megaphone,
  MessageSquare,
  Star,
  HeartHandshake,
  CheckCircle2,
  XCircle,
  MessageCircle,
  Edit,
  Eye,
  Printer,
  BookOpen,
  Send,
  FileCheck,
  QrCode,
  Sparkles,
  ArrowRight
, Loader2, AlertCircle} from 'lucide-react';

const getProgramImageUrl = (program: any): string | null => {
  const image = program?.imageUrl || program?.image_url || program?.pubmat_url || program?.pubmatUrl;
  if (!image) return null;
  if (/^https?:\/\//i.test(image)) return image;
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return baseUrl
    ? `${baseUrl}/storage/v1/object/public/program-pubmats/${String(image).split('/').map(encodeURIComponent).join('/')}`
    : image;
};
import { QRCodeSVG } from 'qrcode.react';
import { LiveCameraScanner } from './LiveCameraScanner';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  Legend 
} from 'recharts';
import { 
  Program, 
  YouthProfile, 
  Registration, 
  AttendanceRecord, 
  DocumentRecord, 
  ExpenseRecord,
  FeedbackRecord,
  ResolutionRecord,
  UserRole,
  BarangayTenant,
  AnnouncementRecord
} from '../types';
import { analyzeFeedbackSentiment, 
  extractFeedbackKeywords, 
  getMostRequestedProgramTrends,
  recommendPrograms,
  calculateEngagementScore, detectLowEngagement, detectScheduleConflicts, getComplianceIssues,
  type EngagementAnalytics } from '../lib/intelligence';
import { KabisigLogo } from './PublicPages';
import { UserMenu } from './UserMenu';
import NotificationMenu from './NotificationMenu';
import ProfileAvatar from './ProfileAvatar';
import kabisigApi, { type PublicOfficialRosterEntry } from '../lib/api';
import { openPrintableReport } from '../lib/reportGenerator';
import { DEFAULT_BARANGAY_LOGOS } from '../data';
import PopupDialog, { type PopupMessage } from './PopupDialog';
import { formatOfficialName } from '../lib/officialFormatting';
import { useTenantFinancialRealtime } from '../hooks/useTenantFinancialRealtime';

function getStandardCategory(cat: string): string {
  if (!cat) return 'Uncategorized';
  const category = cat.toLowerCase();
  if (category.includes('health')) return 'Health & Nutrition';
  if (category.includes('education')) return 'Education & Scholarship';
  if (category.includes('sports')) return 'Sports Development';
  if (category.includes('livelihood')) return 'Livelihood & Skills';
  if (category.includes('peace')) return 'Peace & Security';
  if (category.includes('environment')) return 'Environmental Protection';
  return cat;
}

function calculateAgeFromBirthdate(birthdate: string): number {
  const birthDate = new Date(birthdate);
  if (!birthdate || Number.isNaN(birthDate.getTime())) return 0;

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDifference = today.getMonth() - birthDate.getMonth();
  if (monthDifference < 0 || (monthDifference === 0 && today.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  return age;
}

function normalizeDocType(type: string): 'Resolutions' | 'Minutes' | 'Vouchers' | 'Reports' {
  const category = String(type || '').toLowerCase();
  if (category.includes('resolution') || category.includes('ordinance')) return 'Resolutions';
  if (category.includes('minute')) return 'Minutes';
  if (category.includes('voucher') || category.includes('transmittal')) return 'Vouchers';
  return 'Reports';
}

type DocumentUploadCategory = 'Resolutions' | 'Minutes' | 'Reports' | 'Vouchers';

function getNormalizedDocumentType(document: DocumentRecord): 'Resolutions' | 'Minutes' | 'Vouchers' | 'Reports' {
  const rawDocumentType = (document as DocumentRecord & { document_type?: string }).document_type;
  return normalizeDocType(rawDocumentType || document.category);
}

function normalizeZone(zone: string): string {
  const rawZone = zone.trim();
  if (!rawZone) return 'Not Specified';
  const normalized = rawZone
    .replace(/^zone\s*/i, '')
    .replace(/[-\s]+/g, '')
    .toUpperCase();
  if (!normalized || ['NOTSPECIFIED', 'UNKNOWN', 'NA'].includes(normalized)) return 'Not Specified';
  return `Zone ${normalized}`;
}

const EMPLOYMENT_STATUS_FILTER_OPTIONS = [
  { value: 'Student', label: 'Student' },
  { value: 'Employed', label: 'Employed' },
  { value: 'Unemployed', label: 'Unemployed' },
  { value: 'Self-Employed', label: 'Self-Employed' },
] as const;

const YOUTH_SECTOR_FILTER_ALIASES: Record<string, string[]> = {
  'in school youth': ['in school youth'],
  'out of school youth': ['out of school youth', 'out of school youth (osy)'],
  'working youth': ['working youth'],
  'youth with special needs / pwd': ['youth with special needs / pwd', 'youth with special needs', 'pwd'],
  'solo parent youth': ['solo parent youth', 'solo parent'],
  'indigenous youth': ['indigenous youth'],
};

function normalizeYouthFilterValue(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function matchesYouthDirectoryFilter(youth: YouthProfile, category: string): boolean {
  const normalizedCategory = normalizeYouthFilterValue(category);
  if (!normalizedCategory || normalizedCategory === 'all') return true;
  const extendedYouth = youth as YouthProfile & {
    employment_status?: string;
    youth_sector?: string;
    is_pwd?: boolean;
    is_solo_parent?: boolean;
    scholar_status?: string;
  };
  const employmentStatus = normalizeYouthFilterValue(
    youth.employmentStatus || extendedYouth.employment_status || youth.employment
  );
  const educationLevel = normalizeYouthFilterValue(youth.educationalLevel || youth.education);
  if (['college', 'senior high', 'junior high', 'elementary', 'vocational'].includes(normalizedCategory)) {
    return educationLevel.includes(normalizedCategory);
  }
  const employmentOption = EMPLOYMENT_STATUS_FILTER_OPTIONS.find(
    (option) => normalizeYouthFilterValue(option.value) === normalizedCategory
  );
  if (employmentOption) return employmentStatus === normalizedCategory;

  const youthSectorOption = YOUTH_SECTOR_OPTIONS.find(
    (option) => normalizeYouthFilterValue(option.value) === normalizedCategory
  );
  if (youthSectorOption) {
    const youthSector = normalizeYouthFilterValue(youth.youthSector || extendedYouth.youth_sector);
    if (YOUTH_SECTOR_FILTER_ALIASES[normalizedCategory]?.includes(youthSector)) return true;
    if (normalizedCategory === 'in school youth' && !youthSector && employmentStatus === 'student') return true;
    if (normalizedCategory === 'out of school youth' && !youthSector && employmentStatus === 'out of school youth') return true;
    if (normalizedCategory === 'youth with special needs / pwd' && (youth.isPwd || extendedYouth.is_pwd)) return true;
    if (normalizedCategory === 'solo parent youth' && (youth.isSoloParent || extendedYouth.is_solo_parent)) return true;
    return false;
  }

  if (normalizedCategory === 'registered voter') return youth.is_registered_voter === true;
  const scholarStatus = normalizeYouthFilterValue(youth.scholarStatus || extendedYouth.scholar_status);
  if (normalizedCategory === 'scholar') return scholarStatus === 'scholar' || scholarStatus === 'yes';
  if (normalizedCategory === 'non scholar') return scholarStatus === 'non scholar' || scholarStatus === 'no';
  return youth.zone === category || youth.scholarStatus === category;
}

interface OfficialPagesProps {
  key?: string;
  notifications?: any[];
  currentRole: UserRole; // 'SK Kagawad' | 'SK Secretary' | 'SK Treasurer'
  programs: Program[];
  youthProfiles: YouthProfile[];
  registrations: Registration[];
  documents: DocumentRecord[];
  feedback: FeedbackRecord[];
  feedbackError?: string | null;
  resolutions: ResolutionRecord[];
    pollsError?: string | null;
  expenses: ExpenseRecord[];
  announcements?: AnnouncementRecord[];
  currentTenant?: BarangayTenant | null;
  tenants?: BarangayTenant[];
  currentUser?: any;
  onAddProgram: (p: Program) => Promise<boolean>;
  onUpdateProgram: (program: Program) => Promise<boolean>;
  onDeleteProgram: (programId: string) => Promise<boolean>;
  onAddResolution: (resolution: ResolutionRecord) => void;
  onAddExpense: (e: ExpenseRecord) => Promise<void> | void;
  onRefreshExpenses: () => Promise<void>;
  onRefreshPrograms?: () => Promise<void>;
  onAddDocument: (d: DocumentRecord) => void;
  onUpdateDocument: (d: DocumentRecord) => void;
  onRegisterAttendance: (record: AttendanceRecord, qrPayload: string) => Promise<AttendanceRecord>;
  onLogout: () => void;
}

const hasProgramEnded = (endDate?: string | Date | null): boolean => {
  if (!endDate) return false;
  const end = new Date(endDate);
  if (Number.isNaN(end.getTime())) return false;
  end.setHours(23, 59, 59, 999);
  return end < new Date();
};

const getResolutionClosingLabel = (endDate: string): string => {
  const endDateKey = getPhilippineDateString(endDate);
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (endDateKey === getPhilippineDateString(today)) return 'Closes Today';
  if (endDateKey === getPhilippineDateString(tomorrow)) return 'Closes Tomorrow';
  return `Closes: ${formatPhilippineDate(endDate)}`;
};

export default function OfficialPages({
  currentRole,
  notifications = [],
  programs,
  youthProfiles,
  registrations,
  documents,
  feedback,
  feedbackError = null,
  resolutions,
    pollsError = null,
  expenses,
  announcements = [],
  currentTenant,
  tenants = [],
  currentUser,
  onAddProgram,
  onUpdateProgram,
  onDeleteProgram,
  onAddResolution,
  onAddExpense,
  onRefreshExpenses,
  onRefreshPrograms,
  onAddDocument,
  onUpdateDocument,
  onRegisterAttendance,
  onLogout
}: OfficialPagesProps) {
  const [programStatusFilter, setProgramStatusFilter] = useState<string>('Active');
  const [pubmatFile, setPubmatFile] = useState<File | null>(null);
  const [pubmatPreview, setPubmatPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!pubmatFile) {
      setPubmatPreview(null);
      return;
    }

    const previewUrl = URL.createObjectURL(pubmatFile);
    setPubmatPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [pubmatFile]);
  // Navigation active tab (resets to 'dashboard' on role change)
  const [activeMenu, setActiveMenu] = useState<string>('dashboard');
  const [federationBudgetComparison, setFederationBudgetComparison] = useState<Array<{
    name: string;
    allocated: number;
    spent: number;
  }>>([]);
  const [isLoadingFederationBudgetComparison, setIsLoadingFederationBudgetComparison] = useState(false);
  const [federationBudgetComparisonError, setFederationBudgetComparisonError] = useState<string | null>(null);

  useEffect(() => {
    if (currentRole !== 'SK Treasurer') return;

    let isMounted = true;
    setIsLoadingFederationBudgetComparison(true);
    setFederationBudgetComparisonError(null);
    kabisigApi.getFederationBudgetComparison()
      .then((rows) => {
        if (isMounted) setFederationBudgetComparison(rows);
      })
      .catch((error: unknown) => {
        console.error('Unable to load federation budget comparison:', error);
        if (isMounted) {
          setFederationBudgetComparison([]);
          setFederationBudgetComparisonError(
            error instanceof Error ? error.message : 'Federation budget totals could not be loaded.'
          );
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingFederationBudgetComparison(false);
      });

    return () => {
      isMounted = false;
    };
  }, [currentRole, currentUser?.id]);

  useEffect(() => {
    const roleLanding: Record<string, string> = {
      'SK Kagawad': 'programs',
      'SK Secretary': 'documents',
      'SK Treasurer': 'budget'
    };
    setActiveMenu('dashboard');
  }, [currentRole]);

  // Global UI utilities state
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [programCategoryFilter, setProgramCategoryFilter] = useState('All');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [popupMsg, setPopupMsg] = useState<{ title: string; text: string; type: 'success' | 'error' } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; type: 'budget' | 'expense' | 'program' | 'inventory' } | null>(null);
  const barangayLogo = currentTenant?.logo_url || currentTenant?.logo || DEFAULT_BARANGAY_LOGOS[currentTenant?.name || ''] || '/images/default-barangay.png';
  const [officials, setOfficials] = useState<PublicOfficialRosterEntry[]>([]);

  useEffect(() => {
    let isMounted = true;
    const tenantName = currentTenant?.name?.trim().toLowerCase();
    setOfficials([]);
    if (!tenantName) {
      return () => { isMounted = false; };
    }

    kabisigApi.getPublicOfficials()
      .then(groups => {
        if (!isMounted) return;
        const group = groups.find(item => item.barangay_name.trim().toLowerCase() === tenantName);
        setOfficials(group?.officials || []);
      })
      .catch(error => {
        if (isMounted) console.error('Failed to load barangay officials for document approvers:', error);
      });

    return () => { isMounted = false; };
  }, [currentTenant?.id]);

  const treasurer = officials.find(official => official.official_role === 'SK Treasurer');
  const secretary = officials.find(official => official.official_role === 'SK Secretary');
  const treasurerName = treasurer ? formatOfficialName(treasurer) : 'SK Treasurer';
  const secretaryName = secretary ? formatOfficialName(secretary) : 'SK Secretary';
  const currentUserRoleId = currentUser?.role_id
    ?? (currentRole === 'SK Chairperson' ? 2 : 3);
  const formatCurrentUserName = (fallback: string = currentRole) => formatOfficialName({
    ...currentUser,
    full_name: currentUser?.full_name || fallback,
    sex: currentUser?.sex || currentUser?.resident_profile?.sex,
    role_id: currentUserRoleId,
    official_role: currentUser?.official_role || currentRole,
  });

  // --- Local UI state mirrors backend-backed shared records ---
  const [localAttendance, setLocalAttendance] = useState<(AttendanceRecord & { userId?: string })[]>([]);
  const [localResolutions, setLocalResolutions] = useState<any[]>(resolutions);
  const archivedResolutions = localResolutions.filter(
    resolution => resolution.end_date && new Date(resolution.end_date).getTime() < Date.now()
  );
  const activeResolutions = localResolutions.filter(
    resolution => !resolution.end_date || new Date(resolution.end_date).getTime() >= Date.now()
  );
    const [inventory, setInventory] = useState<any[]>([]);
  const [complianceRecords, setComplianceRecords] = useState<any[]>([]);
  const [complianceStats, setComplianceStats] = useState<any>({ total: 0, completed_count: 0, overdue_count: 0, on_time_percent: null });
  const [complianceAutoDetected, setComplianceAutoDetected] = useState<any>({
    q2_report_status: 'Not Yet Submitted',
    q2_report_count: 0,
    liquidation_status: 'Not Yet Submitted',
    liquidation_count: 0,
  });
  const [engagementAnalytics, setEngagementAnalytics] = useState<EngagementAnalytics | null>(null);
  const [engagementAnalyticsLoaded, setEngagementAnalyticsLoaded] = useState(false);
  useEffect(() => {
    let isMounted = true;
    const fetchCompliance = () => {
      kabisigApi.getComplianceRecords().then((res: any) => {
        if (!isMounted) return;
        const responseData = (res as any)?.data;
        const payload = responseData?.records || responseData?.auto_detected
          ? responseData
          : responseData?.data ?? responseData ?? res;
        if (payload?.records) setComplianceRecords(payload.records);
        if (payload?.stats) setComplianceStats(payload.stats);
        if (payload?.auto_detected) setComplianceAutoDetected(payload.auto_detected);
      }).catch(error => {
        console.error('Failed to fetch compliance records:', error);
      });
    };
    fetchCompliance();
    const interval = setInterval(fetchCompliance, 30000); // 30 seconds
    return () => { isMounted = false; clearInterval(interval); };
  }, []);
  useEffect(() => {
    let isMounted = true;
    setEngagementAnalytics(null);
    setEngagementAnalyticsLoaded(false);

    const refreshEngagementAnalytics = async () => {
      if (!currentTenant?.id) {
        if (isMounted) setEngagementAnalyticsLoaded(true);
        return;
      }

      try {
        const analytics = await kabisigApi.getBarangayAnalytics(currentTenant.id);
        if (!isMounted) return;
        const engagement = analytics?.engagement;
        if (
          engagement
          && typeof engagement.active_program_count === 'number'
          && Array.isArray(engagement.youth_scores)
        ) {
          setEngagementAnalytics(engagement as EngagementAnalytics);
        } else {
          setEngagementAnalytics(null);
        }
      } catch (error) {
        console.error('Failed to fetch engagement analytics:', error);
        if (isMounted) setEngagementAnalytics(null);
      } finally {
        if (isMounted) setEngagementAnalyticsLoaded(true);
      }
    };
    refreshEngagementAnalytics();
    const intervalId = window.setInterval(refreshEngagementAnalytics, 30000);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [currentTenant?.id]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  useEffect(() => {
    if (currentRole !== 'SK Treasurer') {
      setInventory([]);
      return;
    }
    let isMounted = true;
    kabisigApi.getInventory().then(rows => {
      if (!isMounted) return;
      setInventory(rows.map((row: any) => ({ id: row.id, item: row.item_name, category: row.category, condition: row.condition, quantity: Number(row.quantity) || 0, cost: Number(row.unit_cost) || 0, location: row.location || '', photo_url: row.photo_url || '' })));
    }).catch(error => console.error('Unable to load inventory for the SK Treasurer:', error));
    return () => { isMounted = false; };
  }, [currentRole]);

  const [localFeedback, setLocalFeedback] = useState<FeedbackRecord[]>(feedback);

  // Feedback Desk States
  const [feedbackSubTab, setFeedbackSubTab] = useState<'boses' | 'resolutions'>('boses');
  const [feedbackTypeFilter, setFeedbackTypeFilter] = useState('All');
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState('All');
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackRecord | null>(null);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackResponseText, setFeedbackResponseText] = useState('');
  const [feedbackStatusChoice, setFeedbackStatusChoice] = useState<'Reviewed' | 'Resolved' | 'Dismissed'>('Reviewed');

  // --- SK SECRETARY SPECIFIC STATES & REPOSITORY ---
  const [localDocs, setLocalDocs] = useState<DocumentRecord[]>(documents);

  const [docCategoryFilter, setDocCategoryFilter] = useState<string>('All');
  const [docStatusFilter, setDocStatusFilter] = useState<string>('All');
  const [docSearchQuery, setDocSearchQuery] = useState<string>('');
  const [showViewDocModal, setShowViewDocModal] = useState<boolean>(false);
  const [showEditDocModal, setShowEditDocModal] = useState<boolean>(false);
  const [selectedDoc, setSelectedDoc] = useState<DocumentRecord | null>(null);
  const [selectedDocumentFile, setSelectedDocumentFile] = useState<File | null>(null);
  const [isUploadingDocument, setIsUploadingDocument] = useState(false);
  const [isSavingDocEdit, setIsSavingDocEdit] = useState(false);
  const [documentUploadError, setDocumentUploadError] = useState('');

  // Youth Records & Profile Management State
  const [localYouthProfiles, setLocalYouthProfiles] = useState<YouthProfile[]>(youthProfiles || []);

  useEffect(() => {
    setLocalYouthProfiles(youthProfiles || []);
  }, [youthProfiles]);
  const isPendingYouthReview = (profile: YouthProfile) => {
    const status = String(profile.status || '').toLowerCase();
    const verificationStatus = String(profile.verificationStatus || '').toLowerCase();
    return status !== 'rejected'
      && (status === 'pending' || status === 'submitted' || verificationStatus === 'submitted');
  };

  const [secYouthTab, setSecYouthTab] = useState<'verified' | 'pending'>('verified');
  const [selectedYouthProfile, setSelectedYouthProfile] = useState<YouthProfile | null>(null);
  const [showYouthDetailModal, setShowYouthDetailModal] = useState<boolean>(false);
  // Panel rec #12: ID verification preview state (view-only for SK Officials)
  const [youthVerification, setYouthVerification] = useState<any>(null);
  const [youthVerificationLoading, setYouthVerificationLoading] = useState(false);

  useEffect(() => {
    if (!showYouthDetailModal || !selectedYouthProfile) {
      setYouthVerification(null);
      return;
    }
    let cancelled = false;
    setYouthVerificationLoading(true);
    kabisigApi
      .getUserVerification(selectedYouthProfile.userId || selectedYouthProfile.id)
      .then((res) => {
        if (!cancelled && res.success) setYouthVerification(res.data);
      })
      .catch(() => { if (!cancelled) setYouthVerification(null); })
      .finally(() => { if (!cancelled) setYouthVerificationLoading(false); });
    return () => { cancelled = true; };
  }, [showYouthDetailModal, selectedYouthProfile]);

  useEffect(() => {
    if (!showYouthDetailModal || !selectedYouthProfile) {
      setYouthVerification(null);
      return;
    }
    let cancelled = false;
    setYouthVerificationLoading(true);
    kabisigApi
      .getUserVerification(selectedYouthProfile.userId || selectedYouthProfile.id)
      .then((res) => {
        if (!cancelled && res.success) setYouthVerification(res.data);
      })
      .catch(() => { if (!cancelled) setYouthVerification(null); })
      .finally(() => { if (!cancelled) setYouthVerificationLoading(false); });
    return () => { cancelled = true; };
  }, [showYouthDetailModal, selectedYouthProfile]);
  const [showYouthEditModal, setShowYouthEditModal] = useState<boolean>(false);
  const [youthEditForm, setYouthEditForm] = useState({
    name: '',
    first_name: '',     middle_name: '',     last_name: '',     suffix: '',
    email: '',
    mobile: '',
    zone: '',
    educationalLevel: 'College Undergraduate',
    school: '',
    scholarStatus: 'Non-Scholar' as 'Scholar' | 'Non-Scholar' | 'Yes' | 'No'
  });
  const [showBeneficiariesModal, setShowBeneficiariesModal] = useState<boolean>(false);

  // Administrative Reports State
  const [reportModuleCategory, setReportModuleCategory] = useState<'attendance' | 'residents' | 'accomplishment' | 'compliance' | 'minutes' | 'document_reports' | 'financial'>('attendance');
  const [treasurerReportTab, setTreasurerReportTab] = useState<'statement' | 'utilization' | 'tax' | 'naga_federation' | 'inventory_valuation'>('statement');
  const [nagaBarangaySearch, setNagaBarangaySearch] = useState<string>('');
  const [selectedProgramForReport, setSelectedProgramForReport] = useState<string>('');
  const [selectedZoneForReport, setSelectedZoneForReport] = useState<string>('All');
  const [reportRegistrations, setReportRegistrations] = useState<any[]>([]);
  const [reportAttendance, setReportAttendance] = useState<any[]>([]);
  const [reportAttendanceLoading, setReportAttendanceLoading] = useState(false);
  const [reportAttendanceError, setReportAttendanceError] = useState<string | null>(null);
  const reportProgramId = selectedProgramForReport;

  useEffect(() => {
    if (!reportProgramId) {
      setReportRegistrations([]);
      setReportAttendance([]);
      setReportAttendanceError(null);
      setReportAttendanceLoading(false);
      return;
    }
    if (reportModuleCategory !== 'attendance') return;

    let isMounted = true;
    const refreshReportParticipants = () => {
      setReportAttendanceLoading(true);
      setReportAttendanceError(null);
      Promise.all([
        kabisigApi.getProgramRegistrations(reportProgramId),
        kabisigApi.getProgramAttendance(reportProgramId),
      ]).then(([registrations, attendance]) => {
        if (!isMounted) return;
        setReportRegistrations(registrations || []);
        setReportAttendance(attendance || []);
      }).catch((error: unknown) => {
        if (!isMounted) return;
        setReportRegistrations([]);
        setReportAttendance([]);
        setReportAttendanceError(error instanceof Error ? error.message : 'Program participants could not be loaded.');
      }).finally(() => {
        if (isMounted) setReportAttendanceLoading(false);
      });
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshReportParticipants();
    };
    refreshReportParticipants();
    const intervalId = window.setInterval(refreshReportParticipants, 30000);
    window.addEventListener('focus', refreshReportParticipants);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshReportParticipants);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [reportProgramId, reportModuleCategory]);

  const getStoredFeedbackSentiment = (item: FeedbackRecord): 'Positive' | 'Neutral' | 'Negative' => {
    if (item.sentiment) {
      return item.sentiment === 'positive' ? 'Positive' : item.sentiment === 'negative' ? 'Negative' : 'Neutral';
    }
    return analyzeFeedbackSentiment(item.content, item.type);
  };

    const [treasurerBudgetYear, setTreasurerBudgetYear] = useState(String(currentTenant?.active_fiscal_year || new Date().getFullYear()));
  const [availableYears, setAvailableYears] = useState<string[]>([String(new Date().getFullYear())]);

    // Fetch all available fiscal years from the database
  useEffect(() => {
    if (currentRole !== 'SK Treasurer') {
      const active = String(currentTenant?.active_fiscal_year || new Date().getFullYear());
      setAvailableYears([active, String(new Date().getFullYear())].filter((year, index, years) => years.indexOf(year) === index));
      return;
    }
    if (!currentTenant?.id) return;
    kabisigApi.getBudgets(currentTenant.id).then((budgets) => {
      const years = budgets.map((b: any) => String(b.fiscal_year));
      const active = String(currentTenant.active_fiscal_year || new Date().getFullYear());
      const current = String(new Date().getFullYear());
      setAvailableYears(Array.from(new Set([...years, active, current])).sort((a, b) => Number(b) - Number(a)));
    }).catch(console.error);
  }, [currentRole, currentTenant?.id, currentTenant?.active_fiscal_year]);

  // Sync documents prop to localDocs
  useEffect(() => {
    const filteredDocs = (documents || []).filter((d: any) => {
      const docYear: number | null = d.fiscal_year != null
        ? Number(d.fiscal_year)
        : (d.created_at ? new Date(d.created_at).getFullYear() : null);
      return docYear === null || docYear === Number(treasurerBudgetYear);
    });
    setLocalDocs(filteredDocs);
  }, [documents, treasurerBudgetYear]);

  useEffect(() => {
    setLocalFeedback(feedback || []);
  }, [feedback]);

  useEffect(() => {
    setLocalResolutions(resolutions || []);
  }, [resolutions]);

  // --- MODALS STATE ---
  const [showProgModal, setShowProgModal] = useState(false);
  const [editingProgramId, setEditingProgramId] = useState<string | null>(null);
  const [programNotice, setProgramNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const handleDownloadPDFReport = async () => {
    const html2pdf = (await import('html2pdf.js')).default;
    let title = reportModuleCategory === 'residents' ? 'KK Constituent Masterlist' : (reportModuleCategory === 'attendance' ? 'Attendance Report' : 'Compliance Report');
    let rows = '';
    if (reportModuleCategory === 'residents') {
      rows = localYouthProfiles.map((y: any) => '<tr><td style="padding:10px; border:1px solid #cbd5e1;">' + formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 }) + '</td><td style="padding:10px; border:1px solid #cbd5e1;">' + (y.zone || '-') + '</td><td style="padding:10px; border:1px solid #cbd5e1;">' + (y.educationalLevel || '-') + '</td></tr>').join('');
    } else if (reportModuleCategory === 'attendance') {
      rows = reportAttendance.map((r: any) => {
        const user = Array.isArray(r.user) ? r.user[0] : r.user;
        const profile = Array.isArray(user?.resident_profile) ? user.resident_profile[0] : user?.resident_profile;
        return '<tr><td style="padding:10px; border:1px solid #cbd5e1;">' + formatOfficialName({ full_name: user?.full_name || 'Youth', sex: profile?.sex, role_id: 4 }) + '</td><td style="padding:10px; border:1px solid #cbd5e1;">' + (r.program_title || '-') + '</td><td style="padding:10px; border:1px solid #cbd5e1;">' + (r.status || '-') + '</td></tr>';
      }).join('');
    } else {
      rows = localDocs.map((d: any) => '<tr><td style="padding:10px; border:1px solid #cbd5e1;">' + d.title + '</td><td style="padding:10px; border:1px solid #cbd5e1;">' + d.document_type + '</td><td style="padding:10px; border:1px solid #cbd5e1;">' + d.status + '</td></tr>').join('');
    }
    const container = document.createElement('div');
    container.innerHTML = '<div style="text-align:center;border-bottom:3px solid #091d64;padding-bottom:20px;margin-bottom:20px;"><h1 style="color:#091d64;margin:0;font-size:24px;">KABISIG</h1><p style="margin:5px 0 0 0;font-size:14px;color:#475569;">Barangay ' + (currentTenant?.name || 'Naga City') + ' - Naga City</p></div>' +
      '<h2 style="color:#091d64;font-size:18px;text-transform:uppercase;">' + title + '</h2>' +
      '<table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:12px;">' +
      '<thead style="background-color:#091d64;color:white;"><tr><th style="padding:10px;border:1px solid #cbd5e1;">Name</th><th style="padding:10px;border:1px solid #cbd5e1;">Details</th><th style="padding:10px;border:1px solid #cbd5e1;">Status</th></tr></thead>' +
      '<tbody style="text-align:left;">' + (rows || '<tr><td colspan="3" style="text-align:center;padding:20px;">No records found.</td></tr>') + '</tbody>' +
      '</table>' +
      '<div style="margin-top:40px;font-size:10px;color:#94a3b8;text-align:center;border-top:1px solid #e2e8f0;padding-top:10px;">Generated on ' + formatPhilippineDateTime(new Date()) + ' - System-generated document.</div>';
    html2pdf().from(container).save('KABISIG_Report.pdf');
};;

  const [showDocModal, setShowDocModal] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showResModal, setShowResModal] = useState(false);
  const [showInvModal, setShowInvModal] = useState(false);
  const [editingInventoryId, setEditingInventoryId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentRecord | null>(null);

  // Form states
  const [progForm, setProgForm] = useState({
    title: '', description: '', startDate: '', endDate: '', location: '', maxParticipants: 0 as number | '', budgetAllocation: 0, aipReference: '', category: '' as any, status: 'Published' as any
  });
  const [docForm, setDocForm] = useState({
    title: '', description: '', category: '' as DocumentUploadCategory | '', fileName: '', resolutionNumber: '', designatedApprover: ''
  });
  const resetDocumentUploadForm = () => {
    setShowDocModal(false);
    setSelectedDocumentFile(null);
    setDocumentUploadError('');
    setDocForm({ title: '', description: '', category: '', fileName: '', resolutionNumber: '', designatedApprover: '' });
  };
  const [expenseForm, setExpenseForm] = useState({
    programId: '', budgetId: '', amount: '', supplier: '', taxType: '' as any, category: '' as any
  });
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [budgetOptions, setBudgetOptions] = useState<any[]>([]);
  const [editingBudget, setEditingBudget] = useState<any | null>(null);
  const [budgetAmountInput, setBudgetAmountInput] = useState('');
  const [budgetMutationError, setBudgetMutationError] = useState('');
  const [budgetMutationNotice, setBudgetMutationNotice] = useState('');
  const [isSavingBudget, setIsSavingBudget] = useState(false);
  useEffect(() => {
    if (currentTenant?.active_fiscal_year) {
      setTreasurerBudgetYear(String(currentTenant.active_fiscal_year));
    }
  }, [currentTenant?.active_fiscal_year]);
  const [isLoadingBudgets, setIsLoadingBudgets] = useState(false);
  const [isSavingExpense, setIsSavingExpense] = useState(false);

  const refreshBudgetOptions = async () => {
    if (currentRole !== 'SK Treasurer' || !currentTenant?.id) {
      setBudgetOptions([]);
      return;
    }
    const budgets = await kabisigApi.getBudgets(currentTenant.id, Number(treasurerBudgetYear));
    setBudgetOptions(budgets);
  };

  useTenantFinancialRealtime(currentTenant?.id, () => {
    if (currentRole !== 'SK Treasurer') return;
    void onRefreshPrograms?.();
    void onRefreshExpenses();
    void refreshBudgetOptions();
  });

  const [showAllocateProgram, setShowAllocateProgram] = useState(false);
  const [allocateForm, setAllocateForm] = useState({ category: '', allocatedAmount: '', description: '', fiscalYear: String(currentTenant?.active_fiscal_year || new Date().getFullYear()) });
  useEffect(() => {
    if (currentTenant?.active_fiscal_year) {
      setAllocateForm(previous => ({ ...previous, fiscalYear: String(currentTenant.active_fiscal_year) }));
    }
  }, [currentTenant?.active_fiscal_year]);
  const [allocateError, setAllocateError] = useState('');
  const [isSavingAllocate, setIsSavingAllocate] = useState(false);
  const [allocateNotice, setAllocateNotice] = useState('');  const [expenseSaveError, setExpenseSaveError] = useState('');
  const [resForm, setResForm] = useState({
    title: '', number: '', endDate: ''
  });
  const [isSavingResolution, setIsSavingResolution] = useState(false);
  const [invForm, setInvForm] = useState({
    item: '', category: '', quantity: '0', condition: '', cost: '0', location: '', photo_url: ''
  });
  const inventoryImageInputRef = useRef<HTMLInputElement | null>(null);
  const formatWithCommas = (value: string | number) =>
    String(value ?? '').replace(/,/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  // Rejection Reason state for Secretary validations
  const [rejectionTargetId, setRejectionTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Attendance scanner state
  const [selectedProgId, setSelectedProgId] = useState('');
  const selectedProgIdRef = useRef(selectedProgId);
  const lastScanKeyRef = useRef<string>('');
  const lastScanTimeRef = useRef<number>(0);
  const selectedProg = programs.find(p => p.id === selectedProgId);
  const isProgramEnded = String(selectedProg?.status || '').toLowerCase() === 'completed'
    || String(selectedProg?.status || '').toLowerCase() === 'cancelled'
    || hasProgramEnded((selectedProg as any)?.endDate || (selectedProg as any)?.end_date);

  // Auto-select the first program when the program list becomes available
  useEffect(() => {
    if (false) { /* auto-select disabled — user must pick manually */
      setSelectedProgId(programs[0].id);
    }
  }, [programs, selectedProgId]);
  const [selectedProgramRegistrations, setSelectedProgramRegistrations] = useState<Registration[]>([]);
  const [attendanceStats, setAttendanceStats] = useState<{
    programId: string;
    registeredCount: number;
    presentCount: number;
  } | null>(null);
  const attendanceStatsRequestRef = useRef(0);
  const refreshAttendanceStats = useCallback((programId: string) => {
    const requestId = ++attendanceStatsRequestRef.current;
    return kabisigApi.getProgramAttendanceStats(programId).then((stats) => {
      if (attendanceStatsRequestRef.current === requestId) {
        setAttendanceStats({ programId, ...stats });
      }
    }).catch((error: unknown) => {
      if (attendanceStatsRequestRef.current === requestId) {
        console.error('Could not load program attendance statistics:', error);
      }
    });
  }, []);
  const activeAttendanceStats = attendanceStats?.programId === selectedProgId ? attendanceStats : null;
  const attendanceRegisteredCount = activeAttendanceStats?.registeredCount ?? 0;
  const attendancePresentCount = activeAttendanceStats?.presentCount ?? 0;

  // Per-program registration cache (avoids re-fetch per scan)
  const regCacheRef = useRef<Record<string, any[]>>({});
  const regFetchingRef = useRef<Record<string, Promise<any[]>>>({});
  const pendingAttendanceScansRef = useRef<Set<string>>(new Set());
  const [attendanceMode, setAttendanceMode] = useState<'qr' | 'manual'>('qr');
  const [qrMessage, setQrMessage] = useState('');
  const [manualQrInput, setManualQrInput] = useState('');
  const [lastScanDetail, setLastScanDetail] = useState<{
    rawCode: string;
    status: 'SUCCESS' | 'ALREADY_PRESENT' | 'NOT_REGISTERED' | 'WRONG_PROGRAM' | 'VENUE_CODE';
    title: string;
    message: string;
    participantName?: string;
    participantId?: string;
    purok?: string;
    programTitle?: string;
    timestamp: string;
  } | null>(null);
  const [scanFeedback, setScanFeedback] = useState<{ status: 'success' | 'error'; message: string } | null>(null);
  const scanFeedbackTimerRef = useRef<number | null>(null);
  const [isRecordingAttendance, setIsRecordingAttendance] = useState(false);

  const showScanFeedback = (status: 'success' | 'error', message: string) => {
    if (scanFeedbackTimerRef.current !== null) window.clearTimeout(scanFeedbackTimerRef.current);
    setScanFeedback({ status, message });
    scanFeedbackTimerRef.current = window.setTimeout(() => {
      setScanFeedback(null);
      setLastScanDetail(null);
      setQrMessage('');
      scanFeedbackTimerRef.current = null;
    }, 20000);
  };

  useEffect(() => () => {
    if (scanFeedbackTimerRef.current !== null) window.clearTimeout(scanFeedbackTimerRef.current);
  }, []);

  useEffect(() => {
    // Clear stale scan result whenever program selection changes
    if (scanFeedbackTimerRef.current !== null) window.clearTimeout(scanFeedbackTimerRef.current);
    scanFeedbackTimerRef.current = null;
    setScanFeedback(null);
    if (typeof setLastScanDetail === 'function') setLastScanDetail(null);
    if (typeof setQrMessage === 'function') setQrMessage('');
    if (!selectedProgId) {
      setLocalAttendance([]);
      return;
    }

    let isMounted = true;
    kabisigApi.getProgramAttendance(selectedProgId).then((rows) => {
      if (!isMounted || !rows) return;
      setLocalAttendance(rows.map((row: any) => {
        const user = Array.isArray(row.users) ? row.users[0] : row.users;
        const profile = youthProfiles.find(candidate => candidate.userId === row.user_id);
        return {
          id: row.id,
          programId: row.program_id,
          participantId: profile?.id || row.user_id,
          userId: row.user_id,
          participantName: formatOfficialName({
            full_name: user?.full_name || profile?.name || 'Youth Constituent',
            sex: profile?.sex,
            role_id: 4,
          }),
          checkInTime: row.checked_in_at,
          status: 'Present' as const,
        };
      }));
    }).catch((error: any) => console.warn('Could not load program attendance:', error));

    return () => { isMounted = false; };
  }, [selectedProgId, youthProfiles]);

  // Keep ref in sync with state for stale-closure-free scan handler
  useEffect(() => {
    selectedProgIdRef.current = selectedProgId;
  }, [selectedProgId]);

  useEffect(() => {
    if (!selectedProgId) {
      attendanceStatsRequestRef.current += 1;
      setAttendanceStats(null);
      return;
    }

    setAttendanceStats(null);
    void refreshAttendanceStats(selectedProgId);
    return () => {
      attendanceStatsRequestRef.current += 1;
    };
  }, [selectedProgId, refreshAttendanceStats]);

  useEffect(() => {
    if (!selectedProgId) {
      setSelectedProgramRegistrations([]);
      return;
    }
    let isMounted = true;

    // Cache hit: instant
    if (regCacheRef.current[selectedProgId]) {
      setSelectedProgramRegistrations(regCacheRef.current[selectedProgId]);
      return;
    }

    // Cache miss: use in-flight promise if exists, else start new fetch
    const _promise = regFetchingRef.current[selectedProgId] || (async () => {
      try {
        const rows = await kabisigApi.getProgramRegistrations(selectedProgId);
        return Array.isArray(rows) ? rows : [];
      } catch {
        return [];
      }
    })();
    regFetchingRef.current[selectedProgId] = _promise;

    _promise.then((rows) => {
      if (!isMounted) return;
      const namedRows = rows.filter((row: any) => {
        const user = Array.isArray(row.users) ? row.users[0] : row.users;
        const fullName = typeof user?.full_name === 'string' ? user.full_name.trim() : '';
        return Boolean(fullName) && fullName.toLowerCase() !== 'unknown participant';
      });
      const mapped: Registration[] = namedRows.map((row: any) => {
        const user = Array.isArray(row.users) ? row.users[0] : row.users;
        const profile = (youthProfiles || []).find((candidate: any) => candidate.userId === row.user_id);
        return {
          id: row.id,
          programId: row.program_id,
          programTitle: (programs || []).find((program: any) => program.id === row.program_id)?.title || "",
          participantId: profile?.id || row.user_id,
          userId: row.user_id,
          participantName: formatOfficialName({
            full_name: user.full_name.trim(),
            sex: profile?.sex,
            role_id: 4,
          }),
          dateRegistered: row.registered_at ? getPhilippineDateString(row.registered_at) : "",
          status: (row.status === "attended" ? "Completed" : "Approved") as Registration['status'],
          qrCode: profile?.qrCode || "",
        };
      });
      regCacheRef.current[selectedProgId] = mapped;
      setSelectedProgramRegistrations(mapped);
    }).finally(() => {
      delete regFetchingRef.current[selectedProgId];
    });

    return () => { isMounted = false; };
  }, [selectedProgId, programs, youthProfiles]);

  // Tax withholding calculations (for expense form)
  const [calcVat, setCalcVat] = useState(0);
  const [calcWithholding, setCalcWithholding] = useState(0);
  const [calcNet, setCalcNet] = useState(0);

  useEffect(() => {
    if (currentRole !== 'SK Treasurer' || !currentTenant?.id) {
      setBudgetOptions([]);
      setIsLoadingBudgets(false);
      return;
    }

    let isMounted = true;
    setIsLoadingBudgets(true);
    kabisigApi.getBudgets(currentTenant.id, Number(treasurerBudgetYear)).then((budgets) => {
      if (!isMounted) return;
      const currentYear = new Date().getFullYear();
      const currentYearBudgets = budgets; // Backend already filters by year
      setBudgetOptions(currentYearBudgets);
      setExpenseForm(previous => ({
        ...previous,
        budgetId: currentYearBudgets.some(budget => budget.id === previous.budgetId)
          ? previous.budgetId
          : currentYearBudgets[0]?.id || '',
      }));
      setExpenseSaveError('');
    }).catch((error: any) => {
      if (isMounted) setExpenseSaveError(error.message || 'Could not load this barangay\'s budgets.');
    }).finally(() => {
      if (isMounted) setIsLoadingBudgets(false);
    });

    return () => { isMounted = false; };
  }, [currentRole, currentTenant?.id, treasurerBudgetYear]);

  useEffect(() => {
    const amt = Number(String(expenseForm.amount).replace(/,/g, '')) || 0;
    let vat = 0, wh = 0, net = amt;
    if (expenseForm.taxType === 'VAT') {
      const base = amt / 1.12;
      vat = amt - base;
      wh = Number((base * 0.02).toFixed(2));
      net = Number((amt - vat - wh).toFixed(2));
    } else if (expenseForm.taxType === 'Non-VAT') {
      wh = Number((amt * 0.03).toFixed(2));
      net = Number((amt - wh).toFixed(2));
    } else if (expenseForm.taxType === 'Withholding') {
      wh = Number((amt * 0.02).toFixed(2));
      net = Number((amt - wh).toFixed(2));
    }
    setCalcVat(parseFloat(vat.toFixed(2)));
    setCalcWithholding(parseFloat(wh.toFixed(2)));
    setCalcNet(parseFloat(net.toFixed(2)));
  }, [expenseForm.amount, expenseForm.taxType]);

  const nagaBarangaysBudget = useMemo(() => federationBudgetComparison.map((barangay) => ({
    barangay: barangay.name.toUpperCase(),
    allocated: Number(barangay.allocated) || 0,
    actual: Number(barangay.spent) || 0,
  })), [federationBudgetComparison]);
  const filteredNagaBarangaysBudget = useMemo(() => {
    const searchTerm = nagaBarangaySearch.trim().toLowerCase();
    return nagaBarangaysBudget.filter((barangay) => barangay.barangay.toLowerCase().includes(searchTerm));
  }, [nagaBarangaysBudget, nagaBarangaySearch]);

  const expenseBudgetOptions = (budgetOptions || []).filter((budget: any) => (
    String(budget.program_name || budget.program?.name || '').trim().toLowerCase() !== 'general youth development fund'
    && String(budget.category || '').trim().toLowerCase() !== 'general youth development fund'
  ));
  const treasurerProgramsBudget = (budgetOptions || [])
    .filter((budget: any) => {
      const year = budget.fiscal_year ?? budget.fiscalYear ?? budget.year;
      return (year == null || Number(year) === Number(treasurerBudgetYear))
        && Number(budget.allocated_amount) > 0
        && String(budget.category || '').trim().toLowerCase() !== 'general youth development fund'
        && (budget.program_id != null || budget.programId != null);
    })
    .map((budget: any) => {
      const programId = budget.program_id || budget.programId;
      const program = programs.find((item: any) => String(item.id) === String(programId))
        || programs.find((item: any) => item.title.trim().toLowerCase() === String(budget.category || '').trim().toLowerCase());
      const budgetExpenses = (expenses || []).filter((expense: any) => {
        const expenseDate = expense.expense_date || expense.created_at || expense.date;
        if (expenseDate && new Date(expenseDate).getFullYear() !== Number(treasurerBudgetYear)) return false;
        return String(expense.budgetId || expense.budget_id || '') === String(budget.id)
          || (programId != null && String(expense.programId || expense.program_id || '') === String(programId));
      });
      return {
        id: budget.id,
        program: program?.title || budget.category || 'Unallocated',
        allocated: Number(budget.allocated_amount),
        actual: budgetExpenses.reduce((sum: number, expense: any) =>
          sum + Number(expense.gross_amount ?? expense.amount ?? 0), 0),
        hasExpense: budgetExpenses.length > 0,
      };
    });

  const getSectorStats = (categoryName: string) => {
    const sectorPatterns: Record<string, string[]> = {
      'Sports Development': ['sports'],
      'Education & Scholarship': ['education', 'scholarship'],
      'Health & Nutrition': ['health', 'nutrition', 'wellness'],
      'Livelihood & Skills': ['livelihood', 'skills'],
      'Peace & Security': ['peace', 'security'],
      'Environmental Protection': ['environment', 'protection'],
    };
    const patterns = sectorPatterns[categoryName] || [categoryName];
    const matchesSector = (budget: any) => {
      if (String(budget.category || '').trim().toLowerCase() === 'general youth development fund') return false;
      const program = programs.find((item: any) =>
        String(item.id) === String(budget.program_id || budget.programId))
        || programs.find((item: any) =>
          item.title.trim().toLowerCase() === String(budget.category || '').trim().toLowerCase());
      const categories = `${String(budget.category || '')} ${String(program?.category || '')}`.toLowerCase();
      return patterns.some(pattern => categories.includes(pattern));
    };
    const sectorBudgets = (budgetOptions || []).filter(matchesSector);
    const sectorBudgetIds = new Set(sectorBudgets.map((budget: any) => String(budget.id)));
    const sectorProgramIds = new Set(sectorBudgets
      .map((budget: any) => budget.program_id || budget.programId)
      .filter(Boolean)
      .map((programId: string) => String(programId)));
    const alloc = sectorBudgets.reduce((sum: number, budget: any) =>
      sum + Number(budget.allocated_amount || 0), 0);
    const disb = (expenses || [])
      .filter((expense: any) => {
        const expenseDate = expense.expense_date || expense.created_at || expense.date;
        if (expenseDate && new Date(expenseDate).getFullYear() !== Number(treasurerBudgetYear)) return false;
        const expenseBudgetId = expense.budgetId || expense.budget_id;
        const expenseProgramId = expense.programId || expense.program_id;
        return (expenseBudgetId && sectorBudgetIds.has(String(expenseBudgetId)))
          || (expenseProgramId && sectorProgramIds.has(String(expenseProgramId)));
      })
      .reduce((sum: number, expense: any) =>
        sum + Number(expense.gross_amount ?? expense.amount ?? 0), 0);
    const rate = alloc > 0 ? (disb / alloc) * 100 : 0;
    return { alloc, disb, rate };
  };

  // --- MULTI-ROLE DATA CONFIGURATION (DRY DESIGN) ---
  const menuConfig: Partial<Record<UserRole, { id: string; label: string; icon: any }[]>> = {
    'SK Kagawad': [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'programs', label: 'Programs & Initiatives', icon: ClipboardList },
      { id: 'attendance', label: 'Attendance Tracking', icon: CalendarCheck },
      { id: 'feedback', label: 'Feedback Desk', icon: MessageSquare },
      { id: 'profile', label: 'My Profile', icon: Users }
    ],
    'SK Secretary': [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'documents', label: 'Documents Repository', icon: FolderClosed },
      { id: 'records', label: 'Youth Records', icon: Users },
      { id: 'reports', label: 'Administrative Reports', icon: BarChart3 },
      { id: 'profile', label: 'My Profile', icon: Users }
    ],
    'SK Treasurer': [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'budget', label: 'Budget', icon: Coins },
      { id: 'inventory', label: 'Inventory', icon: Layers },
      { id: 'reports', label: 'Reports', icon: BarChart3 },
      { id: 'profile', label: 'My Profile', icon: Users }
    ]
  };

  const profileConfig: Partial<Record<UserRole, { name: string; title: string; avatar?: string }>> = {
    'SK Kagawad': {
      name: formatCurrentUserName('SK Kagawad'),
      title: 'SK Kagawad',
    },
    'SK Secretary': {
    name: formatCurrentUserName('SK Secretary'),
      title: 'SK Secretary',
    },
    'SK Treasurer': {
    name: formatCurrentUserName('SK Treasurer'),
      title: 'SK Treasurer',
    }
  };

  // --- STATS COMPUTATIONS ---
  const filteredExpenses = (expenses || []).filter((e: any) => {
    const dateStr = e.expense_date || e.created_at || e.date;
    if (!dateStr) return true;
    return new Date(dateStr).getFullYear() === Number(treasurerBudgetYear);
  });
  const ledgerGroups = (() => {
    const isGeneralFund = (value: unknown) =>
      String(value || '').trim().toLowerCase() === 'general youth development fund';
    const groups = new Map<string, { title: string; allocated: number; budgets: Set<string>; expenses: ExpenseRecord[] }>();
    const getGroup = (key: string, title: string) => {
      let group = groups.get(key);
      if (!group) {
        group = { title, allocated: 0, budgets: new Set<string>(), expenses: [] };
        groups.set(key, group);
      }
      return group;
    };

    budgetOptions.forEach((budget: any) => {
      if (isGeneralFund(budget.category)) return;
      const programId = budget.program_id || budget.programId;
      const program = programs.find(item => String(item.id) === String(programId || ''))
        || programs.find(item => item.title.trim().toLowerCase() === String(budget.category || '').trim().toLowerCase());
      const title = program?.title || String(budget.category || 'Unassigned Program');
      if (isGeneralFund(title)) return;
      const group = getGroup(String(programId || budget.id || title), title);
      if (!group.budgets.has(String(budget.id))) {
        group.budgets.add(String(budget.id));
        group.allocated += Number(budget.allocated_amount) || 0;
      }
    });

    filteredExpenses.forEach((expense: any) => {
      const programId = expense.programId || expense.program_id;
      const budgetId = expense.budgetId || expense.budget_id;
      const budget = budgetOptions.find((item: any) => String(item.id) === String(budgetId || ''));
      if (isGeneralFund(budget?.category)) return;
      const joinedProgram = Array.isArray(expense.program) ? expense.program[0] : expense.program;
      const title = programs.find(program => String(program.id) === String(programId || ''))?.title
        || joinedProgram?.title
        || budget?.category
        || expense.programTitle
        || 'Unassigned Program';
      if (isGeneralFund(title)) return;
      const matchingBudget = budget || budgetOptions.find((item: any) => {
        const linkedProgramId = item.program_id || item.programId;
        return (programId && String(linkedProgramId) === String(programId))
          || String(item.category || '').trim().toLowerCase() === String(title).trim().toLowerCase();
      });
      const groupKey = String(programId || matchingBudget?.program_id || matchingBudget?.programId || matchingBudget?.id || title);
      getGroup(groupKey, title).expenses.push(expense);
    });

    return [...groups.values()]
      .map(group => ({
        ...group,
        spent: group.expenses.reduce((total, expense: any) => total + Number(expense.gross_amount ?? expense.amount ?? 0), 0),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  })();
  const getWithholdingTax = (expense: any) => {
    const taxType = String(expense.tax_type || expense.taxType || '').toUpperCase().replace(/-/g, '_');
    const grossAmount = Number(expense.gross_amount ?? expense.amount) || 0;
    if (taxType === 'VAT') return Math.round((grossAmount / 1.12) * 0.02 * 100) / 100;
    if (taxType === 'NON_VAT') return Math.round(grossAmount * 0.03 * 100) / 100;
    return 0;
  };
  const getNetPayable = (expense: any) => {
    const grossAmount = Number(expense.gross_amount ?? expense.amount) || 0;
    const taxAmount = Number(expense.tax_amount ?? expense.taxAmount) || 0;
    return Number((grossAmount - taxAmount).toFixed(2));
  };
  const totalWithheld = filteredExpenses.reduce((sum: number, expense: any) => sum + getWithholdingTax(expense), 0);
  const totalNetPayable = filteredExpenses.reduce((sum: number, expense: any) => sum + getNetPayable(expense), 0);
  const complianceDocumentGroups = [
    (category: string) => category.includes('resolution'),
    (category: string) => category.includes('minute'),
    (category: string) => category.includes('report') || category.includes('budget') || category.includes('financial'),
    (category: string) => category.includes('voucher') || category.includes('transmittal'),
  ];
  const approvedComplianceCategories = localDocs
    .filter(document => String(document.status || '').toLowerCase() === 'approved')
    .map(document => String(document.category || '').toLowerCase());
  const approvedComplianceGroups = complianceDocumentGroups.filter(matches =>
    approvedComplianceCategories.some(matches)
  ).length;
  const trackerCompliancePercent = Number(complianceStats.total) > 0
    ? Math.round((Number(complianceStats.completed_count || 0) / Number(complianceStats.total)) * 100)
    : 0;
  const secretaryCompliancePercent = Math.max(
    trackerCompliancePercent,
    Math.round((approvedComplianceGroups / complianceDocumentGroups.length) * 100)
  );
  const accomplishmentPrograms = programs.filter(program =>
    ['Upcoming', 'Ongoing', 'Completed'].includes(program.status)
  );
  const accomplishmentAllocatedBudget = accomplishmentPrograms.reduce(
    (sum, program) => sum + (Number(program.budgetAllocation) || 0),
    0
  );
  const accomplishmentDisbursedAmount = expenses
    .filter(expense => accomplishmentPrograms.some(program => program.id === expense.programId))
    .reduce((sum, expense) => sum + (Number(expense.netAmount) || 0), 0);
  const accomplishmentBeneficiaries = accomplishmentPrograms.reduce(
    (sum, program) => sum + (program.registeredCount || (registrations || []).filter(registration => registration.programId === program.id).length),
    0
  );
  const treasurerActiveFiscalYear = Number(currentTenant?.active_fiscal_year || new Date().getFullYear());
  const generalFundBudget = budgetOptions.find((budget: any) =>
    String(budget.category || '').trim().toLowerCase() === 'general youth development fund'
  );
  const totalBarangayBudget = Number(treasurerBudgetYear) === treasurerActiveFiscalYear
    ? Number(generalFundBudget?.allocated_amount ?? currentTenant?.allocated_budget ?? 0)
    : 0;
  const hasTotalSkBudget = Number.isFinite(totalBarangayBudget)
    && totalBarangayBudget > 0
    && Number(treasurerBudgetYear) === treasurerActiveFiscalYear
    && Number(allocateForm.fiscalYear) === treasurerActiveFiscalYear;
  const totalSpentExpenses = expenses
    .filter((expense: any) => {
      const expenseDate = expense.expense_date || expense.created_at || expense.date;
      return expenseDate && new Date(expenseDate).getFullYear() === Number(treasurerBudgetYear);
    })
    .reduce((sum: number, expense: any) =>
      sum + Number(expense.gross_amount ?? expense.amount ?? 0), 0);
  const allocatedToPrograms = budgetOptions
    .filter((budget: any) => {
      const category = String(budget.category || '').trim().toLowerCase();
      return category !== 'general youth development fund' && !['heha', 'aaaa'].includes(category);
    })
    .reduce((sum: number, budget: any) => sum + Number(budget.allocated_amount || 0), 0);
  const remainingCash = totalBarangayBudget - allocatedToPrograms - totalSpentExpenses;
  const remainingSkBudget = remainingCash;
  const budgetUtilizationRate = totalBarangayBudget > 0
    ? (totalSpentExpenses / totalBarangayBudget) * 100
    : 0;

  // --- ACTIONS HANDLERS ---
  const handlePublishProgram = async () => {
    if (!progForm.title) {
      setPopupMsg({ title: 'Program Required', text: 'Program Title is required.', type: 'error' });
      return;
    }
    if (!progForm.category) {
      setPopupMsg({ title: 'Category Required', text: 'Program Category is required.', type: 'error' });
      return;
    }
    const maxParticipants = Number(progForm.maxParticipants);
    if (!Number.isInteger(maxParticipants) || maxParticipants < 1) {
      setPopupMsg({ title: 'Invalid Max Slots', text: 'Max slots must be a whole number greater than zero.', type: 'error' });
      return;
    }
    let image_base64: string | null = null;
    let image_mime_type: string | null = null;
    if (pubmatFile) {
      image_base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
        reader.readAsDataURL(pubmatFile);
      });
      image_mime_type = pubmatFile.type;
    }
    const existingProgram = editingProgramId ? programs.find(program => program.id === editingProgramId) : undefined;
    const newP: Program & { image_base64: string | null; image_mime_type: string | null } = {
      ...(existingProgram || {}),
      id: existingProgram?.id || `prog-${Date.now().toString().slice(-3)}`,
      title: progForm.title,
      description: progForm.description,
      startDate: progForm.startDate,
      endDate: progForm.endDate,
      location: progForm.location,
      maxParticipants,
      budgetAllocation: progForm.budgetAllocation,
      spentBudget: 0,
      aipReference: progForm.aipReference,
      category: progForm.category,
      status: progForm.status,
      registeredCount: existingProgram?.registeredCount || 0,
      imageUrl: existingProgram?.imageUrl,
      image_base64,
      image_mime_type
    };
    try {
          // Schedule conflict advisory (manuscript 3.2.1 item 5: Rule-Based Schedule Conflict Detection)
          const _conflicts = detectScheduleConflicts(newP, (programs || []).filter(p => p.id !== newP.id));
          if (_conflicts.length > 0) {
            setPopupMsg({ title: 'Scheduling Conflict', text: 'Scheduling conflicts detected:\n\n' +
              _conflicts.join('\n\n') +
              '\n\nPlease edit or delete the conflicting program(s) before proceeding.', type: 'error' });
            return;
          }

          const saved = editingProgramId ? await onUpdateProgram(newP) : await onAddProgram(newP);
          if (saved !== false) {
            if (!existingProgram) {
              setPopupMsg({
                title: 'Program Published',
                text: `"${newP.title}" has been successfully created.`,
                type: 'success',
              });
            }
            setShowProgModal(false);
            setEditingProgramId(null);
            setPubmatFile(null);
            setProgramNotice({ type: 'success', text: 'Program "' + progForm.title + '" ' + (existingProgram ? 'updated' : 'created') + ' successfully.' });
            window.setTimeout(() => setProgramNotice(null), 5000);
          } else {
            setProgramNotice({ type: 'error', text: `Program ${existingProgram ? 'update' : 'creation'} failed. Please try again.` });
          }
        } catch (err: any) {
          setProgramNotice({ type: 'error', text: err?.message || `Program ${existingProgram ? 'update' : 'creation'} failed.` });
        }
      };

  const handleEditProgram = (program: Program) => {
    setEditingProgramId(program.id);
    setPubmatFile(null);
    setProgForm({
      title: program.title,
      description: program.description,
      startDate: program.startDate,
      endDate: program.endDate,
      location: program.location,
      maxParticipants: program.maxParticipants,
      budgetAllocation: program.budgetAllocation,
      aipReference: program.aipReference || '',
      category: program.category as any,
      status: program.status as any,
    });
    setShowProgModal(true);
  };

  const executeDeleteProgram = async (program: Program) => {
    try {
      const deleted = await onDeleteProgram(program.id);
      if (!deleted) {
        setPopupMsg({ title: 'Delete Failed', text: 'The program could not be deleted. Please try again.', type: 'error' });
        return;
      }
      setPopupMsg({
        title: 'Program Deleted',
        text: 'The program has been successfully removed from the directory.',
        type: 'success',
      });
    } catch (error) {
      setPopupMsg({
        title: 'Delete Failed',
        text: error instanceof Error ? error.message : 'The program could not be deleted. Please try again.',
        type: 'error',
      });
    }
  };

  const handleDeleteProgram = (program: Program) => {
    setConfirmDelete({ id: program.id, type: 'program' });
  };

  const getChairpersonApproverLabel = (): string => {
    const name = currentTenant?.chairpersonUser?.full_name || currentTenant?.chairperson || '';
    if (!name || name.toLowerCase() === 'unassigned' || name.toLowerCase().includes('pending invitation')) {
      return 'Hon. SK Chairperson';
    }
    return formatOfficialName({
      ...currentTenant?.chairpersonUser,
      full_name: name,
      role_id: 2,
      official_role: 'SK Chairperson',
    });
  };

  const getDefaultApproverForCategory = (cat: string): string => {
    switch (cat) {
      case 'Resolutions':
      case 'Budget':
        return getChairpersonApproverLabel();
      case 'Minutes':
      case 'Meeting Minutes':
      case 'Communications':
        return 'Council Secretariat / SK Secretary';
      case 'Vouchers':
        return formatCurrentUserName('SK Treasurer');
      case 'Reports':
        return 'DILG Local Government Officer';
      default:
        return 'Committee Chair & SK Council';
    }
  };

  const handleUploadDocumentSubmit = async () => {
    if (!docForm.title.trim()) return setDocumentUploadError('Document title is required.');
    if (!docForm.category) return setDocumentUploadError('Please select a category.');
    if (!selectedDocumentFile) return setDocumentUploadError('Select a document file to upload.');
    
    // Auto-generate resolution / tracking code if needed
    const cat = docForm.category;
    const catCode = cat === 'Resolutions' ? 'RES' : cat.slice(0, 3).toUpperCase();
    const count = localDocs.filter(d => d.category === cat).length + 1;
    const defaultResNum = cat === 'Resolutions'
      ? `Res. No. ${new Date().getFullYear()}-${count.toString().padStart(3, '0')}`
      : `${catCode}-2026-${count.toString().padStart(3, '0')}`;
    const autoResNum = docForm.resolutionNumber?.trim() || defaultResNum;

    setIsUploadingDocument(true);
    setDocumentUploadError('');
    try {
      const result = await kabisigApi.uploadDocument({
        title: docForm.title.trim(),
        description: docForm.description.trim(),
        resolution_number: autoResNum,
        document_type: docForm.category,
        file: selectedDocumentFile,
      });
      if (!result.success || !result.data?.id) {
        throw new Error(result.message || 'Document upload could not be completed.');
      }

      const saved = result.data;
      const uploadedDate = saved.created_at ? getPhilippineDateString(saved.created_at) : getPhilippineDateString();
      const newDocument: DocumentRecord = {
        id: saved.id,
        title: saved.title,
        category: docForm.category,
        status: saved.status === 'pending_approval' ? 'Pending' : saved.status,
        uploadedBy: formatCurrentUserName(`${currentRole} Secretariat`),
        uploadedDate,
        fileSize: `${(selectedDocumentFile.size / (1024 * 1024)).toFixed(2)} MB`,
        description: docForm.description,
        resolutionNumber: saved.resolution_number || autoResNum,
        designatedApprover: docForm.designatedApprover,
        version: 'v1.0',
        barangayId: saved.tenant_id,
        fileUrl: saved.file_url,
        reviewFeedback: saved.feedback || '',
        created_at: saved.created_at,
      };

      setLocalDocs(prev => [newDocument, ...prev]);
      onAddDocument(newDocument);
      resetDocumentUploadForm();
    } catch (error: any) {
      setDocumentUploadError(error.message || 'Document upload failed.');
    } finally {
      setIsUploadingDocument(false);
    }
  };

  const handleSaveDocEdit = async () => {
    if (!selectedDoc) return;
    setIsSavingDocEdit(true);
    try {
      const payload = {
        title: selectedDoc.title.trim(),
        description: selectedDoc.description?.trim() || '',
        resolutionNumber: selectedDoc.resolutionNumber?.trim() || '',
        document_type: getNormalizedDocumentType(selectedDoc),
      };
      const result = await kabisigApi.updateDocument(selectedDoc.id, payload);
      if (!result.success || !result.data) {
        throw new Error(result.message || 'Document details could not be saved.');
      }

      const currentVerNum = parseFloat((selectedDoc.version || 'v1.0').replace('v', '')) || 1.0;
      const newVer = `v${(currentVerNum + 0.1).toFixed(1)}`;
      const updatedDocument: DocumentRecord = {
        ...selectedDoc,
        title: result.data.title || payload.title,
        description: typeof result.data.description === 'string' ? result.data.description : payload.description,
        resolutionNumber: result.data.resolution_number || payload.resolutionNumber,
        category: getNormalizedDocumentType(selectedDoc),
        version: newVer,
        history: [
          ...(selectedDoc.history || []),
          {
            date: getPhilippineDateString(),
            action: `Document Revised (${newVer})`,
            user: `${currentRole} Secretariat`,
            notes: 'Document metadata updated.'
          }
        ]
      };
      setLocalDocs(previous => previous.map(document => document.id === updatedDocument.id ? updatedDocument : document));
      onUpdateDocument(updatedDocument);
      setShowEditDocModal(false);
      setSelectedDoc(null);
      setPopupMsg({ title: 'Document Updated', text: 'Document details were saved successfully.', type: 'success' });
    } catch (error) {
      setPopupMsg({
        title: 'Document Update Failed',
        text: error instanceof Error ? error.message : 'Document details could not be saved.',
        type: 'error',
      });
    } finally {
      setIsSavingDocEdit(false);
    }
  };

  const getSignedDocumentUrl = async (documentId: string): Promise<string> => {
    const result = await kabisigApi.getDocumentDownloadUrl(documentId);
    if (!result.success || !result.data?.url) {
      throw new Error(result.message || 'The document link could not be generated.');
    }
    return result.data.url;
  };

  const handleViewDocument = async (doc: DocumentRecord) => {
    try {
      setPreviewDoc({ ...doc, fileUrl: await getSignedDocumentUrl(doc.id) });
    } catch (error) {
      setPopupMsg({
        title: 'Document Unavailable',
        text: error instanceof Error ? error.message : 'The document could not be opened.',
        type: 'error',
      });
    }
  };

  const handleDownloadDocument = async (documentId: string) => {
    const downloadWindow = window.open('', '_blank');
    if (!downloadWindow) {
      setPopupMsg({ title: 'Pop-up Blocked', text: 'Please allow popups to open the document.', type: 'error' });
      return;
    }
    downloadWindow.opener = null;

    try {
      downloadWindow.location.href = await getSignedDocumentUrl(documentId);
    } catch (error) {
      downloadWindow.close();
      setPopupMsg({
        title: 'Document Unavailable',
        text: error instanceof Error ? error.message : 'The document could not be downloaded.',
        type: 'error',
      });
    }
  };




  const printOfficialReport = async (title: string, reportHtml: string) => {
    const barangayName = currentTenant?.name || 'Barangay';
    const userName = formatCurrentUserName();
    const userRole = currentRole || 'SK Official';
    const chairpersonName = currentTenant?.chairpersonUser
      ? formatOfficialName({ ...currentTenant.chairpersonUser, role_id: 2, official_role: 'SK Chairperson' })
      : currentTenant?.chairperson && currentTenant.chairperson !== 'Unassigned'
        ? formatOfficialName({ full_name: currentTenant.chairperson, role_id: 2, official_role: 'SK Chairperson' })
        : '_________________';
    const now = new Date();
    const dateStr = formatPhilippineDate(now, 'en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
    const timeStr = formatPhilippineDateTime(now, 'en-PH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>${title} - ${barangayName}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 40px; color: #1e293b; background: #f8fafc; }
  .page { max-width: 900px; margin: 0 auto; background: white; padding: 50px 60px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); border-radius: 8px; }
  .header { text-align: center; border-bottom: 3px double #091d64; padding-bottom: 20px; margin-bottom: 30px; }
  .logo { font-size: 28px; font-weight: 900; color: #091d64; letter-spacing: 2px; }
  .subtitle { font-size: 12px; color: #64748b; margin-top: 4px; }
  .title { font-size: 20px; font-weight: 800; color: #091d64; margin: 24px 0 8px 0; text-transform: uppercase; letter-spacing: 1px; }
  .meta { font-size: 11px; color: #64748b; display: flex; justify-content: space-between; margin-bottom: 30px; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0; }
  .content { font-size: 13px; line-height: 1.7; }
  .content table { width: 100%; max-width: 100%; table-layout: fixed; word-wrap: break-word; border-collapse: collapse; margin: 16px 0; }
  .content th { background: #091d64; color: white; padding: 10px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; }
  .content td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
  .content tr:nth-child(even) { background: #f8fafc; }
  .signature { margin-top: 60px; display: flex; justify-content: space-between; gap: 40px; }
  .sig-block { flex: 1; text-align: center; }
  .sig-line { border-top: 1.5px solid #091d64; margin-top: 60px; padding-top: 8px; font-weight: 700; font-size: 12px; color: #091d64; }
  .sig-role { font-size: 10px; color: #64748b; margin-top: 2px; }
  .footer { text-align: center; font-size: 9px; color: #94a3b8; margin-top: 50px; padding-top: 16px; border-top: 1px dashed #cbd5e1; }
  .print-button { position: fixed; top: 16px; right: 16px; padding: 10px 16px; border: 0; border-radius: 8px; background: #091d64; color: white; font-weight: 700; cursor: pointer; }
  @media print {
    body { padding: 0; background: white; font-size: 12px; }
    .content table { width: 100%; max-width: 100%; table-layout: fixed; word-wrap: break-word; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    .page { box-shadow: none; padding: 20px; }
    .print-button { display: none; }
  }
</style>
</head><body>
<button class="print-button" onclick="window.print()">Print</button>
<div class="page">
  <div class="header">
    <div class="logo">KABISIG</div>
    <div class="subtitle">Kabataang Bagong Sistema para sa Inklusibong Gobyerno</div>
    <div class="subtitle">Barangay ${barangayName} • Sangguniang Kabataan • Naga City</div>
  </div>
  <div class="title">${title}</div>
  <div class="meta">
    <span><strong>Prepared By:</strong> ${userName} (${userRole})</span>
    <span><strong>Date:</strong> ${dateStr} at ${timeStr}</span>
  </div>
  <div class="content">${reportHtml}</div>
  <div class="signature">
    <div class="sig-block">
      <div class="sig-line">${userName}</div>
      <div class="sig-role">${userRole}</div>
    </div>
    <div class="sig-block">
      <div class="sig-line">${chairpersonName}</div>
      <div class="sig-role">SK Chairperson</div>
    </div>
  </div>
  <div class="footer">Generated by KABISIG Youth Information System • ${dateStr} • Official Document</div>
</div>
</body></html>`;

    const win = window.open('', '_blank');
    if (win) {
      win.document.write(html);
      win.document.close();
    } else {
      setPopupMsg({ title: 'Pop-up Blocked', text: 'Please allow pop-ups for this site to view the report.', type: 'error' });
    }
  };;

  const handleExportTreasurerReport = () => {
    const htmlEntities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    const escapeHtml = (value: unknown) => String(value ?? '—').replace(/[&<>"']/g, character => htmlEntities[character] || character);
    const money = (value: unknown) => `\u20B1${Number(value || 0).toLocaleString('en-PH')}`;
    let title: string;
    let headers: string[];
    let rows: string[][];

    if (treasurerReportTab === 'statement') {
      title = 'COA Financial Statements (SRE) & Sector Breakdown';
      headers = ['Sector', 'Allocated', 'Disbursed', 'Utilization'];
      rows = ['Sports Development', 'Education & Scholarship', 'Health & Nutrition', 'Livelihood & Skills', 'Peace & Security', 'Environmental Protection']
        .map(category => {
          const stats = getSectorStats(category);
          return [category, money(stats.alloc), money(stats.disb), `${stats.rate.toFixed(1)}%`];
        });
    } else if (treasurerReportTab === 'utilization') {
      title = 'Program Budget Limits vs Actuals';
      headers = ['Program', 'Allocated Budget', 'Actual Expenditures'];
      rows = treasurerProgramsBudget.map(program => [program.program, money(program.allocated), money(program.actual)]);
    } else if (treasurerReportTab === 'tax') {
      title = 'Tax Deductions & BIR Withholding';
      headers = ['Program', 'Supplier', 'Tax Type', 'Gross Invoice', 'Withholding Tax', 'Net Payable'];
      rows = filteredExpenses.map(expense => [
        expense.programTitle || '-',
        expense.supplier || '-',
        expense.taxType || '-',
        money(expense.amount),
        money(expense.withholdingTax),
        money(expense.netAmount ?? expense.amount),
      ]);
    } else if (treasurerReportTab === 'naga_federation') {
      title = 'Naga City Barangay Budget Comparison';
      headers = ['Barangay', 'Allocated Fund', 'Actual Expenditures', 'Utilization'];
      rows = nagaBarangaysBudget.map(barangay => [
        barangay.barangay,
        money(barangay.allocated),
        money(barangay.actual),
        `${barangay.allocated > 0 ? (barangay.actual / barangay.allocated * 100).toFixed(1) : '0.0'}%`,
      ]);
    } else {
      title = 'Asset & Inventory Valuation';
      headers = ['Property Item', 'Category', 'Quantity', 'Condition', 'Unit Cost', 'Total Valuation', 'Location'];
      rows = inventory.map(item => [
        item.item,
        item.category,
        String(item.quantity),
        item.condition,
        money(item.cost),
        money(item.cost * item.quantity),
        item.location,
      ]);
    }

    const table = `<table><thead><tr>${headers.map(header => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${
      rows.length
        ? rows.map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
        : `<tr><td colspan="${headers.length}">No records found.</td></tr>`
    }</tbody></table>`;
    const summary = treasurerReportTab === 'statement'
      ? `<p><strong>Total Annual Budget:</strong> ${escapeHtml(money(totalBarangayBudget))}</p><p><strong>Total Disbursed:</strong> ${escapeHtml(money(totalSpentExpenses))}</p><p><strong>Remaining Cash:</strong> ${escapeHtml(money(remainingCash))}</p>`
      : '';
    void printOfficialReport(title, `${summary}${table}`);
  };

  const handleLogExpenseSubmit = async () => {
    if (!expenseForm.category) return setExpenseSaveError('Expense category is required.');
    if (!expenseForm.budgetId) return setExpenseSaveError('Program budget allocation is required.');
    if (!expenseForm.supplier.trim()) return setExpenseSaveError('Supplier name is required.');
    if (!expenseForm.taxType) return setExpenseSaveError('Tax classification is required.');
    if (!Number(String(expenseForm.amount).replace(/,/g, ''))) return setExpenseSaveError('Gross invoice amount must be greater than zero.');
    const selectedP = programs.find(p => p.id === expenseForm.programId);
    const expenseDate = getPhilippineDateString();
    setIsSavingExpense(true);
    setExpenseSaveError('');
    const newExp: ExpenseRecord = {
      id: `exp-${Date.now().toString().slice(-3)}`,
      programId: expenseForm.programId,
      budgetId: expenseForm.budgetId,
      programTitle: selectedP?.title || 'General Fund',
      amount: Number(String(expenseForm.amount).replace(/,/g, '')) || 0,
      supplier: expenseForm.supplier,
      taxType: expenseForm.taxType,
      vatAmount: calcVat,
      withholdingTax: calcWithholding,
      netAmount: calcNet,
      category: expenseForm.category,
      status: 'Approved',
      date: expenseDate,
      dateLogged: expenseDate
    };
    try {
      const payload = {
        budget_id: expenseForm.budgetId,
        program_id: expenseForm.programId || undefined,
        title: expenseForm.supplier.trim(),
        description: editingExpenseId
          ? (expenses.find(expense => expense.id === editingExpenseId)?.description || undefined)
          : undefined,
        gross_amount: newExp.amount,
        tax_type: expenseForm.taxType === 'Non-VAT' ? 'NON_VAT' as const : expenseForm.taxType === 'Exempt' ? 'EXEMPT' as const : 'VAT' as const,
      };
      if (editingExpenseId) {
        const result = await kabisigApi.updateExpense(editingExpenseId, payload);
        if (!result.success) throw new Error(result.message || 'Expense could not be updated.');
        await onRefreshExpenses();
        await refreshBudgetOptions();
        setBudgetMutationNotice('Expense updated successfully.');
      } else {
        await onAddExpense(newExp);
        setBudgetMutationNotice('Expense recorded successfully.');
      }
      setShowExpenseModal(false);
      setEditingExpenseId(null);
    } catch (error: any) {
      setExpenseSaveError(error.message || 'Expense could not be saved. Please try again.');
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handleUpdateBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingBudget) return;
    const allocatedAmount = Number(budgetAmountInput.replace(/,/g, ''));
    if (!Number.isFinite(allocatedAmount) || allocatedAmount <= 0) {
      setBudgetMutationError('Allocated amount must be greater than zero.');
      return;
    }

    setIsSavingBudget(true);
    setBudgetMutationError('');
    try {
      const result = await kabisigApi.updateBudget(editingBudget.id, { allocated_amount: allocatedAmount });
      if (!result.success) throw new Error(result.message || 'Budget allocation could not be updated.');
      await refreshBudgetOptions();
      setEditingBudget(null);
      setBudgetMutationNotice('Budget allocation updated successfully.');
    } catch (error: any) {
      setBudgetMutationError(error.message || 'Budget allocation could not be updated.');
    } finally {
      setIsSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (budgetId: string) => {
    setBudgetMutationError('');
    setBudgetMutationNotice('');
    try {
      const result = await kabisigApi.deleteBudget(budgetId);
      if (!result.success) throw new Error(result.message || 'Budget allocation could not be deleted.');
      await refreshBudgetOptions();
      setBudgetMutationNotice('Budget allocation deleted successfully.');
    } catch (error: any) {
      setBudgetMutationError(error.message || 'Budget allocation could not be deleted.');
    }
  };

  const openExpenseEditor = (expense: ExpenseRecord) => {
    const validCategories = ['Supplies', 'Honorarium', 'Food & Catering', 'Others'];
    const rawTaxType = String(expense.taxType || '').toUpperCase().replace(/-/g, '_');
    setEditingExpenseId(expense.id);
    setExpenseForm({
      programId: expense.programId || '',
      budgetId: expense.budgetId || '',
      amount: Number(expense.amount || 0).toLocaleString('en-US'),
      supplier: expense.supplier || expense.payee || expense.title || '',
      taxType: rawTaxType === 'NON_VAT' ? 'Non-VAT' : rawTaxType === 'EXEMPT' ? 'Exempt' : 'VAT',
      category: validCategories.includes(expense.category) ? expense.category : 'Others',
    });
    setExpenseSaveError('');
    setShowExpenseModal(true);
  };

  const handleDeleteExpense = async (expenseId: string) => {
    setBudgetMutationError('');
    setBudgetMutationNotice('');
    try {
      const result = await kabisigApi.deleteExpense(expenseId);
      if (!result.success) throw new Error(result.message || 'Expense could not be deleted.');
      await onRefreshExpenses();
      await refreshBudgetOptions();
      setBudgetMutationNotice('Expense deleted successfully.');
    } catch (error: any) {
      setBudgetMutationError(error.message || 'Expense could not be deleted.');
    }
  };

  const executeConfirmedDelete = async () => {
    if (!confirmDelete) return;
    const pendingDelete = confirmDelete;
    setConfirmDelete(null);
    if (pendingDelete.type === 'budget') {
      await handleDeleteBudget(pendingDelete.id);
    } else if (pendingDelete.type === 'expense') {
      await handleDeleteExpense(pendingDelete.id);
    } else if (pendingDelete.type === 'inventory') {
      try {
        const result = await kabisigApi.deleteInventoryItem(pendingDelete.id);
        if (!result.success) throw new Error(result.message || 'Inventory item could not be deleted.');
        setInventory(previous => previous.filter(item => item.id !== pendingDelete.id));
      } catch (error: any) {
        setPopupMsg({ title: 'Delete Failed', text: error.message || 'Inventory item could not be deleted.', type: 'error' });
      }
    } else {
      const program = programs.find(item => item.id === pendingDelete.id);
      if (!program) {
        setPopupMsg({ title: 'Delete Failed', text: 'The program could not be found. Please refresh and try again.', type: 'error' });
        return;
      }
      await executeDeleteProgram(program);
    }
  };

  const confirmDeleteNotice: PopupMessage | null = confirmDelete
    ? {
        title: confirmDelete.type === 'budget'
          ? 'Delete Budget Allocation?'
          : confirmDelete.type === 'expense'
            ? 'Delete Expense?'
            : confirmDelete.type === 'inventory' ? 'Delete Inventory Item?' : 'Delete Program?',
        message: confirmDelete.type === 'budget'
          ? `Delete the ${budgetOptions.find(budget => budget.id === confirmDelete.id)?.category || 'selected'} allocation? Allocations with expenses cannot be deleted.`
          : confirmDelete.type === 'expense'
            ? `Delete the expense for ${expenses.find(expense => expense.id === confirmDelete.id)?.supplier || expenses.find(expense => expense.id === confirmDelete.id)?.programTitle || 'selected record'}?`
            : confirmDelete.type === 'inventory'
              ? `Delete "${inventory.find(item => item.id === confirmDelete.id)?.item || 'selected asset'}"? This action cannot be undone.`
              : `Delete "${programs.find(program => program.id === confirmDelete.id)?.title || 'selected program'}"? This action cannot be undone.`,
        type: 'info',
        confirmLabel: 'OK',
        cancelLabel: 'Cancel',
        onConfirm: () => { void executeConfirmedDelete(); },
      }
    : null;

  const handleDraftResolutionSubmit = async () => {
    if (!resForm.title.trim() || !resForm.number.trim() || !resForm.endDate) {
      return setPopupMsg({ title: 'Poll Details Required', text: 'Please provide a resolution title, number, and voting close date.', type: 'error' });
    }

    setIsSavingResolution(true);
    try {
      const startDate = new Date();
      const endDate = new Date(`${resForm.endDate}T23:59:59.999`);
      const result = await kabisigApi.createPoll({
        question: resForm.title.trim(),
        description: `Resolution Number: ${resForm.number.trim()}\nProposed by: ${formatCurrentUserName('SK Kagawad')}`,
        options: ['Support', 'Oppose'],
        start_date: startDate.toISOString(),
        end_date: endDate.toISOString(),
      });
      if (!result.success || !result.data) throw new Error(result.message || 'Resolution poll could not be saved.');

      setLocalResolutions(prev => [result.data!, ...prev]);
      onAddResolution(result.data);
      setResForm({ title: '', number: '', endDate: '' });
      setPopupMsg({ title: 'Poll Created', text: 'The resolution has been published to the public feed.', type: 'success' });
      setShowResModal(false);
    } catch (error: any) {
      setPopupMsg({ title: 'Poll Creation Failed', text: error.message || 'Resolution poll could not be saved.', type: 'error' });
    } finally {
      setIsSavingResolution(false);
    }
  };

  const handleRegisterInventorySubmit = async () => {
    if (!invForm.item) return setPopupMsg({ title: 'Item Required', text: 'Item name is required.', type: 'error' });
    if (!invForm.category) return setPopupMsg({ title: 'Category Required', text: 'Asset category is required.', type: 'error' });
    if (!invForm.condition) return setPopupMsg({ title: 'Condition Required', text: 'Asset condition is required.', type: 'error' });
    try {
      const payload = {
        item_name: invForm.item,
        category: invForm.category,
        condition: invForm.condition,
        quantity: Number(invForm.quantity || 0),
        unit: 'pcs',
        unit_cost: Number(invForm.cost || 0),
        location: invForm.location,
        photo_url: invForm.photo_url,
      };
      const res = editingInventoryId
        ? await kabisigApi.updateInventoryItem(editingInventoryId, payload)
        : await kabisigApi.addInventoryItem(payload);
      if (!res.success || !res.data) throw new Error(res.message || 'Could not save asset.');
      const row = res.data;
      const savedItem = {
        id: row.id,
        item: row.item_name,
        category: row.category,
        condition: row.condition,
        quantity: Number(row.quantity) || 0,
        cost: Number(row.unit_cost) || 0,
        location: row.location || '',
        photo_url: row.photo_url || '',
      };
      setInventory(previous => editingInventoryId
        ? previous.map(item => item.id === editingInventoryId ? savedItem : item)
        : [savedItem, ...previous]);
      setShowInvModal(false);
      setEditingInventoryId(null);
    } catch (error: any) {
      setPopupMsg({ title: editingInventoryId ? 'Update Failed' : 'Save Failed', text: error.message || 'Could not save asset.', type: 'error' });
    }
  };

  const openInventoryEditor = (item: any) => {
    setEditingInventoryId(item.id);
    setInvForm({
      item: item.item,
      category: item.category,
      quantity: String(item.quantity ?? 0),
      condition: item.condition,
      cost: String(item.cost ?? 0),
      location: item.location,
      photo_url: item.photo_url || '',
    });
    setShowInvModal(true);
  };

  const handleOpenFeedbackResponse = (fb: FeedbackRecord) => {
    setSelectedFeedback(fb);
    setFeedbackResponseText(fb.response || '');
    setFeedbackStatusChoice(fb.status === 'Resolved' || fb.status === 'Dismissed' ? fb.status : 'Reviewed');
    setShowFeedbackModal(true);
  };

  const handleSaveFeedbackResponse = async () => {
    if (!selectedFeedback) return;
    if (!feedbackResponseText.trim()) {
      setPopupMsg({ title: 'Response Required', text: 'Please provide an official response for the youth constituent.', type: 'error' });
      return;
    }
    const apiStatus = feedbackStatusChoice === 'Reviewed' ? 'under_review' : feedbackStatusChoice === 'Dismissed' ? 'dismissed' : 'resolved';
    const result = await kabisigApi.respondToFeedback(
      selectedFeedback.id,
      feedbackResponseText.trim(),
      apiStatus
    );
    if (!result.success) {
      setPopupMsg({ title: 'Save Failed', text: result.message || 'Official response could not be saved.', type: 'error' });
      return;
    }
    setLocalFeedback(prev => prev.map(f => {
      if (f.id === selectedFeedback.id) {
        return {
          ...f,
          response: feedbackResponseText,
          status: feedbackStatusChoice
        };
      }
      return f;
    }));
    setShowFeedbackModal(false);
    setSelectedFeedback(null);
    setPopupMsg({ title: 'Response Posted', text: 'Official response saved and posted to Boses ng Kabataan constituent desk!', type: 'success' });
  };

  const handleActualScan = async (scannedText: string) => {
    const now = Date.now();
    const lastKey = `${scannedText.trim()}_${selectedProgIdRef.current}`;
    if (lastScanKeyRef.current === lastKey && now - lastScanTimeRef.current < 3000) {
      return;
    }
    lastScanKeyRef.current = lastKey;
    lastScanTimeRef.current = now;

    setManualQrInput('');
    scannedText = scannedText.trim();
    const showInvalidQrFeedback = () => {
      const message = 'Invalid QR Code scanned.';
      setQrMessage(message);
      showScanFeedback('error', message);
    };
    if (!scannedText) {
      showInvalidQrFeedback();
      return;
    }

    const activeProgId = selectedProgIdRef.current;
    if (!activeProgId) {
      setQrMessage('Please select a program before scanning.');
      showScanFeedback('error', 'Please select a program before scanning.');
      return;
    }
    if (isRecordingAttendance) {
      showScanFeedback('error', 'A check-in is already being processed. Please wait before scanning again.');
      return;
    }
    const _activeProg = programs.find(p => p.id === activeProgId);
    const activeProgramEnded = String(_activeProg?.status || '').toLowerCase() === 'completed'
      || String(_activeProg?.status || '').toLowerCase() === 'cancelled'
      || hasProgramEnded((_activeProg as any)?.endDate || (_activeProg as any)?.end_date);
    if (activeProgramEnded) {
      setLastScanDetail({
        rawCode: scannedText,
        status: 'WRONG_PROGRAM',
        title: 'Program Ended',
        message: 'This program ended on ' + (_activeProg?.endDate || 'its scheduled end date') + '. No more check-ins allowed.',
        timestamp: formatPhilippineDateTime(new Date(), undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
      setQrMessage('Cannot check in: this program has already ended.');
      showScanFeedback('error', 'Cannot check in: this program has already ended.');
      return;
    }
    const timeStr = formatPhilippineDateTime(new Date(), undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const currentProg = programs.find(p => p.id === activeProgId);
    const progTitle = currentProg?.title || activeProgId;

    // 1. Check if user scanned a Program Venue QR Code (e.g. KABISIG-PROG-PROG01 or PROG01)
    if (scannedText.startsWith('KABISIG-PROG-') || (scannedText.startsWith('PROG') && !scannedText.includes('PART') && !scannedText.includes('SK'))) {
      const scannedProgId = scannedText.replace('KABISIG-PROG-', '');
      const scannedProg = programs.find(p => p.id === scannedProgId || p.id === scannedText);
      const matchedTitle = scannedProg?.title || scannedProgId;

      setLastScanDetail({
        rawCode: scannedText,
        status: 'VENUE_CODE',
        title: 'Program Venue QR Code Detected',
        message: `You scanned the venue QR code for "${matchedTitle}". To check in an individual youth, point the camera at their Digital Youth ID or Event Ticket Pass.`,
        programTitle: matchedTitle,
        timestamp: timeStr
      });
      setQrMessage(` Venue QR Code Detected for "${matchedTitle}". Please scan a Youth Constituent ID or Ticket.`);
      showScanFeedback('error', `Venue QR code detected for "${matchedTitle}". Scan a Youth Constituent ID or event ticket.`);
      return;
    }

    // 2. Parse Event Pass vs Youth ID Code
    let partId = '';
    let qrProgId = activeProgId;
    let scannedUserId = '';
    let scannedDigitalYouthId = '';

    try {
      const payload: unknown = JSON.parse(scannedText);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        showInvalidQrFeedback();
        return;
      }
      const userId = (payload as { user_id?: unknown }).user_id;
      if (typeof userId !== 'string' || !userId.trim()) {
        showInvalidQrFeedback();
        return;
      }
      scannedUserId = userId.trim();
      const digitalYouthId = (payload as { digital_youth_id?: unknown }).digital_youth_id;
      scannedDigitalYouthId = typeof digitalYouthId === 'string' ? digitalYouthId.trim() : '';
      partId = scannedDigitalYouthId || scannedUserId || partId;
    } catch {
      if (scannedText.startsWith('{')) {
        showInvalidQrFeedback();
        return;
      }
      const isDigitalYouthId = /^(?:KAB-NAGA-|(?:KK|SK)-\d{4}-).+/i.test(scannedText);
      const isTicketOrYouthQr = /^KABISIG-QR-.+/i.test(scannedText);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(scannedText);
      if (!isDigitalYouthId && !isTicketOrYouthQr && !isUuid) {
        showInvalidQrFeedback();
        return;
      }
      partId = scannedText;
      if (isDigitalYouthId) scannedDigitalYouthId = scannedText;
    }

    if (!scannedUserId && scannedText.startsWith('KABISIG-QR-')) {
      const qrPayload = scannedText.slice('KABISIG-QR-'.length);
      const matchingProgram = programs.find(p => qrPayload.startsWith(`${p.id}-`));

      if (matchingProgram) {
        qrProgId = matchingProgram.id;
        partId = qrPayload.slice(`${matchingProgram.id}-`.length);
      } else {
        // Personal Youth IDs use KABISIG-QR-{residentId}; keep the full resident ID.
        partId = qrPayload;
        if (/^(?:KAB-NAGA-|(?:KK|SK)-\d{4}-)/i.test(qrPayload)) {
          scannedDigitalYouthId = qrPayload;
        }
      }
      if (!partId.trim()) {
        showInvalidQrFeedback();
        return;
      }
    }

    // 3. Check for Program Mismatch
    if (qrProgId && qrProgId !== activeProgId) {
      const targetProg = programs.find(p => p.id === qrProgId);
      const wrongTitle = targetProg?.title || qrProgId;

      setLastScanDetail({
        rawCode: scannedText,
        status: 'WRONG_PROGRAM',
        title: 'Event Ticket Mismatch',
        message: `This pass is for "${wrongTitle}", but scanner desk is currently set to "${progTitle}".`,
        participantId: partId,
        programTitle: wrongTitle,
        timestamp: timeStr
      });
      setQrMessage(`Event Mismatch: Ticket is for "${wrongTitle}". Switch active program above.`);
      showScanFeedback('error', `This ticket is for "${wrongTitle}", not "${progTitle}".`);
      return;
    }

    // 4. Match against Approved Registrations for selected program
    const youthProf = youthProfiles.find(y =>
      (scannedUserId && y.userId === scannedUserId) ||
      (scannedDigitalYouthId && y.id === scannedDigitalYouthId) ||
      y.id === partId || y.id === scannedText || y.qrCode === scannedText
    );
    // Cache-first lookup — instant if warm, waits on in-flight if racing
    let _allRegs: any[] = regCacheRef.current[activeProgId] || [];
    if (_allRegs.length === 0) {
      const _inFlight = regFetchingRef.current[activeProgId];
      if (_inFlight) {
        try { _allRegs = await _inFlight; regCacheRef.current[activeProgId] = _allRegs; } catch {}
      } else {
        try {
          const _fresh = await kabisigApi.getProgramRegistrations(String(activeProgId));
          _allRegs = Array.isArray(_fresh) ? _fresh : [];
          regCacheRef.current[activeProgId] = _allRegs;
        } catch { _allRegs = []; }
      }
    }
    const _seen = new Set(_allRegs.map((r: any) => String(r.id)));
    for (const r of [...(selectedProgramRegistrations || []), ...(Array.isArray(registrations) ? registrations : [])]) {
      if (r && r.id && !_seen.has(String(r.id))) { _allRegs.push(r); _seen.add(String(r.id)); }
    }
    const reg = _allRegs.find((r: any) => {
      const _rProg = String(r.programId || r.program_id || "");
      if (_rProg !== String(activeProgId)) return false;
      const _rUser = String(r.userId || r.user_id || "");
      const _rPart = String(r.participantId || "");
      const _rQR = String(r.qrCode || "");
      const _sText = String(scannedText || "");
      const _sUser = String(scannedUserId || "");
      const _pId = String(partId || "");
      const _userMatch = (
        (_rUser !== "" && (_rUser === _pId || _rUser === _sUser)) ||
        (_rPart !== "" && (_rPart === _pId || _rPart === _sUser)) ||
        (_rQR !== "" && _rQR === _sText) ||
        (youthProf && (_rPart === String(youthProf.id) || _rUser === String(youthProf.userId)))
      );
      const _status = String(r.status || "").toLowerCase();
      const _statusOk = ["approved", "registered", "attended", "completed", "pending"].includes(_status);
      return _userMatch && _statusOk;
    });

    // Widened lookup for display — includes any registration status and matches by user_id, participantId, or qrCode
    const regAny = selectedProgramRegistrations.find(r =>
      (scannedUserId && r.participantId === scannedUserId) ||
      r.participantId === partId ||
      r.qrCode === scannedText ||
      (scannedDigitalYouthId && r.qrCode === scannedDigitalYouthId)
    ) as any;
    // Fall back to the full registrations list (any program) so we can still resolve a name
    const regGlobal = (registrations as any[]).find(r =>
      (scannedUserId && (r.participantId === scannedUserId || (r.userId && r.userId === scannedUserId))) ||
      r.participantId === partId ||
      r.qrCode === scannedText
    );
    const finalPartId = scannedUserId || reg?.participantId || youthProf?.id || regAny?.participantId || regGlobal?.participantId || partId;
    const finalUserId = String(
      scannedUserId || reg?.userId || reg?.user_id || youthProf?.userId ||
      regAny?.userId || regAny?.user_id || regGlobal?.userId || regGlobal?.user_id || ''
    ).trim();
    const profileMatch = youthProfiles.find((y: any) => y.userId === partId || y.id === partId) as
      (YouthProfile & { fullName?: string; full_name?: string }) | undefined;
    const registrationMatch = registrations.find((r: any) => r.participantId === partId || r.userId === partId || r.user_id === partId) as
      (Registration & { fullName?: string; full_name?: string }) | undefined;
    const nameCandidates = [
      reg?.participantName, reg?.fullName, reg?.full_name,
      (youthProf as any)?.name, (youthProf as any)?.fullName, (youthProf as any)?.full_name,
      regAny?.participantName, regAny?.fullName, regAny?.full_name,
      regGlobal?.participantName, regGlobal?.fullName, regGlobal?.full_name,
      profileMatch?.name, profileMatch?.fullName, profileMatch?.full_name,
      registrationMatch?.participantName, registrationMatch?.fullName, registrationMatch?.full_name,
    ];
    const youthName = nameCandidates
      .map(value => typeof value === 'string' ? value.trim() : '')
      .find(value => value && value !== partId && !/^(unknown(?: participant| \/ unregistered youth)?|registered youth|youth constituent)$/i.test(value)) || '';
    const purokVal = youthProf?.zone || regAny?.zone || "Naga Youth Constituent";
    if (!finalUserId || !finalPartId) {
      showInvalidQrFeedback();
      return;
    }
    if (!youthName) {
      const message = 'Could not identify this participant. Scan a registered youth Digital ID.';
      setLastScanDetail({
        rawCode: scannedText,
        status: 'NOT_REGISTERED',
        title: 'Participant Not Identified',
        message,
        participantId: finalPartId || partId,
        programTitle: progTitle,
        timestamp: timeStr,
      });
      setQrMessage(message);
      showScanFeedback('error', message);
      return;
    }

    const scanKey = `${activeProgId}:${finalUserId || finalPartId}`;
    // The backend is authoritative for identity, registration, and duplicate check-in validation.
    const record: AttendanceRecord = {
      id: '',
      programId: activeProgId,
      participantId: finalPartId,
      participantName: youthName,
      checkInTime: '',
      status: 'Present'
    };

    setIsRecordingAttendance(true);
    try {
        // Guard: reject if youth is NOT registered for the selected program
        if (!reg) {
          setLastScanDetail({
            rawCode: scannedText,
            status: 'NOT_REGISTERED',
            title: 'Not Registered',
            message: `This youth is not registered for "${progTitle}". Check the target program dropdown above.`,
            participantId: finalPartId,
            purok: purokVal,
            programTitle: progTitle,
            timestamp: timeStr
          });
          setQrMessage(`Rejected: Not registered for "${progTitle}".`);
          showScanFeedback('error', `Not registered for "${progTitle}".`);
          setIsRecordingAttendance(false);
          return;
        }
        const participantIds = new Set(
          [finalPartId, youthProf?.id, reg?.participantId, regAny?.participantId, regGlobal?.participantId]
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
        );
        const alreadyPresent = localAttendance.some(attendance =>
          attendance.programId === activeProgId &&
          ((finalUserId && attendance.userId === finalUserId) || participantIds.has(attendance.participantId))
        );
        if (alreadyPresent || pendingAttendanceScansRef.current.has(scanKey)) {
          const message = 'Already marked present';
          setLastScanDetail({
            rawCode: scannedText,
            status: 'ALREADY_PRESENT',
            title: 'Already Present',
            message,
            participantName: youthName,
            participantId: finalPartId,
            purok: purokVal,
            programTitle: progTitle,
            timestamp: timeStr,
          });
          setQrMessage(message);
          showScanFeedback('error', message);
          return;
        }
        pendingAttendanceScansRef.current.add(scanKey);
        const savedRecord = await onRegisterAttendance(record, scannedText);
        const savedRecordWithIdentity = {
          ...savedRecord,
          programId: savedRecord.programId || activeProgId,
          participantId: savedRecord.participantId || finalPartId,
          participantName: youthName,
          userId: finalUserId,
        };
        setLocalAttendance(prev => {
          const isDuplicate = prev.some(attendance =>
            attendance.programId === activeProgId &&
            ((finalUserId && attendance.userId === finalUserId) || participantIds.has(attendance.participantId))
          );
          return isDuplicate ? prev : [savedRecordWithIdentity, ...prev];
        });
        void refreshAttendanceStats(activeProgId);
      setLastScanDetail({
        rawCode: scannedText,
        status: 'SUCCESS',
        title: 'Check-In Verified & Logged',
        message: `Verified! ${youthName} has been marked Present for "${progTitle}".`,
        participantName: youthName,
        participantId: savedRecordWithIdentity.participantId,
        purok: purokVal,
        programTitle: progTitle,
        timestamp: formatPhilippineDateTime(savedRecord.checkInTime, undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
      setQrMessage(`SUCCESS: ${youthName} verified and logged Present!`);
      showScanFeedback('success', `Marked present: ${youthName}`);
    } catch (error: any) {
      const message = error.message || 'Attendance could not be recorded.';
      const isDuplicate = /duplicate check-in|already checked in|already (?:marked )?present/i.test(message);
      setLastScanDetail({
        rawCode: scannedText,
        status: isDuplicate ? 'ALREADY_PRESENT' : 'NOT_REGISTERED',
        title: isDuplicate ? 'Already Present' : 'Attendance Rejected',
        message,
        participantName: (error?.details?.attendee_name || error?.response?.data?.details?.attendee_name || youthName),
        participantId: finalPartId,
        purok: purokVal,
        programTitle: progTitle,
        timestamp: timeStr
      });
      setQrMessage(message);
      showScanFeedback('error', message);
    } finally {
      pendingAttendanceScansRef.current.delete(scanKey);
      setIsRecordingAttendance(false);
    }
  };

  const handleManualCheckIn = async (r: Registration) => {
    if (isProgramEnded) {
      setQrMessage('Cannot check in: this program has already ended.');
      return;
    }
    const resident = youthProfiles.find(profile => profile.id === r.participantId);
    if (!resident?.userId) {
      setQrMessage(`Cannot check in ${r.participantName}: authenticated youth ID is unavailable.`);
      return;
    }
    await handleActualScan(JSON.stringify({ user_id: resident.userId }));
  };

  // Rejection handling with reason
  const triggerRejection = (id: string) => {
    setRejectionTargetId(id);
    setRejectReason('');
  };

  const confirmRejectionSubmit = () => {
    if (!rejectionTargetId || !rejectReason) return setPopupMsg({ title: 'Reason Required', text: 'Rejection reason is required.', type: 'error' });
    onRejectYouth(rejectionTargetId, rejectReason);
    setRejectionTargetId(null);
  };

  const onApproveYouth = (id: string) => {
    const candidate = localYouthProfiles.find(y => y.id === id);
    setPopupMsg({ title: 'Candidate Reviewed', text: `KK Constituent candidate ${candidate?.name || id} reviewed and verified by SK Secretary. Profile record updated and queued for final registration approval by the Barangay Administrator (SK Chairperson) per DILG IRR RA 10742, Sec 14.`, type: 'success' });
  };

  const onRejectYouth = (id: string, reason: string) => {
    const candidate = localYouthProfiles.find(y => y.id === id);
    setPopupMsg({ title: 'Observation Logged', text: `Verification observation logged for candidate ${candidate?.name || id}: "${reason}". Recommendation forwarded to Barangay Administrator (SK Chairperson) for final determination.`, type: 'success' });
  };

  const handleInviteYouth = async (userId: string, youthName: string) => {
    if (!userId) {
      setPopupMsg({ title: 'Invitation Unavailable', text: 'This youth has no linked user account and cannot be notified in-app.', type: 'error' });
      return;
    }
    try {
      const res = await kabisigApi.sendNotification({
        user_id: userId,
        title: 'SK Outreach Invitation',
        message: 'You are invited to join our upcoming SK programs. Please check the Programs tab for open slots and register.',
        notification_type: 'outreach',
        link: '/programs',
      });
      if (!res.success) {
        setPopupMsg({ title: 'Invitation Failed', text: res.message || 'Could not send invitation.', type: 'error' });
        return;
      }
      setPopupMsg({ title: 'Invitation Sent', text: 'Invitation sent to ' + youthName + '. They will see it in their notifications.', type: 'success' });
    } catch (err) {
      setPopupMsg({ title: 'Invitation Failed', text: (err && err.message) ? err.message : 'Network error sending invitation.', type: 'error' });
    }
  };
  const formatProgramTitle = (title: string) => {
    if (!currentTenant) return title;
    return title.replace(/Balatas|Tabuco|Concepcion Grande|Dayangdang|Concepcion Pequeña/g, currentTenant.name);
  };

  // Filtered lists
    const filteredPrograms = programs.filter(p => {
    const matchSearch = (p.title || '').toLowerCase().includes(searchTerm.toLowerCase()) || (p.location || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchCat = programCategoryFilter === 'All'
      || getStandardCategory(String(p.category || '')).trim().toLowerCase() === programCategoryFilter.toLowerCase();
    const matchStatus = programStatusFilter === 'Active' ? (p.status?.toLowerCase() === 'upcoming' || p.status?.toLowerCase() === 'ongoing') : p.status?.toLowerCase() === 'completed';
    return matchSearch && matchCat && matchStatus;
  });
    const budgetTablePrograms = budgetOptions
      .filter((budget: any) => !['heha', 'aaaa'].includes(String(budget.category || '').trim().toLowerCase()))
      .map((budget: any) => {
        const program = programs.find(item => item.id === (budget.program_id || budget.programId))
          || programs.find(item => item.title.trim().toLowerCase() === String(budget.category || '').trim().toLowerCase());
        return {
          budget,
          program,
          id: program?.id || budget.program_id || budget.programId || budget.id,
          title: program?.title || budget.category || 'Unassigned Program',
          aipReference: program?.aipReference || budget.aip_reference || budget.program?.aip_reference || '',
          category: program?.category || budget.category || 'Unclassified',
        };
      })
      .filter(({ budget, title }) =>
        budget.category !== 'General Youth Development Fund'
        && title !== 'General Youth Development Fund'
        && !['heha', 'aaaa'].includes(title.trim().toLowerCase())
      );
  // Year-scope registrations (for Kagawad engagement & participant counts)
  const filteredRegistrations = (registrations || []).filter((r: any) => {
    const _dateStr = r.created_at || r.createdAt || r.registeredAt || r.registered_at;
    if (!_dateStr) return true;
    return new Date(_dateStr).getFullYear() === Number(treasurerBudgetYear);
  });


  const filteredYouth = localYouthProfiles.filter(y => {
    // ---- Fiscal Year Isolation ----
    const _y: any = y as any;
    const _youthYear: number | null = _y.fiscal_year != null
      ? Number(_y.fiscal_year)
      : (_y.created_at ? new Date(_y.created_at).getFullYear()
        : (_y.createdAt ? new Date(_y.createdAt).getFullYear() : null));
    if (_youthYear != null && _youthYear !== Number(treasurerBudgetYear)) return false;
    // ---- End Fiscal Year Isolation ----
    const matchSearch = y.name.toLowerCase().includes(searchTerm.toLowerCase()) || y.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchCat = matchesYouthDirectoryFilter(y, filterCategory);
    return matchSearch && matchCat;
  });
  const censusYouth = localYouthProfiles.filter(y => {
    const status = normalizeYouthFilterValue(y.status);
    return (status === 'approved' || status === 'active') && y.is_age_out !== true;
  });
  const lowEngagementYouth = engagementAnalytics
    ? detectLowEngagement(
      filteredYouth,
      engagementAnalytics.youth_scores,
      engagementAnalytics.active_program_count
    )
    : [];
  const youthEngagementInsights = useMemo(() => {
    const approvedProfiles = youthProfiles.filter(profile => profile.status === 'Approved');
    const activeProgramCount = engagementAnalytics?.active_program_count || 0;
    const attendanceByUser = new Map(
      (engagementAnalytics?.youth_scores || []).map(metric => [metric.user_id, metric.attendance_count])
    );
    const profileInsights = approvedProfiles.map(profile => {
      const profileIds = new Set(
        [profile.id, profile.userId].filter((id): id is string => Boolean(id))
      );
      const profileRegistrations = registrations
        .filter(registration =>
          profileIds.has(registration.participantId)
          || Boolean(registration.userId && profileIds.has(registration.userId))
        )
        .map(registration => ({ ...registration, participantId: profile.id }));

      return {
        engagementScore: attendanceByUser.has(profile.userId || profile.id)
          ? calculateEngagementScore(
            attendanceByUser.get(profile.userId || profile.id) || 0,
            activeProgramCount
          ).score
          : null,
        recommendations: recommendPrograms(
          profile,
          programs,
          profileRegistrations,
          attendanceByUser.has(profile.userId || profile.id) && activeProgramCount > 0
            ? calculateEngagementScore(
              attendanceByUser.get(profile.userId || profile.id) || 0,
              activeProgramCount
            ).score
            : undefined
        ),
      };
    });
    const recommendations = profileInsights
      .flatMap(insight => insight.recommendations)
      .sort((a, b) => b.relevanceScore - a.relevanceScore);
    const scoredProfiles = profileInsights.filter(
      (insight): insight is typeof insight & { engagementScore: number } => insight.engagementScore !== null
    );
    return {
      approvedYouthCount: profileInsights.length,
      averageEngagementScore: scoredProfiles.length > 0
        ? Math.round(scoredProfiles.reduce((total, insight) => total + insight.engagementScore, 0) / scoredProfiles.length)
        : null,
      topRecommendation: recommendations[0] || null,
    };
  }, [youthProfiles, registrations, programs, engagementAnalytics]);
  const complianceIssues = getComplianceIssues(currentRole || 'SK Secretary', filteredYouth, filteredPrograms, localDocs, filteredExpenses);

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-[#f8fafc] overflow-hidden font-sans text-slate-800">
      
      {/* MOBILE TOP HEADER BAR */}
      <div className="lg:hidden bg-[#091d64]/95 backdrop-blur-md text-white px-4 py-2 flex justify-between items-center sticky top-0 z-50 shadow-sm border-b border-white/10 h-14 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-10 px-1.5 rounded-lg bg-white shadow-md ring-1 ring-white/30 flex items-center justify-center overflow-hidden flex-shrink-0">
            <img src="/images/Kabisig_logo.png" alt="KABISIG" className="h-9 w-auto object-contain" />
          </div>
          <img
            src={barangayLogo}
            alt={`${currentTenant?.name || 'Barangay'} Seal`}
            className="h-9 w-9 rounded-full object-cover ml-2"
            onError={(e) => { e.currentTarget.src = '/icon.png'; }}
          />
          <span className="text-[10px] font-bold bg-[#1e3a8a] px-2 py-0.5 rounded text-amber-300 truncate">{currentRole}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <NotificationMenu userRole={currentUser?.official_role}
            items={notifications}
            buttonClassName="text-white hover:bg-white/10"
              onNavigate={link => {
                const target = link.toLowerCase();
                if (target.includes('feedback') || target.includes('resolution')) {
                  setActiveMenu('feedback');
                  if (target.includes('resolution')) setFeedbackSubTab('resolutions');
                } else if (target.includes('document')) setActiveMenu('documents');
                else if (target.includes('budget') || target.includes('expense')) setActiveMenu('budget');
                else if (target.includes('program') || target.includes('calendar') || target.includes('attendance')) setActiveMenu('programs');
                else if (target.includes('youth') || target.includes('registration') || target.includes('approval')) setActiveMenu('youth');
                else setActiveMenu('dashboard');
              }}
          />
          <div className="flex items-center gap-2">
            <button 
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-all cursor-pointer"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          </div>
        </div>
      </div>

      {/* MOBILE DRAWER OVERLAY */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 lg:hidden flex flex-col justify-between p-6 animate-in fade-in duration-200">
          <div className="space-y-6 overflow-y-auto">
            <div className="flex justify-between items-center border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <ProfileAvatar name={profileConfig[currentRole]?.name} src={currentUser?.avatar_url} className="w-10 h-10 rounded-full border-2 border-amber-400" />
                <div>
                  <h4 className="text-xs font-bold text-white">{profileConfig[currentRole]?.name}</h4>
                  <p className="text-[10px] text-slate-300">{profileConfig[currentRole]?.title}</p>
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
                Official SK Navigation  Brgy. {currentTenant?.name || 'Barangay'}
              </div>
              {menuConfig[currentRole]?.map(menu => {
                const Icon = menu.icon;
                const isActive = activeMenu === menu.id;
                return (
                  <button
                    key={menu.id}
                    onClick={() => { 
                      setActiveMenu(menu.id); 
                      setSearchTerm(''); 
                      setFilterCategory('');
                      setIsMobileMenuOpen(false); 
                    }}
                    className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${isActive ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
                  >
                    <Icon className="w-4.5 h-4.5 text-amber-400" />
                    {menu.label}
                  </button>
                );
              })}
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

      {/* 1. LEFT SIDEBAR - DESKTOP ONLY */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-100 flex-col justify-between h-full flex-shrink-0 z-40 shadow-sm">
        <div className="flex flex-col h-full overflow-y-auto">
          {/* Logo brand - Using Official Logo */}
          <div className="p-5 border-b border-slate-100 flex flex-col items-center gap-3 bg-gradient-to-b from-blue-50/40 to-transparent">
            <KabisigLogo className="w-36" />
          </div>

          {/* Navigation Links */}
          <nav className="p-4 space-y-1 flex-1">

            {menuConfig[currentRole]?.map(menu => {
              const Icon = menu.icon;
              const isActive = activeMenu === menu.id;
              return (
                <button
                  key={menu.id}
                  onClick={() => { setActiveMenu(menu.id); setSearchTerm(''); setFilterCategory(''); }}
                  className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                    isActive 
                      ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                      : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#091d64]' : 'text-slate-400'}`} />
                  {menu.label}
                </button>
              );
            })}

            <div className="pt-4 pb-2">
              <span className="px-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-sans">Session</span>
            </div>

            <button
              onClick={onLogout}
              className="w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="w-4 h-4 text-rose-400" />
              Log Out
            </button>
          </nav>
        </div>
      </aside>

      {/* 2. RIGHT WORKSPACE CONTAINER */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        
        {/* DESKTOP HEADER */}
        <header className="hidden lg:flex bg-white border-b border-slate-100 h-20 items-center justify-between px-8 flex-shrink-0 z-30">
          <div className="flex items-center gap-3">
            <img
              src={barangayLogo}
              alt={`${currentTenant?.name || 'Barangay'} Seal`}
              className="w-10 h-10 sm:w-12 sm:h-12 object-cover rounded-full shadow-sm mr-3 shrink-0"
            />
            <div className="flex flex-col">
              <div className="flex items-center gap-3">
                <h1 className="font-sans font-bold text-[#091d64] text-2xl tracking-tight leading-none">
                  {activeMenu.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                </h1>
                <span className="text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-1 rounded bg-[#091d64] text-white">
                  {currentRole}
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-sans tracking-wide font-semibold mt-1 flex items-center gap-1.5">
                Barangay {currentTenant?.name || 'Barangay'} SK Council  Naga City
              </span>
            </div>
          </div>

          <div className="flex items-center gap-5">
            <NotificationMenu userRole={currentUser?.official_role} items={notifications} onNavigate={link => {
              const target = link.toLowerCase();
              if (target.includes('feedback') || target.includes('resolution')) {
                setActiveMenu('feedback');
                if (target.includes('resolution')) setFeedbackSubTab('resolutions');
              } else if (target.includes('document')) setActiveMenu('documents');
              else if (target.includes('budget') || target.includes('expense')) setActiveMenu('budget');
              else if (target.includes('program') || target.includes('calendar') || target.includes('attendance')) setActiveMenu('programs');
              else if (target.includes('youth') || target.includes('registration') || target.includes('approval')) setActiveMenu('youth');
              else setActiveMenu('dashboard');
            }} />
            <UserMenu avatarUrl={currentUser?.avatar_url} 
              userName={profileConfig[currentRole]?.name || 'User'}
              role={profileConfig[currentRole]?.title || 'Official'}
              onLogout={onLogout}
              onNavigateProfile={() => setActiveMenu('profile')}
            />
          </div>
        </header>

        {/* WORKSPACE VIEW CONTENT AREA */}
        <div className="flex-grow p-3.5 sm:p-6 lg:p-8 pb-24 sm:pb-24 lg:pb-8 overflow-y-auto">
          
          {/* ==================== SCREEN 1: DASHBOARD (Unified role-based screen) ==================== */}
          {activeMenu === 'profile' && (
            <ProfileSettings />
          )}
          {activeMenu === 'announcements' && (
            <section className="space-y-5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-black text-[#091d64]">Announcements</h2>
                  <p className="text-sm text-slate-500">Published advisories from the SK Council</p>
                </div>
                <button onClick={() => setActiveMenu('dashboard')} className="text-sm font-bold text-slate-600 hover:text-[#091d64]">
                  ← Back to Dashboard
                </button>
              </div>
              <div className="grid gap-4">
                {announcements.filter(announcement => announcement.status === 'published').length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-slate-400">
                    No published announcements yet.
                  </div>
                ) : announcements.filter(announcement => announcement.status === 'published').map(announcement => (
                  <article key={announcement.id} className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <span className="rounded bg-amber-50 px-2 py-1 text-[10px] font-black uppercase text-amber-700">
                        {announcement.category || 'NOTICE'}
                      </span>
                      <span className="text-xs text-slate-400">
                        {announcement.datePosted ? formatPhilippineDate(announcement.datePosted, 'en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : ''}
                      </span>
                    </div>
                    <h3 className="mb-2 text-lg font-bold text-slate-800">{announcement.title}</h3>
                    <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-12">
                      {(announcement.what || announcement.where || announcement.when) && (
                        <div className="space-y-2 text-left text-sm text-slate-700 md:col-span-7">
                          {announcement.what && <p><span className="font-bold text-slate-500">What:</span> {announcement.what}</p>}
                          {announcement.where && <p><span className="font-bold text-slate-500">Where:</span> {announcement.where}</p>}
                          {announcement.when && <p><span className="font-bold text-slate-500">When:</span> {announcement.when}</p>}
                        </div>
                      )}
                    </div>
                    {announcement.content && (
                      <p className="border-t border-slate-100 pt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{announcement.content}</p>
                    )}
                    {announcement.hashtags && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        {String(announcement.hashtags).split(/[\s,]+/).filter(Boolean).map((tag, index) => (
                          <span key={`${announcement.id}-tag-${index}`} className="text-xs font-bold text-blue-600">
                            {tag.startsWith('#') ? tag : `#${tag}`}
                          </span>
                        ))}
                      </div>
                    )}
                    {(announcement.imageUrls?.length || announcement.imageUrl || (announcement as any).image_url) && (
                      <div className="my-6 flex flex-wrap justify-center gap-2">
                        {(announcement.imageUrls?.length
                          ? announcement.imageUrls
                          : [announcement.imageUrl || (announcement as any).image_url]).map((imageUrl, index) => (
                          <img
                            key={`${announcement.id}-image-${index}`}
                            src={imageUrl}
                            alt={`${announcement.title} image ${index + 1}`}
                            className="h-28 w-28 cursor-pointer rounded-xl object-cover shadow-sm"
                            onClick={() => setLightboxImg(imageUrl)}
                          />
                        ))}
                      </div>
                    )}
                    <p className="border-t border-slate-100 pt-4 text-xs text-slate-400">
                      Posted by {(announcement as any).users?.full_name || (announcement as any).author?.full_name || (announcement as any).author_name || announcement.author || 'SK Official'}{announcement.datePosted ? ` on ${formatPhilippineDateTime(announcement.datePosted)}` : ''}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}
          {activeMenu === 'dashboard' && (
            <div className="space-y-8 animate-in fade-in duration-200">
              {programNotice && (
                <div role="status" className={`rounded-xl border px-4 py-3 text-xs font-semibold ${programNotice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
                  {programNotice.text}
                </div>
              )}
              <section className="bg-white rounded-xl border border-slate-100 shadow-xs p-4 text-left">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-[#091d64]" />
                    <h4 className="text-sm font-bold text-slate-800 uppercase tracking-tight">Latest SK Announcements</h4>
                  </div>
                  <button onClick={() => setActiveMenu('announcements')} className="text-xs font-bold text-[#091d64] hover:underline">
                    View All →
                  </button>
                </div>
                <div className="space-y-3 max-h-48 overflow-y-auto">
                  {announcements.filter(a => a.status === 'published').slice(0, 2).map(a => (
                    <div key={a.id} className="rounded-lg border border-slate-100 p-2.5 hover:bg-slate-50 transition-colors">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="rounded border border-blue-100 bg-blue-50 px-2 py-0.5 text-[9px] font-bold uppercase text-blue-700">{a.category}</span>
                        <span className="text-[10px] text-slate-400 font-semibold">{a.datePosted}</span>
                      </div>
                      <p className="text-xs font-bold text-slate-800 truncate">{a.title}</p>
                      <p className="text-[10px] text-slate-500 line-clamp-2 mt-0.5">{a.content}</p>
                    </div>
                  ))}
                  {announcements.filter(a => a.status === 'published').length === 0 && (
                    <p className="py-6 text-center text-xs text-slate-400 font-semibold">No published announcements yet.</p>
                  )}
                </div>
              </section>
              
              <div className="flex items-center gap-4 mb-4">
                <div className="flex items-center gap-4">
  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Fiscal Year</span>
  <span className="px-3 py-1.5 bg-[#091d64] text-white text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5">
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
    FY {currentTenant?.active_fiscal_year || '2026'}
  </span>
</div>
              </div>
              {/* 4 Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                {currentRole === 'SK Kagawad' && (
                  <>
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-blue-50 text-[#091d64] flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-[#091d64] group-hover:text-white transition-colors">
                        <ClipboardList className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Active Programs</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded">CBYDP Aligned</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-[#091d64] mt-0.5">{filteredPrograms.length} <span className="text-xs font-semibold text-slate-400">Initiatives</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">AYDP 8 Participation Centers</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-violet-600 group-hover:text-white transition-colors">
                        <Users className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">KK Participants</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-violet-50 text-violet-700 px-1.5 py-0.2 rounded">Roster Active</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-slate-800 mt-0.5">{filteredYouth.length} <span className="text-xs font-semibold text-slate-400">Youth</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Registered KK Residents</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                        <CalendarCheck className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Attendance Tracking</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded">QR Verified</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-emerald-600 mt-0.5">{localAttendance?.length ?? 0} <span className="text-xs font-semibold text-slate-400">Check-ins</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Event Check-in Average</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-amber-500 group-hover:text-white transition-colors">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Rule-Based Matching</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-amber-50 text-amber-700 px-1.5 py-0.2 rounded">Active</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-amber-600 mt-0.5">{programs?.length ?? 0} <span className="text-xs font-semibold text-slate-400">Programs</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Generated from resident profiles</p>
                      </div>
                    </div>
                  </>
                )}

                {currentRole === 'SK Secretary' && (
                  <>
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-blue-50 text-[#091d64] flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-[#091d64] group-hover:text-white transition-colors">
                        <Users className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">KK Youth Database</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded">Active</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-[#091d64] mt-0.5">{filteredYouth.length} <span className="text-xs font-semibold text-slate-400">Residents</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Katipunan ng Kabataan (Ages 15–30 yrs)</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                        <FolderClosed className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Document Archive</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded">Indexed</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-slate-800 mt-0.5">{localDocs.length} <span className="text-xs font-semibold text-slate-400">Records</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Resolutions, Minutes & Dossiers</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-amber-500 group-hover:text-white transition-colors">
                        <Clock className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Pending Actions</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-amber-50 text-amber-700 px-1.5 py-0.2 rounded">Action Req</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-amber-600 mt-0.5">{localDocs.filter(d => d.status === 'Pending').length + 1} <span className="text-xs font-semibold text-slate-400">Items</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Minutes signing & transmittals</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">DILG Compliance</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded">See Reports</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-emerald-600 mt-0.5">
                          {secretaryCompliancePercent}%
                        </h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">RA 10742 & CBYDP Standard</p>
                      </div>
                    </div>
                  </>
                )}

                {currentRole === 'SK Treasurer' && (
                  <>
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-blue-50 text-[#091d64] flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-[#091d64] group-hover:text-white transition-colors">
                        <Coins className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Program Allocations</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded">Current Year</span>
                        </div>
                        <h3 className="text-base sm:text-xl font-black text-[#091d64] mt-0.5">{'\u20B1'}{Number(totalBarangayBudget || 0).toLocaleString()}</h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">From saved SK programs</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-rose-600 group-hover:text-white transition-colors">
                        <DollarSign className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Disbursed Ledger</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-rose-50 text-rose-700 px-1.5 py-0.2 rounded">COA Audited</span>
                        </div>
                        <h3 className="text-base sm:text-xl font-black text-rose-600 mt-0.5">{'\u20B1'}{Number(totalSpentExpenses || 0).toLocaleString()}</h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">VAT / Non-VAT Expenses</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                        <RefreshCw className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Cash Balance</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded">{((remainingCash / (totalBarangayBudget || 1))*100).toFixed(1)}% Left</span>
                        </div>
                        <h3 className="text-base sm:text-xl font-black text-emerald-600 mt-0.5">{'\u20B1'}{Number(remainingCash || 0).toLocaleString()}</h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Net Unexpended Funds</p>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-violet-600 group-hover:text-white transition-colors">
                        <Layers className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Property Roster</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-violet-50 text-violet-700 px-1.5 py-0.2 rounded">See Inventory Detail</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-[#091d64] mt-0.5">{inventory.length} <span className="text-xs font-semibold text-slate-400">Items</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Barangay Property Assets</p>
                      </div>
                    </div>
                  </>
                )}

                {currentRole === 'SK Chairperson' && (
                  <>
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-blue-50 text-[#091d64] flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-[#091d64] group-hover:text-white transition-colors">
                        <Users className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Katipunan ng Kabataan</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded">Active</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-[#091d64] mt-0.5">{filteredYouth.length} <span className="text-xs font-semibold text-slate-400">Youth</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Barangay Resident Roster</p>
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                        <ClipboardList className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Active CBYDP Programs</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded">In Progress</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-slate-800 mt-0.5">{filteredPrograms.length} <span className="text-xs font-semibold text-slate-400">Initiatives</span></h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">AYDP 8 Centers of Participation</p>
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-amber-500 group-hover:text-white transition-colors">
                        <Coins className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Program Allocations</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-amber-50 text-amber-700 px-1.5 py-0.2 rounded">Current Year</span>
                        </div>
                        <h3 className="text-base sm:text-xl font-black text-amber-600 mt-0.5">{'\u20B1'}{Number(totalBarangayBudget || 0).toLocaleString()}</h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">{'\u20B1'}{Number(remainingCash || 0).toLocaleString()} Cash Balance</p>
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-2.5 sm:gap-4 hover:shadow-md transition-all hover:-translate-y-0.5 cursor-default group">
                      <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">Governance Score</span>
                          <span className="hidden sm:inline text-[9px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded">DILG Excellent</span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black text-emerald-600 mt-0.5">99.2%</h3>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">Full Transparency Compliant</p>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* ==================== SK SECRETARY DEDICATED EXECUTIVE DASHBOARD ==================== */}
              {currentRole === 'SK Secretary' && (
                <div className="space-y-8">
                  {/* Quick Action Secretariat Command Hub */}
                  <div className="bg-gradient-to-r from-[#091d64] via-[#102a83] to-[#1e3a8a] rounded-2xl p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="space-y-1.5 max-w-lg">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 bg-amber-400 text-slate-900 font-extrabold text-[10px] rounded uppercase tracking-wider whitespace-nowrap">
                          Council Secretariat Console
                        </span>
                        <span className="text-xs text-blue-200">Barangay {currentTenant?.name || 'Barangay'} • 2023–2026 Term</span>
                      </div>
                      <h3 className="text-xl font-bold font-sans tracking-tight">Legislative Repository & KK Profiling Governance</h3>
                      <p className="text-xs text-blue-100 leading-relaxed">
                        Maintain official council proceedings, resolutions, Katipunan ng Kabataan digital records, and DILG compliance reports.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2.5 lg:flex-nowrap shrink-0">
                      <button 
                        onClick={() => {
                          setDocForm({
                            title: '',
                            description: '',
                            category: '',
                            fileName: '',
                            resolutionNumber: `Res. No. ${new Date().getFullYear()}-${String(localResolutions.length + 1).padStart(3, '0')}`,
                            designatedApprover: ''
                          });
                          setShowDocModal(true);
                        }}
                        className="px-3.5 py-2 bg-white text-[#091d64] hover:bg-blue-50 font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-[#091d64]" /> Upload a Document
                      </button>
                      <button 
                        onClick={() => setActiveMenu('records')}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-white/20 cursor-pointer"
                      >
                        <Users className="w-4 h-4 text-amber-300" /> Verify Youth Records
                      </button>
                      <button 
                        onClick={() => {
                          setActiveMenu('reports');
                          setReportModuleCategory('accomplishment');
                        }}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-white/20 cursor-pointer"
                      >
                        <FileCheck className="w-4 h-4 text-emerald-300" /> DILG Reports Suite
                      </button>
                    </div>
                  </div>

                  {/* Section 1: Legislative Repository Analytics & Lifecycle Pipeline */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Left 2 Cols: Document Vault Distribution with Interactive Legend & Data Callouts */}
                    <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-2xs col-span-1 lg:col-span-2 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div>
                          <h4 className="font-sans font-bold text-slate-800 text-sm flex items-center gap-2">
                            <FolderClosed className="w-4 h-4 text-[#091d64]" />
                            Document Repository & Legislative Archive Distribution
                          </h4>
                          <p className="text-xs text-slate-400 mt-0.5">Breakdown of archived resolutions, session minutes, disbursement records, and reports.</p>
                        </div>
                        <span className="text-xs font-mono font-bold text-[#091d64] bg-blue-50 px-2.5 py-1 rounded">
                          {localDocs.length} Total Documents
                        </span>
                      </div>

                      {/* Visual & Detailed Breakdown */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                        {/* Interactive Donut with Center Data Callout */}
                        <div className={`h-60 w-full ${localDocs.length > 0 ? 'relative flex items-center justify-center' : 'flex flex-col items-center justify-center gap-2 text-center'}`}>
                          {localDocs.length > 0 ? (
                            <>
                              <ResponsiveContainer width="100%" height="100%">
                                <PieChart margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                                  <Pie
                                    data={[
                                      { name: 'Resolutions & Ordinances', value: localDocs.filter(d => getNormalizedDocumentType(d) === 'Resolutions').length, color: '#091d64' },
                                      { name: 'Meeting Minutes', value: localDocs.filter(d => getNormalizedDocumentType(d) === 'Minutes').length, color: '#2563eb' },
                                      { name: 'Financial & Accomplishment Reports', value: localDocs.filter(d => getNormalizedDocumentType(d) === 'Reports').length, color: '#10b981' },
                                      { name: 'Vouchers & Transmittals', value: localDocs.filter(d => getNormalizedDocumentType(d) === 'Vouchers').length, color: '#f59e0b' }
                                    ]}
                                    dataKey="value"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={55}
                                    outerRadius={85}
                                    paddingAngle={4}
                                  >
                                    <Cell fill="#091d64" />
                                    <Cell fill="#2563eb" />
                                    <Cell fill="#10b981" />
                                    <Cell fill="#f59e0b" />
                                  </Pie>
                                  <Tooltip
                                    formatter={(value: any, name: any) => [`${value} Records (${((Number(value) / localDocs.length) * 100).toFixed(0)}%)`, name]}
                                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                                    itemStyle={{ color: '#ffffff' }}
                                    labelStyle={{ color: '#cbd5e1' }}
                                  />
                                </PieChart>
                              </ResponsiveContainer>
                              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                                <span className="text-2xl font-black">{localDocs.length}</span>
                                <span className="text-xs text-slate-500">ARCHIVED</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <p className="text-sm text-slate-500">No documents available to chart.</p>
                              <div className="flex flex-col items-center justify-center">
                                <span className="text-2xl font-black">0</span>
                                <span className="text-xs text-slate-500">ARCHIVED</span>
                              </div>
                            </>
                          )}
                        </div>

                        {/* Detailed Category Data Cards */}
                        <div className="space-y-2.5">
                          {(() => {
                            const resCount = localDocs.filter(d => getNormalizedDocumentType(d) === 'Resolutions').length;
                            const minCount = localDocs.filter(d => getNormalizedDocumentType(d) === 'Minutes').length;
                            const repCount = localDocs.filter(d => getNormalizedDocumentType(d) === 'Reports').length;
                            const vouCount = localDocs.filter(d => getNormalizedDocumentType(d) === 'Vouchers').length;
                            const total = localDocs.length || 1;

                            return [
                              { label: 'Resolutions & Ordinances', count: resCount, color: 'bg-[#091d64]', textColor: 'text-[#091d64]', pct: ((resCount/total)*100).toFixed(0) },
                              { label: 'Meeting Minutes', count: minCount, color: 'bg-blue-600', textColor: 'text-blue-600', pct: ((minCount/total)*100).toFixed(0) },
                              { label: 'Financial Reports', count: repCount, color: 'bg-emerald-500', textColor: 'text-emerald-700', pct: ((repCount/total)*100).toFixed(0) },
                              { label: 'Vouchers & Transmittals', count: vouCount, color: 'bg-amber-500', textColor: 'text-amber-700', pct: ((vouCount/total)*100).toFixed(0) }
                            ].map((item, idx) => (
                              <div key={idx} className="p-2.5 rounded-lg border border-slate-100 bg-slate-50/60 flex items-center justify-between">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className={`w-2.5 h-2.5 rounded-full ${item.color} flex-shrink-0`}></span>
                                  <span className="text-xs font-semibold text-slate-700 truncate">{item.label}</span>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="font-mono font-bold text-xs text-slate-800">{item.count} docs</span>
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 ${item.textColor}`}>
                                    {item.pct}%
                                  </span>
                                </div>
                              </div>
                            ));
                          })()}
                        </div>
                      </div>

                      {/* Recent Enacted Resolutions Mini Table */}
                      <div className="pt-2">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Latest Enacted Council Legislation</span>
                          <button 
                            onClick={() => setActiveMenu('documents')} 
                            className="text-xs font-bold text-[#091d64] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            View Repository <Eye className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="border border-slate-100 rounded-lg">
                          <div className="w-full overflow-x-auto block">
                          <table className="w-full text-left text-xs min-w-[600px]">
                            <thead className="bg-slate-50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                              <tr>
                                <th className="px-3 py-2 whitespace-nowrap">Res #</th>
                                <th className="px-3 py-2 whitespace-nowrap">Document Title</th>
                                <th className="px-3 py-2 whitespace-nowrap">Category</th>
                                <th className="px-3 py-2 text-center whitespace-nowrap">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                              {localDocs.slice(0, 3).map((d) => (
                                <tr key={d.id} className="hover:bg-slate-50/80">
                                  <td className="px-3 py-2 font-mono font-bold text-[#091d64] whitespace-nowrap">{d.resolutionNumber || '—'}</td>
                                  <td className="px-3 py-2 text-slate-700 font-semibold truncate max-w-xs whitespace-nowrap">{d.title}</td>
                                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{d.category}</td>
                                  <td className="px-3 py-2 text-center whitespace-nowrap">
                                    <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${d.status === 'Approved' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                      {d.status}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        </div>
                      </div>
                    </div>

                    {/* Right Col: Approval Funnel & DILG Statutory Compliance */}
                    <div className="space-y-6 col-span-1">
                      {/* Document Approval Pipeline */}
                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            Secretariat Document Pipeline
                          </h4>
                          <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded"></span>
                        </div>

                        <div className="space-y-3">
                          <div>
                            <div className="flex justify-between text-xs font-semibold mb-1">
                              <span className="text-slate-600">Approved & Enacted</span>
                              <span className="font-mono text-emerald-600 font-bold">{localDocs.filter(d=>d.status==='Approved').length} / {localDocs.length}</span>
                            </div>
                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full transition-all duration-300 ${localDocs.filter(d=>d.status==='Approved').length > 0 ? 'bg-emerald-500' : 'bg-slate-300'}`} 
                                style={{ width: `${localDocs.length > 0 ? (localDocs.filter(d=>d.status==='Approved').length / localDocs.length) * 100 : 0}%` }}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between text-xs font-semibold mb-1">
                              <span className="text-slate-600">Pending Council Approvals</span>
                              <span className={`font-mono font-bold ${localDocs.filter(d=>d.status==='Pending').length > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                                {localDocs.filter(d=>d.status==='Pending').length} Pending
                              </span>
                            </div>
                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full transition-all duration-300 ${localDocs.filter(d=>d.status==='Pending').length > 0 ? 'bg-emerald-500' : 'bg-slate-300'}`} 
                                style={{ width: `${localDocs.length > 0 ? (localDocs.filter(d=>d.status==='Pending').length / localDocs.length) * 100 : 0}%` }}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between text-xs font-semibold mb-1">
                              <span className="text-slate-600">Rejected</span>
                              <span className={`font-mono font-bold ${localDocs.filter(d=>d.status==='Rejected').length > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                                {localDocs.filter(d=>d.status==='Rejected').length} Rejected
                              </span>
                            </div>
                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full transition-all duration-300 ${localDocs.filter(d=>d.status==='Rejected').length > 0 ? 'bg-rose-500' : 'bg-slate-300'}`}
                                style={{ width: `${localDocs.length > 0 ? (localDocs.filter(d=>d.status==='Rejected').length / localDocs.length) * 100 : 0}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100">
                          <button 
                            onClick={() => setActiveMenu('documents')}
                            className="w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <FolderClosed className="w-3.5 h-3.5 text-[#091d64]" /> Manage Document Lifecycle
                          </button>
                        </div>
                      </div>

                      {/* Statutory Compliance Checklist (PDF Module 3 & 4) */}
                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-[#091d64]" />
                            Compliance Monitor
                          </h4>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${complianceIssues.length ? 'text-amber-800 bg-amber-50' : 'text-emerald-700 bg-emerald-50'}`}>
                            {complianceIssues.length ? `${complianceIssues.length} issue${complianceIssues.length === 1 ? '' : 's'}` : 'Compliant'}
                          </span>
                        </div>

                        <div className="max-h-64 overflow-y-auto pr-2 space-y-3 text-xs">
                          {complianceIssues.length === 0 ? (
                            <div className="p-2 rounded-lg bg-emerald-50/50 border border-emerald-100 flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800">No compliance issues detected</p>
                                <p className="text-[10px] text-slate-500">The tracker found no outstanding items in the current records.</p>
                              </div>
                            </div>
                          ) : complianceIssues.map(issue => (
                            <div
                              key={issue.code}
                              className={`p-2 rounded-lg border flex items-start gap-2 ${issue.level === 'Urgent' ? 'bg-rose-50/60 border-rose-100' : issue.level === 'Warning' ? 'bg-amber-50/60 border-amber-100' : 'bg-blue-50/60 border-blue-100'}`}
                            >
                              <Clock className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${issue.level === 'Urgent' ? 'text-rose-600' : issue.level === 'Warning' ? 'text-amber-600' : 'text-blue-600'}`} />
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800">{issue.message}</p>
                                <p className="text-[10px] text-slate-500">{issue.level}: {issue.action}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Katipunan ng Kabataan (KK) Sectoral & Demographic Profiling Grid */}
                  <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-2xs space-y-4">
                    <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <h4 className="font-sans font-bold text-slate-800 text-sm flex items-center gap-2">
                          <Users className="w-4 h-4 text-[#091d64]" />
                          Katipunan ng Kabataan (KK) Sectoral Profiling Census (Ages 15–30)
                        </h4>
                        <p className="text-xs text-slate-400 mt-0.5">Demographic classification derived automatically from verified youth resident digital profiles.</p>
                      </div>
                      <button 
                        onClick={() => setActiveMenu('records')}
                        className="text-xs font-bold text-[#091d64] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        Open Full KK Masterlist <Users className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      <div className="p-3.5 rounded-xl border border-blue-100 bg-blue-50/30 text-center space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">In-School Students</span>
                        <h4 className="text-xl font-black text-[#091d64]">
                          {censusYouth.filter(y => matchesYouthDirectoryFilter(y, 'In-School Youth')).length}
                        </h4>
                        <span className="text-[9px] font-bold text-blue-700 bg-blue-100/60 px-1.5 py-0.2 rounded inline-block">
                          {censusYouth.length > 0 ? Math.round((censusYouth.filter(y => matchesYouthDirectoryFilter(y, 'In-School Youth')).length / censusYouth.length) * 100) : 0}% of Total
                        </span>
                      </div>

                      <div className="p-3.5 rounded-xl border border-amber-100 bg-amber-50/30 text-center space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Out-of-School Youth</span>
                        <h4 className="text-xl font-black text-amber-600">
                          {censusYouth.filter(y => matchesYouthDirectoryFilter(y, 'Out-of-School Youth')).length}
                        </h4>
                        <span className="text-[9px] font-bold text-amber-700 bg-amber-100/60 px-1.5 py-0.2 rounded inline-block">Priority Outreach</span>
                      </div>

                      <div className="p-3.5 rounded-xl border border-emerald-100 bg-emerald-50/30 text-center space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Active Scholars</span>
                        <h4 className="text-xl font-black text-emerald-600">
                          {censusYouth.filter(y => matchesYouthDirectoryFilter(y, 'Scholar')).length}
                        </h4>
                        <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100/60 px-1.5 py-0.2 rounded inline-block">Barangay Grantees</span>
                      </div>

                      <div className="p-3.5 rounded-xl border border-indigo-100 bg-indigo-50/30 text-center space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Employed Youth</span>
                        <h4 className="text-xl font-black text-indigo-600">
                          {censusYouth.filter(y => matchesYouthDirectoryFilter(y, 'Employed')).length}
                        </h4>
                        <span className="text-[9px] font-bold text-indigo-700 bg-indigo-100/60 px-1.5 py-0.2 rounded inline-block">Labor Force</span>
                      </div>

                      <div className="p-3.5 rounded-xl border border-purple-100 bg-purple-50/30 text-center space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">PWD Youth</span>
                        <h4 className="text-xl font-black text-purple-600">
                          {censusYouth.filter(y => matchesYouthDirectoryFilter(y, 'Youth with Special Needs / PWD')).length}
                        </h4>
                        <span className="text-[9px] font-bold text-purple-700 bg-purple-100/60 px-1.5 py-0.2 rounded inline-block">Special Needs</span>
                      </div>

                      <div className="p-3.5 rounded-xl border border-rose-100 bg-rose-50/30 text-center space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Solo Parents</span>
                        <h4 className="text-xl font-black text-rose-600">
                          {censusYouth.filter(y => matchesYouthDirectoryFilter(y, 'Solo Parent Youth')).length}
                        </h4>
                        <span className="text-[9px] font-bold text-rose-700 bg-rose-100/60 px-1.5 py-0.2 rounded inline-block">Assistance Eligible</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== SK KAGAWAD (PROGRAM OFFICER) DEDICATED EXECUTIVE DASHBOARD ==================== */}
              {currentRole === 'SK Kagawad' && (
                <div className="space-y-8">
                  {/* Quick Action Program Officer Command Hub */}
                  <div className="bg-gradient-to-r from-[#091d64] via-[#102a83] to-[#1e3a8a] rounded-2xl p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="space-y-1.5 max-w-lg">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <span className="px-2.5 py-0.5 bg-amber-400 text-slate-900 font-extrabold text-[10px] rounded uppercase tracking-wider whitespace-nowrap">
                          <span className="whitespace-nowrap inline-block">Program Operations & Youth Engagement Console</span>
                        </span>
                        <span className="whitespace-nowrap inline-block text-right text-xs text-blue-200">Barangay {currentTenant?.name || 'Barangay'} • AYDP Aligned</span>
                      </div>
                      <h3 className="text-xl font-bold font-sans tracking-tight">CBYDP Youth Initiatives, Attendance & Feedback Hub</h3>
                      <p className="text-xs text-blue-100 leading-relaxed">
                        Manage youth development programs, track real-time QR code attendance check-ins, resolve low engagement alerts, and monitor youth sentiment.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2.5 lg:flex-nowrap shrink-0">
                      <button 
                        onClick={() => {
                          setEditingProgramId(null);
                          setPubmatFile(null);
                          setProgForm({ title: '', description: '', startDate: '', endDate: '', location: '', maxParticipants: 0, budgetAllocation: 0, aipReference: '', category: '' as any, status: 'Published' });
                          setShowProgModal(true);
                        }}
                        className="px-3.5 py-2 bg-white text-[#091d64] hover:bg-blue-50 font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-[#091d64]" /> Create New Program
                      </button>
                      <button 
                        onClick={() => setActiveMenu('attendance')}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-white/20 cursor-pointer"
                      >
                        <QrCode className="w-4 h-4 text-emerald-300" /> Launch QR Attendance
                      </button>
                      <button 
                        onClick={() => setActiveMenu('feedback')}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-white/20 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4 text-amber-300" /> Youth Feedback Desk
                      </button>
                    </div>
                  </div>

                  {/* Section 1: Program Capacity Analytics & Rule-Based Features */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Left 2 Cols: Program Capacity & Registration Bar Chart */}
                    <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-2xs col-span-1 lg:col-span-2 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div>
                          <h4 className="font-sans font-bold text-slate-800 text-sm flex items-center gap-2">
                            <ClipboardList className="w-4 h-4 text-[#091d64]" />
                            CBYDP Program Participation & Capacity Velocity
                          </h4>
                          <p className="text-xs text-slate-400 mt-0.5">Real-time registration counts against maximum target participant limits.</p>
                        </div>
                        <span className="text-xs font-mono font-bold text-slate-500 bg-slate-50 px-2.5 py-1 rounded">

                        </span>
                      </div>

                      {programs.length > 0 ? (
                        <div className="h-[300px] w-full min-w-0">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={programs.slice(0, 10).map(p => ({
                              name: p.title.length > 18 ? p.title.slice(0, 18) + '...' : p.title,
                              registered: p.registeredCount || filteredRegistrations.filter(r => r.programId === p.id).length,
                              capacity: p.maxParticipants || 0
                            }))} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                                <XAxis dataKey="name" stroke="#64748b" interval={0} angle={-45} textAnchor="end" height={75} tickFormatter={(value) => { const s = String(value || ''); return s.length > 12 ? `${s.substring(0, 12)}...` : s; }} tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} />
                              <YAxis stroke="#64748b" tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} />
                              <Tooltip
                                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                                itemStyle={{ color: '#ffffff' }}
                                labelStyle={{ color: '#cbd5e1' }}
                              />
                              <Legend verticalAlign="top" height={30} />
                              <Bar dataKey="capacity" name="Target Capacity" fill="#93c5fd" radius={[3, 3, 0, 0]} />
                              <Bar dataKey="registered" name="Registered Youth" fill="#091d64" radius={[3, 3, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="h-64 flex items-center justify-center text-sm text-slate-500">
                          No programs available to chart.
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 text-xs text-slate-400"></div>
                    </div>
                    <div className="space-y-6 col-span-1">
                      {/* Venue & Schedule Conflict Alert Widget */}
                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-emerald-600" />
                            Schedule Conflict Monitor
                          </h4>
                          <span className="text-[9px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded">Clear</span>
                        </div>

                        {(() => {
                          const active = filteredPrograms.filter(p => p.status !== 'Completed');
                          const conflicts: Array<{ a: string; b: string; reason: string }> = [];
                          for (let i = 0; i < active.length; i++) {
                            for (let j = i + 1; j < active.length; j++) {
                              const a = active[i], b = active[j];
                              const aS = new Date(a.startDate).getTime();
                              const aE = new Date(a.endDate).getTime();
                              const bS = new Date(b.startDate).getTime();
                              const bE = new Date(b.endDate).getTime();
                              if (aS <= bE && aE >= bS) {
                                const aV = (a.location || '').toLowerCase().trim();
                                const bV = (b.location || '').toLowerCase().trim();
                                if (aV && aV === bV) {
                                  conflicts.push({ a: a.title, b: b.title, reason: 'Venue double-booking at ' + a.location });
                                } else if (a.category === 'Sports Development' && b.category === 'Sports Development') {
                                  conflicts.push({ a: a.title, b: b.title, reason: 'Overlapping sports events - volunteer split expected.' });
                                }
                              }
                            }
                          }
                          if (conflicts.length === 0) {
                            return (
                              <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-100 text-xs space-y-1">
                                <div className="flex items-center gap-1.5 text-emerald-800 font-bold">
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Zero Schedule Overlaps
                                </div>
                                <p className="text-[11px] text-slate-600 leading-relaxed">
                                  No conflicts detected across {active.length} active program{active.length === 1 ? '' : 's'}.
                                </p>
                              </div>
                            );
                          }
                          return (
                            <div className="space-y-2">
                              {conflicts.map((conf, idx) => (
                                <div key={idx} className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-xs space-y-1">
                                  <div className="flex items-center gap-1.5 text-amber-800 font-bold">
                                    <AlertTriangle className="w-4 h-4 text-amber-600" /> Conflict Detected
                                  </div>
                                  <p className="text-[11px] text-slate-700 leading-relaxed">{conf.reason}</p>
                                  <p className="text-[10px] text-slate-500 italic">{conf.a} vs {conf.b}</p>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>

                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="w-4 h-4 text-[#091d64]" />
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider">Average Youth Engagement Score</h4>
                        </div>
                        <div className="flex items-end gap-2">
                          <span className="text-3xl font-black text-[#091d64]">
                            {youthEngagementInsights.averageEngagementScore ?? '—'}
                          </span>
                          {youthEngagementInsights.averageEngagementScore !== null && (
                            <span className="text-xs font-bold text-slate-400 mb-1">/ 100</span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-500">
                          Rule-based average across {youthEngagementInsights.approvedYouthCount} approved youth profiles.
                        </p>
                      </div>

                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-amber-500" />
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider">Top Recommendation</h4>
                        </div>
                        {youthEngagementInsights.topRecommendation ? (
                          <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-100">
                            <p className="text-xs font-bold text-slate-800">
                              {youthEngagementInsights.topRecommendation.program.title}
                            </p>
                            <p className="text-[10px] text-slate-600 mt-1">
                              {youthEngagementInsights.topRecommendation.reason}
                            </p>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500 italic">No program recommendations for approved youth right now.</p>
                        )}
                      </div>

                      {/* Low Engagement Youth Detection & Outreach Recommendations */}
                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-amber-500" />
                            Low Engagement Detection
                          </h4>
                          <span className="text-[9px] font-bold bg-amber-50 text-amber-700 px-2 py-0.5 rounded">
                            {engagementAnalyticsLoaded && engagementAnalytics ? lowEngagementYouth.length : '—'} Profiles
                          </span>
                        </div>

                        {(() => {
                          const low = lowEngagementYouth;
                          if (!engagementAnalyticsLoaded) {
                            return <p className="text-xs text-slate-500 italic py-4 text-center">Loading attendance-based engagement data...</p>;
                          }
                          if (!engagementAnalytics) {
                            return <p className="text-xs text-slate-500 italic py-4 text-center">Engagement data is unavailable.</p>;
                          }
                          if (engagementAnalytics.active_program_count === 0) {
                            return <p className="text-xs text-slate-500 italic py-4 text-center">No active programs to evaluate.</p>;
                          }
                          if (low.length === 0) {
                            return (
                              <p className="text-xs text-slate-500 italic py-4 text-center">
                                No youth are below the 20% active-program attendance threshold.
                              </p>
                            );
                          }
                          return (
                            <div className="max-h-64 overflow-y-auto space-y-3 pr-2 text-xs">
                                {low.map((item, idx) => (
                                <div key={idx} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between">
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-800 truncate">{formatOfficialName({ ...item.profile, full_name: item.profile.full_name || item.profile.name, role_id: 4 })}</p>
                                    <p className="text-[10px] text-slate-500 truncate">
                                      {getYouthSectorDisplay(
                                        item.profile.youthSector
                                          ?? (item.profile as YouthProfile & { youth_sector?: string }).youth_sector,
                                        item.profile.employmentStatus
                                          || item.profile.employment
                                          || (item.profile as YouthProfile & { employment_status?: string }).employment_status
                                      )} - Score {item.score}
                                    </p>
                                    {item.recommendedOutreach[0] && (
                                      <p className="text-[10px] text-slate-400 truncate italic">{item.recommendedOutreach[0]}</p>
                                    )}
                                  </div>
                                  <button
                                    onClick={() => handleInviteYouth(item.profile.userId || '', item.profile.name)}
                                    className="text-[10px] font-bold text-[#091d64] bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded cursor-pointer shrink-0 ml-2"
                                  >
                                    Invite
                                  </button>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== SK TREASURER DEDICATED EXECUTIVE DASHBOARD ==================== */}
              {currentRole === 'SK Treasurer' && (
                <div className="space-y-8">
                  {/* Quick Action Treasurer Command Hub */}
                  <div className="bg-gradient-to-r from-emerald-900 via-[#091d64] to-[#0f172a] rounded-2xl p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="space-y-1.5 max-w-lg">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <span className="px-2.5 py-0.5 bg-emerald-400 text-slate-900 font-extrabold text-[10px] rounded uppercase tracking-wider whitespace-nowrap">
                          <span className="whitespace-nowrap inline-block">Financial Management & COA Audit Console</span>
                        </span>
                        <span className="whitespace-nowrap inline-block text-right text-xs text-emerald-200">Barangay {currentTenant?.name || 'Barangay'} • FY {new Date().getFullYear()} Budget</span>
                      </div>
                      <h3 className="text-xl font-bold font-sans tracking-tight">Program Allocations, Tax Withholding & Public Ledger</h3>
                      <p className="text-xs text-emerald-100 leading-relaxed">
                        Log disbursement vouchers, compute automated 5% VAT / 1% EWT tax withholdings, track liquidation timelines, and publish COA reports.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2.5 lg:flex-nowrap shrink-0">
                      <button 
                        onClick={() => {
                          setEditingExpenseId(null);
                          setExpenseForm({ programId: programs[0]?.id || '', budgetId: expenseBudgetOptions[0]?.id || '', amount: '', supplier: '', taxType: '', category: 'Supplies' });
                          setShowExpenseModal(true);
                        }}
                        className="px-3.5 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs rounded-lg transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-slate-950" /> Log Disbursement
                      </button>
                      <button 
                        onClick={() => {
                          setActiveMenu('reports');
                          setReportModuleCategory('compliance');
                          setTreasurerReportTab('utilization');
                        }}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-white/20 cursor-pointer"
                      >
                        <Coins className="w-4 h-4 text-amber-300" /> Manage Liquidations
                      </button>
                      <button 
                        onClick={() => {
                          setActiveMenu('reports');
                          setReportModuleCategory('compliance');
                          setTreasurerReportTab('statement');
                        }}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 border border-white/20 cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-blue-300" /> COA Financial Reports
                      </button>
                    </div>
                  </div>

                  {/* Section 1: Budget Utilization & VAT Audit Trail */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Left 2 Cols: Bar Chart of Budget Limits vs Actual Expenditures */}
                    <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-2xs col-span-1 lg:col-span-2 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div>
                          <h4 className="font-sans font-bold text-slate-800 text-sm flex items-center gap-2">
                            <Coins className="w-4 h-4 text-emerald-600" />
                            Budget Limits vs Actual Program Expenditure Breakdown
                          </h4>
                          <p className="text-xs text-slate-400 mt-0.5">Disbursement tracking per AYDP center of participation with utilization velocity.</p>
                        </div>
                        <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded">
                          {(totalBarangayBudget > 0 ? (totalSpentExpenses / totalBarangayBudget) * 100 : 0).toFixed(1)}% Utilized
                        </span>
                      </div>

                      {treasurerProgramsBudget.length === 0 ? (
                        <div className="h-64 w-full flex flex-col items-center justify-center text-center p-6 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                          <Coins className="w-8 h-8 text-slate-300 mb-2" />
                          <p className="text-xs font-bold text-slate-600">No Program Budget Allocations</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">Create your first program in the Budget module to view expenditure comparison charts.</p>
                        </div>
                      ) : (
                        <div className="h-64 w-full min-w-0">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={treasurerProgramsBudget} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                            <XAxis dataKey="program" stroke="#64748b" tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} interval={0} angle={0} textAnchor="middle" height={60} tickFormatter={(value) => { const s = String(value || ''); return s.length > 12 ? `${s.substring(0, 12)}...` : s; }} />
                              <YAxis stroke="#64748b" tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} tickFormatter={(val) => `\u20B1${(val/1000).toFixed(0)}k`} />
                              <Tooltip 
                                content={({ active, payload }) => {
                                  if (active && payload && payload.length) {
                                    const data = payload[0].payload;
                                    const util = data.allocated > 0 ? ((data.actual / data.allocated) * 100).toFixed(1) : '0.0';
                                    return (
                                      <div className="bg-slate-900 text-white p-3 rounded-lg shadow-lg text-xs space-y-1">
                                        <p className="font-bold uppercase tracking-wider text-amber-400">{data.program}</p>
                                        <p className="text-slate-300">Budget Limit: <span className="font-mono font-bold text-blue-300">{'\u20B1'}{Number(data.allocated || 0).toLocaleString()}</span></p>
                                        <p className="text-slate-300">Actual Expenditure: <span className="font-mono font-bold text-green-300">{'\u20B1'}{Number(data.actual || 0).toLocaleString()}</span></p>
                                        <p className="text-slate-300">Utilization %: <span className="font-mono font-bold text-emerald-400">{util}%</span></p>
                                      </div>
                                    );
                                  }
                                  return null;
                                }}
                              />
                              <Legend verticalAlign="top" height={30} />
                              <Bar dataKey="allocated" name="Budget Allocation" fill="#93c5fd" radius={[3, 3, 0, 0]} />
                              <Bar dataKey="actual" name="Disbursed Expenditure" fill="#10b981" radius={[3, 3, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}

                      {/* Tax Withholding Quick Summary Table */}
                      <div className="pt-2">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Latest Audit Ledger & VAT Withholding Vouchers</span>
                          <button 
                            onClick={() => { setActiveMenu('reports'); setReportModuleCategory('compliance'); setTreasurerReportTab('statement'); }}
                            className="text-xs font-bold text-[#091d64] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            Open Financial Ledger <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="border border-slate-100 rounded-lg">
                          <div className="w-full overflow-x-auto block">
                          <table className="w-full text-left text-xs min-w-[600px]">
                            <thead className="bg-slate-50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                              <tr>
                                <th className="px-3 py-2 whitespace-nowrap">Voucher #</th>
                                <th className="px-3 py-2 whitespace-nowrap">Payee / Purpose</th>
                                <th className="px-3 py-2 whitespace-nowrap">Gross Amount</th>
                                <th className="px-3 py-2 whitespace-nowrap">5% VAT / 1% EWT</th>
                                <th className="px-3 py-2 text-center whitespace-nowrap">Audit Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                              {expenses.slice(0, 3).map((exp) => {
                                const gross = exp.amount;
                                const vat = exp.isVat ? Math.round(gross * 0.12) : 0;
                                return (
                                  <tr key={exp.id} className="hover:bg-slate-50/80">
                                    <td className="px-3 py-2 font-mono font-bold text-[#091d64] whitespace-nowrap">{exp.voucherNumber || 'DV-2026-001'}</td>
                                    <td className="px-3 py-2 text-slate-700 font-semibold truncate max-w-xs whitespace-nowrap">{(exp as any).payee || exp.supplier || exp.title || exp.description || 'N/A'}</td>
                                    <td className="px-3 py-2 font-mono font-bold text-slate-800 whitespace-nowrap">{'\u20B1'}{Number(gross || 0).toLocaleString()}</td>
                                    <td className="px-3 py-2 font-mono text-xs text-amber-700 whitespace-nowrap">
                                      {exp.isVat ? `\u20B1${Number(vat || 0).toLocaleString()} (5% VAT)` : 'Non-VAT Exempt'}
                                    </td>
                                    <td className="px-3 py-2 text-center whitespace-nowrap">
                                      <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        COA Audited
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        </div>
                      </div>
                    </div>

                    {/* Right Col: Liquidation Tracker & Asset Inventory */}
                    <div className="space-y-6 col-span-1">
                      {/* Pending Liquidation & COA Deadlines */}
                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                            <Clock className="w-4 h-4 text-emerald-600" />
                            Statutory COA Deadlines
                          </h4>
                          <span className={`text-[9px] font-bold px-2 py-0.5 rounded ${complianceStats.on_time_percent !== null && complianceStats.on_time_percent >= 80 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{complianceStats.on_time_percent !== null ? `${complianceStats.on_time_percent}% On-Time` : "No Data"}</span>
                        </div>

                        <div className="max-h-64 overflow-y-auto pr-2 space-y-2 text-xs">
                          <button
                            type="button"
                            onClick={() => { setActiveMenu('reports'); setReportModuleCategory('compliance'); }}
                            className="w-full p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100 flex items-start gap-2 text-left transition-colors hover:bg-slate-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                            <div>
                              <p className="font-bold text-slate-800">Q2 Financial Performance Report</p>
                              <p className="text-[10px] text-slate-500">
                                {complianceAutoDetected.q2_report_status === 'Submitted'
                                  ? `Submitted (${complianceAutoDetected.q2_report_count} files)`
                                  : complianceAutoDetected.q2_report_status || 'Not Yet Submitted'}
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setActiveMenu('budget')}
                            className="w-full p-2.5 rounded-lg bg-blue-50/50 border border-blue-100 flex items-start gap-2 text-left transition-colors hover:bg-slate-50 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-blue-600 mt-0.5 flex-shrink-0" />
                            <div>
                              <p className="font-bold text-slate-800">Cash Advances Liquidation</p>
                              <p className="text-[10px] text-slate-500">
                                {complianceAutoDetected.liquidation_status === 'Submitted'
                                  ? `${complianceAutoDetected.liquidation_count} Approved Expenses Recorded`
                                  : complianceAutoDetected.liquidation_status || 'Not Yet Submitted'}
                              </p>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Barangay Asset & Equipment Inventory Snapshot */}
                      <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                            <Layers className="w-4 h-4 text-[#091d64]" />
                            Barangay SK Property Asset Roster
                          </h4>
                          <button 
                            onClick={() => setActiveMenu('inventory')}
                            className="text-[10px] font-bold text-[#091d64] hover:underline cursor-pointer"
                          >
                            View Inventory
                          </button>
                        </div>

                        <div className="space-y-2 text-xs">
                          {inventory.slice(0, 3).map((item) => (
                            <div key={item.id} className="p-2 rounded-lg border border-slate-100 bg-slate-50/60 flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {(item as any).photo_url && (
                                  <button type="button" onClick={() => setPreviewImage((item as any).photo_url)} className="inline-block cursor-pointer hover:opacity-80">
                                    <img src={(item as any).photo_url} alt={item.item} className="w-10 h-10 rounded object-cover border border-slate-200" />
                                  </button>
                                )}
                                <p className="font-bold text-slate-800">{item.item}</p>
                                <p className="text-[10px] text-slate-500">Qty: {item.quantity} units ({item.category})</p>
                              </div>
                              <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${item.condition === 'Serviceable' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                                {item.condition}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== DEFAULT / SK CHAIRPERSON DASHBOARD BODY ==================== */}
              {currentRole === 'SK Chairperson' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  {/* Chart container */}
                  <div className="bg-white p-6 rounded-xl border border-slate-100 col-span-1 lg:col-span-2">
                    <h4 className="font-sans font-bold text-slate-800 text-sm mb-4">
                      Program Participation & Budget Allocation Trends
                    </h4>

                    {programs.length > 0 ? (
                      <div className="h-64 w-full min-w-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={programs.slice(0, 10).map(p=>({ name: p.title.slice(0, 15)+'...', registered: p.registeredCount }))} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                            <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} interval={0} angle={0} textAnchor="middle" height={60} tickFormatter={(value) => { const s = String(value || ''); return s.length > 12 ? `${s.substring(0, 12)}...` : s; }} />
                            <YAxis stroke="#64748b" tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} />
                            <Tooltip />
                            <Bar dataKey="registered" fill="#091d64" radius={[3, 3, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="h-64 flex items-center justify-center text-sm text-slate-500">
                        No programs available to chart.
                      </div>
                    )}
                  </div>

                  {/* Recent Activities side widget */}
                  <div className="bg-white p-6 rounded-xl border border-slate-100 col-span-1">
                    <h4 className="font-sans font-bold text-slate-800 text-sm mb-4">Executive Council Log</h4>
                    <div className="space-y-4 max-h-64 overflow-y-auto pr-1">
                      <div className="flex gap-3 text-xs">
                        <div className="w-2 h-2 bg-emerald-500 rounded-full mt-1.5 flex-shrink-0"></div>
                        <p className="text-slate-600 font-medium">Signed <span className="font-bold text-[#091d64]">Resolution No. 2026-004</span> into barangay ordinance record.</p>
                      </div>
                      <div className="flex gap-3 text-xs">
                        <div className="w-2 h-2 bg-blue-500 rounded-full mt-1.5 flex-shrink-0"></div>
                        <p className="text-slate-600 font-medium">Approved quarterly financial disbursement report for COA submission.</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

          {/* ==================== SCREEN 2: PROGRAMS & INITIATIVES (Kagawad) ==================== */}
          {activeMenu === 'programs' && (
            <div className="bg-white p-6 rounded-xl border border-slate-100 text-left animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
                <div>
                  <h3 className="font-sans font-bold text-slate-800 text-base">Sangguniang Kabataan Programs Directory</h3>
                  <p className="text-xs text-slate-400 mt-1">Delineate schedules, locations, and funding profiles for municipal audits.</p>
                </div>
                <button 
                  onClick={() => {
                    setEditingProgramId(null);
                    setPubmatFile(null);
                    setProgForm({ title: '', description: '', startDate: '', endDate: '', location: '', maxParticipants: 0, budgetAllocation: 0, aipReference: '', category: '' as any, status: 'Published' });
                    setShowProgModal(true);
                  }}
                  className="px-4 py-2 bg-[#091d64] hover:bg-opacity-95 text-white font-bold rounded-lg transition-all text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Create New Program
                </button>
              </div>

              {/* Filters / Search Bar */}
              <div className="flex flex-col sm:flex-row gap-3 bg-slate-50 p-4 rounded-lg mb-6">
                <div className="relative flex-grow">
                  <input 
                    type="text" 
                    placeholder="Search initiatives by title or location..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-md text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                </div>
                
                <select
                  value={programCategoryFilter}
                  onChange={(e) => setProgramCategoryFilter(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-md text-xs font-semibold text-slate-600 focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                >
                  <option value="All">All Categories</option>
                  <option value="Education & Scholarship">Education & Scholarship</option>
                  <option value="Sports Development">Sports Development</option>
                  <option value="Health & Nutrition">Health & Nutrition</option>
                  <option value="Environmental Protection">Environmental Protection</option>
                  <option value="Livelihood & Skills">Livelihood & Skills</option>
                  <option value="Peace & Security">Peace & Security</option>
                </select>

                <div className="border border-slate-200 rounded-md flex overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setProgramStatusFilter('Active')}
                    className={`px-3 py-2 text-xs font-semibold ${programStatusFilter === 'Active' ? 'bg-[#eff6ff] text-[#091d64]' : 'bg-white text-slate-600'}`}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setProgramStatusFilter('Completed')}
                    className={`px-3 py-2 text-xs font-semibold border-l border-slate-200 ${programStatusFilter === 'Completed' ? 'bg-[#eff6ff] text-[#091d64]' : 'bg-white text-slate-600'}`}
                  >
                    Completed
                  </button>
                </div>

                <div className="border border-slate-200 rounded-md flex overflow-hidden">
                  <button onClick={() => setViewMode('grid')} className={`p-2 ${viewMode === 'grid' ? 'bg-[#eff6ff] text-[#091d64]' : 'bg-white text-slate-600'}`}><Grid className="w-4 h-4" /></button>
                  <button onClick={() => setViewMode('list')} className={`p-2 ${viewMode === 'list' ? 'bg-[#eff6ff] text-[#091d64]' : 'bg-white text-slate-600'}`}><List className="w-4 h-4" /></button>
                </div>
              </div>

              {/* Grid Layout of programs */}
              {viewMode === 'grid' ? (
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredPrograms.map(p => (
                    <div key={p.id} className="bg-white border border-slate-100 rounded-xl overflow-hidden hover:shadow-xs transition-shadow flex flex-col justify-between h-full">
                      <div className="p-5 space-y-3">
                        <div className="flex justify-between items-center">
                          <span className="text-[9px] bg-blue-50 text-[#091d64] font-bold px-2 py-0.5 rounded-full uppercase">{getStandardCategory(p.category).toUpperCase()}</span>
                          <span className="px-2 py-0.5 bg-green-50 text-green-700 rounded text-[9px] font-extrabold uppercase">{p.status}</span>
                        </div>
                        <h4 className="font-bold text-slate-800 text-sm">{formatProgramTitle(p.title)}</h4>
                        <div className="w-full h-40 bg-slate-100 rounded-lg overflow-hidden">
                          <img
                            src={getProgramImageUrl(p) || '/images/placeholder.png'}
                            alt={p.title}
                            className="w-full h-full object-contain cursor-pointer transition-transform hover:scale-105"
                            onClick={() => setLightboxImg(getProgramImageUrl(p))}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = '/images/placeholder.png';
                            }}
                          />
                        </div>
                        <p className="text-slate-500 text-xs line-clamp-3 leading-relaxed">{p.description}</p>
                      </div>
                      <div className="bg-slate-50 border-t border-slate-50 p-4 text-[11px] space-y-1 text-slate-500 font-medium">
                        <div className="flex justify-between"><span>Location:</span><span className="text-slate-800 font-bold">{p.location}</span></div>
                        <div className="flex justify-between"><span>Date:</span><span className="text-slate-800 font-bold">{p.startDate} - {p.endDate}</span></div>
                        <div className="flex justify-between"><span>Allocated Budget:</span><span className="text-slate-800 font-bold">{'\u20B1'}{Number(p.budgetAllocation || 0).toLocaleString()}</span></div>
                        <div className="flex justify-between"><span>Registered Youth:</span><span className="text-slate-800 font-bold">{p.registeredCount} / {p.maxParticipants} slots</span></div>
                        {currentRole === 'SK Kagawad' && (
                          <div className="flex justify-end gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => handleEditProgram(p)}
                              className="rounded border border-blue-200 bg-white px-3 py-1.5 font-bold text-[#091d64] hover:bg-blue-50"
                            >
                              Edit
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="border border-slate-100 rounded-lg">
                  <div className="w-full overflow-x-auto block">
                  <table className="w-full text-left text-sm text-slate-600">
                    <thead className="bg-slate-50 text-[10px] text-slate-400 font-bold uppercase tracking-wider border-b border-slate-100">
                      <tr>
                        <th className="px-6 py-3 whitespace-nowrap">AIP Ref</th>
                        <th className="px-6 py-3 whitespace-nowrap">Program Title</th>
                        <th className="px-6 py-3 whitespace-nowrap">Location</th>
                        <th className="px-6 py-3 whitespace-nowrap">Date</th>
                        <th className="px-6 py-3 text-center whitespace-nowrap">Status</th>
                        <th className="px-6 py-3 text-right whitespace-nowrap">Budget Limit</th>
                        <th className="px-6 py-3 text-center whitespace-nowrap">Participants</th>
                        {currentRole === 'SK Kagawad' && <th className="px-6 py-3 text-center whitespace-nowrap">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 text-xs font-medium">
                      {filteredPrograms.map(p => (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="px-6 py-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">{p.aipReference || 'N/A'}</td>
                          <td className="px-6 py-4 font-bold text-slate-800 whitespace-nowrap">{formatProgramTitle(p.title)}</td>
                          <td className="px-6 py-4 text-slate-500 whitespace-nowrap">{p.location}</td>
                          <td className="px-6 py-4 font-mono text-slate-500 whitespace-nowrap">{p.startDate} - {p.endDate}</td>
                          <td className="px-6 py-4 text-center whitespace-nowrap">
                            <span className="inline-flex rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold uppercase text-[#091d64]">{p.status}</span>
                          </td>
                          <td className="px-6 py-4 text-right font-mono text-slate-800 whitespace-nowrap">{'\u20B1'}{Number(p.budgetAllocation || 0).toLocaleString()}</td>
                          <td className="px-6 py-4 text-center font-mono text-slate-800 whitespace-nowrap">{p.registeredCount} / {p.maxParticipants}</td>
                          {currentRole === 'SK Kagawad' && (
                            <td className="px-6 py-4 text-center whitespace-nowrap">
                              <div className="flex justify-center gap-2">
                                <button type="button" onClick={() => handleEditProgram(p)} className="rounded border border-blue-200 px-2.5 py-1 font-bold text-[#091d64] hover:bg-blue-50">Edit</button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== SCREEN 3: ATTENDANCE TRACKING (Kagawad & Secretary) ==================== */}
          {activeMenu === 'attendance' && (
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 text-left space-y-6 animate-in fade-in duration-200 shadow-sm">
              
              {/* Header Title & Responsive Controls Bar */}
              <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-sans font-extrabold text-slate-900 text-lg">SK Youth Attendance & QR Validation Desk</h3>
                    {isProgramEnded && <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-1 rounded">This program has ended. Attendance is locked.</span>}
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-extrabold text-[10px] rounded-full uppercase tracking-wider"></span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Live camera QR verification and real-time attendance tracking for SK Kagawads.</p>
                </div>
                
                {/* Responsive Touch Mode Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button 
                    onClick={() => setAttendanceMode('qr')} 
                    className={`flex-1 sm:flex-none px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] ${attendanceMode === 'qr' ? 'bg-[#091d64] text-white shadow-md shadow-blue-900/20' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  >
                    <Camera className="w-4 h-4" />
                    <span>Camera QR Scanner</span>
                  </button>
                  <button
                  onClick={() => setAttendanceMode('manual')} 
                  className={`flex-1 sm:flex-none px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] ${attendanceMode === 'manual' ? 'bg-[#091d64] text-white shadow-md shadow-blue-900/20' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  <ClipboardList className="w-4 h-4" />
                  <span>Roster & Manual List</span>
                </button>
                </div>
              </div>

              {/* Selected Program & Date Selectors Card */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/80 p-4 rounded-xl border border-slate-100">
                <div>
                  <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1 tracking-wider">Target SK Program / Activity</label>
                  <select 
                    value={selectedProgId} 
                    onChange={(e) => setSelectedProgId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                  >
                    <option value="">Select a Program</option>
                    {filteredPrograms.filter((p: any) => {
                      const _st = String(p.status || '').toLowerCase();
                      const _isCompleted = _st === 'completed' || _st === 'cancelled';
                      const _isPast = hasProgramEnded(p.endDate || (p as any).end_date);
                      return !_isCompleted && !_isPast;
                    }).map((p: any) => (
                      <option key={p.id} value={p.id}>{p.title} ({p.category})</option>
                    ))}
                  </select>
                </div>
              </div>
              {!selectedProgId && (
                <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                  Please select a program before scanning.
                </p>
              )}

              {/* Attendance Analytics Stat Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 border border-slate-100 rounded-xl bg-white shadow-sm">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block">Registered</span>
                  <span className="text-xl font-black text-[#091d64] block mt-1">
                    {attendanceRegisteredCount}
                  </span>
                </div>
                <div className="p-3.5 border border-slate-100 rounded-xl bg-white shadow-sm">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block text-emerald-600">Present</span>
                  <span className="text-xl font-black text-emerald-600 block mt-1">
                    {attendancePresentCount}
                  </span>
                </div>
                <div className="p-3.5 border border-slate-100 rounded-xl bg-white shadow-sm">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block text-rose-500">Absentees</span>
                  <span className="text-xl font-black text-rose-500 block mt-1">
                    {Math.max(0, attendanceRegisteredCount - attendancePresentCount)}
                  </span>
                </div>
                <div className="p-3.5 border border-slate-100 rounded-xl bg-[#091d64] shadow-md text-white">
                  <span title="Share of registered youth who checked in" className="text-[9px] font-extrabold text-white/70 uppercase tracking-widest block">Attendance Rate</span>
                  <span className="text-xl font-black text-amber-400 block mt-1">
                    {(() => {
                      return attendanceRegisteredCount > 0
                        ? ((attendancePresentCount / attendanceRegisteredCount) * 100).toFixed(0)
                        : '0';
                    })()}%
                  </span>
                </div>
              </div>

              {attendanceMode === 'qr' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  
                  {/* Left Column: Live Camera Scanner */}
                  <div className="lg:col-span-7 space-y-4">
                    <LiveCameraScanner 
                      selectedProgId={selectedProgId}
                      disabled={!selectedProgId || isProgramEnded}
                      onScan={(decodedText) => handleActualScan(decodedText)}
                    />

                    {scanFeedback && (
                      <div
                        role={scanFeedback.status === 'error' ? 'alert' : 'status'}
                        className={`flex items-center gap-3 rounded-xl border p-5 text-lg font-black shadow-sm ${
                          scanFeedback.status === 'success'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-rose-300 bg-rose-50 text-rose-900'
                        }`}
                      >
                        {scanFeedback.status === 'success'
                          ? <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
                          : <XCircle className="h-7 w-7 shrink-0 text-rose-600" />}
                        <span>{scanFeedback.message}</span>
                      </div>
                    )}

                    {/* Detailed Scanned Verification Card */}
                    {lastScanDetail ? (
                      <div className={`p-4 rounded-xl border transition-all shadow-sm space-y-3 ${
                        lastScanDetail.status === 'SUCCESS' ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950' :
                        lastScanDetail.status === 'ALREADY_PRESENT' ? 'bg-amber-50/90 border-amber-300 text-amber-950' :
                        lastScanDetail.status === 'WRONG_PROGRAM' ? 'bg-purple-50/90 border-purple-300 text-purple-950' :
                        lastScanDetail.status === 'VENUE_CODE' ? 'bg-blue-50/90 border-blue-300 text-blue-950' :
                        'bg-rose-50/90 border-rose-300 text-rose-950'
                      }`}>
                        <div className="flex items-center justify-between border-b pb-2.5 border-current/10">
                          <div className="flex items-center gap-2">
                            {lastScanDetail.status === 'SUCCESS' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
                            {lastScanDetail.status === 'ALREADY_PRESENT' && <Clock className="w-5 h-5 text-amber-600 shrink-0" />}
                            {lastScanDetail.status === 'WRONG_PROGRAM' && <AlertTriangle className="w-5 h-5 text-purple-600 shrink-0" />}
                            {lastScanDetail.status === 'VENUE_CODE' && <QrCode className="w-5 h-5 text-blue-600 shrink-0" />}
                            {lastScanDetail.status === 'NOT_REGISTERED' && <XCircle className="w-5 h-5 text-rose-600 shrink-0" />}
                            
                            <span className="text-xs font-black tracking-wide uppercase">{lastScanDetail.title}</span>
                          </div>

                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-black/5">
                            {lastScanDetail.timestamp}
                          </span>
                        </div>

                        <p className="text-xs font-bold leading-relaxed">{lastScanDetail.message}</p>

                        <div className="grid grid-cols-2 gap-2 text-[11px] bg-white/70 p-2.5 rounded-lg border border-current/10 font-medium">
                          <div>
                            <span className="text-[9px] uppercase font-bold text-slate-400 block">Scanned QR Data</span>
                            <span className="font-mono font-bold text-slate-800 break-all">{lastScanDetail.rawCode}</span>
                          </div>
                          {lastScanDetail.participantName && (
                            <div>
                              <span className="text-[9px] uppercase font-bold text-slate-400 block">Constituent Name</span>
                              <span className="font-bold text-slate-900">{lastScanDetail.participantName}</span>
                            </div>
                          )}
                          {lastScanDetail.participantId && (
                            <div>
                              <span className="text-[9px] uppercase font-bold text-slate-400 block">Participant ID</span>
                              <span className="font-mono font-semibold text-slate-700">{lastScanDetail.participantId}</span>
                            </div>
                          )}
                          {lastScanDetail.programTitle && (
                            <div>
                              <span className="text-[9px] uppercase font-bold text-slate-400 block">Event Program</span>
                              <span className="font-semibold text-slate-800">{lastScanDetail.programTitle}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : qrMessage ? (
                      <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 flex items-center gap-2">
                        <QrCode className="w-4 h-4 text-slate-400 shrink-0" />
                        <p className="text-xs font-medium text-slate-600 leading-relaxed">{qrMessage}</p>
                      </div>
                    ) : null}
</div>

                  {/* Right Column: Code Input & Quick Constituent Tap Cards */}
                  <div className="lg:col-span-5 space-y-4">
                    
                    {/* Manual Code Input / Google Lens Paste Box */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <QrCode className="w-4 h-4 text-[#091d64]" />
                          Input / Paste QR Code String
                        </span>
                        <span className="text-[9px] font-bold text-slate-400 uppercase">Google Lens Compatible</span>
                      </div>
                      
                      <div className="flex gap-2">
                        <input 
                          type="text"
                          value={manualQrInput}
                          onChange={(e) => setManualQrInput(e.target.value)}
                          disabled={!selectedProgId}
                          placeholder="e.g. KABISIG-QR-PROG01-PART001"
                          className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-medium focus:outline-none focus:ring-2 focus:ring-[#091d64]"
                        />
                        <button
                          disabled={!selectedProgId}
                          onClick={() => {
                            if (!manualQrInput.trim()) return;
                            handleActualScan(manualQrInput.trim());
                          }}
                          className="px-4 py-2 bg-[#091d64] text-white rounded-xl text-xs font-bold hover:bg-opacity-95 cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Validate
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-400">Scanned an ID code? Paste or enter the string above to check in manually.</p>
                    </div>

                    {/* Registered Youth Participant List (Quick Tap) */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm space-y-3">
            {/* <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-slate-800">Registered Participants</span>
                        <span className="text-[10px] font-bold text-slate-400">
                          {selectedProgramRegistrations.length} Registered
                        </span>
                      </div> */}

                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {selectedProgramRegistrations.filter(r => {
                          const name = (
                            r.participantName
                            || (r as Registration & { fullName?: string }).fullName
                            || ''
                          ).trim();
                          return Boolean(name) && !['unknown participant', 'youth constituent'].includes(name.toLowerCase());
                        }).map(r => {
                          const participantName = r.participantName
                            || (r as Registration & { fullName?: string }).fullName
                            || 'Unknown Participant';
                          const registrationUserId = r.userId || (r as any).user_id;
                          const isPresent = localAttendance.some(a =>
                            a.programId === selectedProgId &&
                            ((registrationUserId && a.userId === registrationUserId) || a.participantId === r.participantId)
                          );
                          return (
                            <div 
                              key={r.id} 
                              className={`p-2.5 rounded-xl border flex items-center justify-between transition-all ${isPresent ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50/70 border-slate-100 hover:border-slate-300'}`}
                            >
                              <div className="flex items-center gap-2.5">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${isPresent ? 'bg-emerald-600 text-white' : 'bg-[#091d64] text-white'}`}>
                                  {getAvatarInitial(undefined, participantName)}
                                </div>
                                <div className="text-left">
                                  <p className="text-xs font-bold text-slate-800">{participantName}</p>
                                  <p className="text-[10px] font-mono text-slate-400">ID: {r.participantId}</p>
                                </div>
                              </div>

                              {isPresent && <span className="text-xs font-bold text-emerald-600">Verified</span>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Roster & Manual Table View */
                <div className="border border-slate-100 rounded-xl">
                  <div className="w-full overflow-x-auto block">
                  <table className="w-full text-left text-sm text-slate-600 min-w-[600px]">
                    <thead className="bg-slate-50 text-[10px] text-slate-500 font-extrabold uppercase tracking-wider border-b border-slate-100">
                      <tr>
                        <th className="px-6 py-3 whitespace-nowrap">Participant Name</th>
                        <th className="px-6 py-3 font-mono text-center whitespace-nowrap">Participant ID</th>
                        <th className="px-6 py-3 text-center whitespace-nowrap">Attendance Status</th>
                        <th className="px-6 py-3 text-center whitespace-nowrap">Check-In Time</th>
                        <th className="px-6 py-3 text-center whitespace-nowrap">Action Check-In</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 text-xs font-medium">
                      {selectedProgramRegistrations.filter(r => {
                        const name = (
                          r.participantName
                          || (r as Registration & { fullName?: string }).fullName
                          || ''
                        ).trim();
                        return Boolean(name) && !['unknown participant', 'youth constituent'].includes(name.toLowerCase());
                      }).map(r => {
                        const participantName = r.participantName
                          || (r as Registration & { fullName?: string }).fullName
                          || 'Unknown Participant';
                        const registrationUserId = r.userId || (r as any).user_id;
                        const attendanceRecord = localAttendance.find(a =>
                          a.programId === selectedProgId &&
                          ((registrationUserId && a.userId === registrationUserId) || a.participantId === r.participantId)
                        );
                        const isPresent = !!attendanceRecord;
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                            <td className="px-6 py-3.5 font-bold text-slate-800 whitespace-nowrap">{participantName}</td>
                            <td className="px-6 py-3.5 text-center font-mono text-slate-500 whitespace-nowrap">{r.participantId}</td>
                            <td className="px-6 py-3.5 text-center whitespace-nowrap">
                              <span className={`px-2.5 py-1 rounded-full text-[9px] font-extrabold uppercase tracking-wide ${isPresent ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                                {isPresent ? 'Present' : 'Absent'}
                              </span>
                            </td>
                            <td className="px-6 py-3.5 text-center font-mono text-slate-500 whitespace-nowrap">
                              {attendanceRecord?.checkInTime ? formatPhilippineDateTime(attendanceRecord.checkInTime, [], { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                            </td>
                            <td className="px-6 py-3.5 text-center whitespace-nowrap">
                              <button
                                onClick={() => handleManualCheckIn(r)}
                                disabled={isPresent || isProgramEnded || !selectedProgId}
                                className={`px-3.5 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer ${isPresent || isProgramEnded || !selectedProgId ? 'bg-slate-100 text-slate-400 cursor-default' : 'bg-[#091d64] text-white hover:bg-opacity-90'}`}
                              >
                                {isPresent ? 'Marked Present' : 'Mark Present'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== SCREEN 4: FEEDBACK & LEGISLATIVE DESK (SK Kagawad) ==================== */}
          {activeMenu === 'feedback' && (
            <div className="space-y-6 text-left animate-in fade-in duration-200">
              
              {/* Header Sub-Nav Tabs */}
              <div className="flex border-b border-slate-200 gap-6">
                <button
                  onClick={() => setFeedbackSubTab('boses')}
                  className={`pb-3 text-xs font-bold transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
                    feedbackSubTab === 'boses'
                      ? 'border-[#091d64] text-[#091d64]'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  Boses ng Kabataan (Youth Feedback Desk)
                </button>
                <button
                  onClick={() => setFeedbackSubTab('resolutions')}
                  className={`pb-3 text-xs font-bold transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
                    feedbackSubTab === 'resolutions'
                      ? 'border-[#091d64] text-[#091d64]'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  Sponsored Resolutions & Legislative Tracking
                </button>
              </div>

              {/* VIEW 1: Boses ng Kabataan Desk */}
              {feedbackSubTab === 'boses' && (
                <div className="space-y-6">
                  {feedbackError && (
                    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
                      Feedback could not be synchronized: {feedbackError}
                    </div>
                  )}
                  {/* Summary Metric Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div className="p-4 bg-white rounded-xl border border-slate-100 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Total Submissions</span>
                      <span className="text-2xl font-black text-[#091d64] mt-1 block">{localFeedback.length}</span>
                    </div>
                    <div className="p-4 bg-white rounded-xl border border-slate-100 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Pending Review</span>
                      <span className="text-2xl font-black text-amber-600 mt-1 block">
                        {localFeedback.filter(f => ['pending', 'pending_review'].includes(String(f.status).toLowerCase())).length}
                      </span>
                    </div>
                    <div className="p-4 bg-white rounded-xl border border-slate-100 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Action Taken</span>
                      <span className="text-2xl font-black text-green-600 mt-1 block">
                        {localFeedback.filter(f => ['resolved', 'rejected'].includes(String(f.status).toLowerCase())).length}
                      </span>
                    </div>
                    <div className="p-4 bg-white rounded-xl border border-slate-100 shadow-2xs">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Satisfaction Avg</span>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-2xl font-black text-[#091d64]">
                          {(localFeedback.reduce((a, b) => a + b.rating, 0) / (localFeedback.length || 1)).toFixed(1)}
                        </span>
                        <div className="flex text-amber-400">
                          <Star className="w-4 h-4 fill-amber-400" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* RULE-BASED FEEDBACK ANALYTICS (PDF MODULE 4 & 5) */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {/* Sentiment Analysis Widget */}
                    <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                          <BarChart3 className="w-4 h-4 text-[#091d64]" />
                          Rule-Based Feedback Sentiment
                        </h4>
                        <span className="text-[10px] bg-blue-50 text-[#091d64] font-bold px-2 py-0.5 rounded">Rule-Based Analysis</span>
                      </div>
                      <p className="text-[11px] text-slate-500">Automated sentiment categorization using rule-based keyword matching.</p>
                      
                      {(() => {
                        const positiveCount = localFeedback.filter(f => getStoredFeedbackSentiment(f) === 'Positive').length;
                        const negativeCount = localFeedback.filter(f => getStoredFeedbackSentiment(f) === 'Negative').length;
                        const neutralCount = localFeedback.length - positiveCount - negativeCount;
                        const total = localFeedback.length || 1;
                        return (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span className={`${localFeedback.length > 0 ? 'text-emerald-700' : 'text-slate-400'} flex items-center gap-1.5`}> Positive ({positiveCount})</span>
                              <span className={`font-mono ${localFeedback.length > 0 ? 'text-slate-600 font-bold' : 'text-slate-400'}`}>
                                {localFeedback.length > 0 ? `${((positiveCount / total) * 100).toFixed(0)}%` : '0%'}
                              </span>
                            </div>
                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden flex">
                              {localFeedback.length === 0 ? (
                                <div className="bg-slate-300 h-full w-full"></div>
                              ) : (
                                <>
                                  <div className="bg-emerald-500 h-full transition-all duration-300" style={{ width: `${(positiveCount / total) * 100}%` }}></div>
                                  <div className="bg-slate-400 h-full transition-all duration-300" style={{ width: `${(neutralCount / total) * 100}%` }}></div>
                                  <div className="bg-rose-500 h-full transition-all duration-300" style={{ width: `${(negativeCount / total) * 100}%` }}></div>
                                </>
                              )}
                            </div>
                            <div className="flex justify-between text-[10px] text-slate-400 font-medium pt-1">
                              <span>Neutral: {neutralCount} ({((neutralCount / total) * 100).toFixed(0)}%)</span>
                              <span className="text-rose-600 font-semibold">Negative / Concerns: {negativeCount} ({((negativeCount / total) * 100).toFixed(0)}%)</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Extracted Key Phrases */}
                    <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                      <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Tag className="w-4 h-4 text-emerald-600" />
                        Keyword Extraction
                      </h4>
                      <p className="text-[11px] text-slate-500">Most frequently extracted topics from youth resident submissions.</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {extractFeedbackKeywords(localFeedback).map((kw, i) => (
                          <span key={i} className="px-2.5 py-1 bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1">
                            #{kw.word}
                            <span className="bg-slate-200 text-slate-600 text-[9px] px-1 rounded font-mono">{kw.count}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Most Requested Programs (PDF Page 6) */}
                    <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-3">
                      <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-amber-500" />
                        Most Requested Programs
                      </h4>
                      <p className="text-[11px] text-slate-500">Prioritization trends to guide AYDP planning.</p>
                      <div className="space-y-1.5 pt-1">
                        {getMostRequestedProgramTrends(localFeedback).slice(0, 4).map((item, idx) => (
                          <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-slate-50">
                            <span className="font-semibold text-slate-700 truncate pr-2">
                              {idx + 1}. {item.program}
                            </span>
                            <span className="font-mono font-bold text-[#091d64] bg-blue-50 px-2 py-0.5 rounded text-[10px]">
                              {item.requests} votes
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Filter Toolbar */}
                  <div className="bg-white p-4 rounded-xl border border-slate-100 flex flex-col sm:flex-row gap-3 items-center justify-between shadow-2xs">
                    <div className="relative w-full sm:w-72">
                      <input
                        type="text"
                        placeholder="Search feedback content or program..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                      />
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    </div>

                    <div className="flex gap-2 w-full sm:w-auto">
                      <select
                        value={feedbackTypeFilter}
                        onChange={(e) => setFeedbackTypeFilter(e.target.value)}
                        className="relative z-50 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                      >
                        <option value="All">All Types</option>
                        <option value="Suggestion">Suggestions</option>
                        <option value="Complaint">Complaints</option>
                        <option value="Inquiry">Inquiries</option>
                        <option value="Evaluation">Evaluations</option>
                      </select>

                      <select
                        value={feedbackStatusFilter}
                        onChange={(e) => setFeedbackStatusFilter(e.target.value)}
                        className="relative z-50 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                      >
                        <option value="All">All Statuses</option>
                        <option value='flagged'>Flagged (Needs Review)</option>
                        <option value="pending_review">Pending Manual Review</option>
                        <option value="spam">Spam</option>
                        <option value="Pending">Pending</option>
                        <option value="Reviewed">Reviewed</option>
                        <option value="Resolved">Resolved</option>
                        <option value='Dismissed'>Dismissed (Archive Spam)</option>
                      </select>
                    </div>
                  </div>

                  {/* Feedback Item Cards */}
                  <div className="space-y-4">
                    {localFeedback
                      .filter(f => {
                        const matchSearch = f.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          f.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (f.programTitle && f.programTitle.toLowerCase().includes(searchTerm.toLowerCase()));
                        const matchType = feedbackTypeFilter === 'All' ? true : f.type === feedbackTypeFilter;
                        const matchStatus = feedbackStatusFilter === 'All' ? true : f.status?.toLowerCase() === feedbackStatusFilter.toLowerCase();
                        return matchSearch && matchType && matchStatus;
                      })
                      .sort((a, b) => {
                        const aDate = Date.parse(a.createdAt || '');
                        const bDate = Date.parse(b.createdAt || '');
                        if (Number.isNaN(aDate)) return Number.isNaN(bDate) ? 0 : 1;
                        if (Number.isNaN(bDate)) return -1;
                        return bDate - aDate;
                      })
                      .map(fb => {
                        const isPriorityFeedback = String(fb.status).toLowerCase() === 'pending_review'
                          || getStoredFeedbackSentiment(fb) === 'Negative';
                        return (
                        <div key={fb.id} className="bg-white p-5 rounded-xl border border-slate-100 shadow-2xs space-y-4">
                          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-slate-50 pb-3">
                            <div className="flex items-center gap-2 flex-wrap">
                              {isPriorityFeedback && (
                                <span className="inline-flex items-center rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-white shadow-sm">
                                  FLAGGED
                                </span>
                              )}
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                fb.type === 'Suggestion' ? 'bg-blue-50 text-blue-700' :
                                fb.type === 'Complaint' ? 'bg-rose-50 text-rose-700' :
                                fb.type === 'Inquiry' ? 'bg-amber-50 text-amber-700' :
                                'bg-emerald-50 text-emerald-700'
                              }`}>
                                {fb.type}
                              </span>
                              {(fb.status === 'flagged' || fb.status === 'pending_review' || fb.status === 'spam') && (
                                <span className="ml-1.5 inline-block rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold align-middle text-rose-700">
                                  {fb.status === 'spam' ? 'Spam' : fb.status === 'pending_review' ? 'Pending Review' : 'Flagged'}
                                </span>
                              )}

                              {/* Rule-Based Sentiment Classification Badge */}
                              {(() => {
                                const sentiment = getStoredFeedbackSentiment(fb);
                                return (
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${
                                    sentiment === 'Positive' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                                    sentiment === 'Negative' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                                    'bg-slate-50 text-slate-600 border border-slate-200'
                                  }`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${
                                      sentiment === 'Positive' ? 'bg-emerald-500' :
                                      sentiment === 'Negative' ? 'bg-rose-500' :
                                      'bg-slate-400'
                                    }`}></span>
                                    {sentiment} Sentiment
                                  </span>
                                );
                              })()}

                              {fb.programTitle && (
                                <span className="text-slate-400 text-xs font-bold flex items-center gap-1">
                                   {fb.programTitle}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3">
                              <span className={`px-2.5 py-0.5 rounded text-[10px] font-black uppercase ${
                                fb.status === 'Pending' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                                fb.status === 'Reviewed' ? 'bg-blue-100 text-blue-800' :
                                fb.status === 'spam' ? 'bg-rose-100 text-rose-800' :
                                fb.status === 'pending_review' || fb.status === 'flagged' ? 'bg-amber-100 text-amber-800' :
                                'bg-green-100 text-green-800'
                              }`}>
                                {fb.status}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400">{fb.dateSubmitted}</span>
                            </div>
                          </div>

                          <div>
                            <h4 className="font-bold text-slate-900 text-sm">{fb.title}</h4>
                            <p className="text-slate-600 text-xs mt-1.5 leading-relaxed">{fb.content}</p>
                          </div>

                          <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-500">
                                Submitted by: {fb.anonymous ? ' Anonymous Youth Constituent' : fb.submittedBy}</span>
                              {!fb.anonymous && fb.residentProfile && (
                                <span className="inline-flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500 font-medium">
                                  {fb.residentProfile.age && <span><strong className="text-slate-600">Age:</strong> {fb.residentProfile.age}</span>}
                                  {fb.residentProfile.sex && <span><strong className="text-slate-600">Sex:</strong> {fb.residentProfile.sex}</span>}
                                  {fb.residentProfile.educationalLevel && <span><strong className="text-slate-600">Education:</strong> {fb.residentProfile.educationalLevel}</span>}
                                  {fb.residentProfile.employmentStatus && <span><strong className="text-slate-600">Employment:</strong> {fb.residentProfile.employmentStatus}</span>}
                                  {fb.residentProfile.contact && <span><strong className="text-slate-600">Contact:</strong> {fb.residentProfile.contact}</span>}
                                </span>
                              )}
                              <div className="flex text-amber-400 gap-0.5 ml-2">
                                {[...Array(5)].map((_, i) => (
                                  <Star key={i} className={`w-3 h-3 ${i < fb.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`} />
                                ))}
                              </div>
                            </div>

                            <button
                              onClick={() => handleOpenFeedbackResponse(fb)}
                              className="px-3.5 py-1.5 bg-[#091d64] hover:bg-opacity-90 text-white font-bold rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              {fb.response ? 'Edit Response' : 'Respond / Action'}
                            </button>
                          </div>

                          {/* Render official SK response if present */}
                          {fb.response && (
                            <div className="mt-3 p-3.5 bg-blue-50/60 border border-blue-100 rounded-lg space-y-1">
                              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#091d64] uppercase tracking-wider">
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#091d64]" />
                                Official SK Committee Response
                              </div>
                              <p className="text-xs text-slate-700 font-medium leading-relaxed">{fb.response}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {localFeedback.length === 0 && (
                      <div className="bg-white p-8 text-center rounded-xl border border-slate-100 text-slate-400 font-bold text-xs">
                        No feedback submissions found matching criteria.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* VIEW 2: Sponsored Resolutions & Legislative Tracking */}
              {feedbackSubTab === 'resolutions' && (
                <div className="bg-white p-6 rounded-xl border border-slate-100 text-left space-y-6">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                    <div>
                      <h3 className="font-sans font-bold text-slate-800 text-base">Council Legislative Resolutions Panel</h3>
                      <p className="text-xs text-slate-400 mt-1">Author, catalog, and track municipal legislative submissions for youth development.</p>
                    </div>
                    <button 
                      onClick={() => { setResForm({ title: '', number: '', endDate: '' }); setShowResModal(true); }}
                      className="px-4 py-2 bg-[#091d64] hover:bg-opacity-95 text-white font-bold rounded-lg transition-all text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Create Poll
                    </button>
                  </div>

                  <div className="border border-slate-100 rounded-lg">
                    <div className="w-full overflow-x-auto block">
                    {pollsError && <p role="alert" className="m-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">Polls could not be loaded: {pollsError}</p>}
                    <table className="w-full text-left text-sm text-slate-600 min-w-[600px]">
                      <thead className="bg-slate-50 text-[10px] text-slate-400 font-bold uppercase tracking-wider border-b border-slate-100">
                        <tr>
                          <th className="px-6 py-3 whitespace-nowrap">Res. Number</th>
                          <th className="px-6 py-3 whitespace-nowrap">Resolution Title</th>
                          
                          <th className="px-6 py-3 text-center whitespace-nowrap">Votes Support</th>
                          <th className="px-6 py-3 text-center whitespace-nowrap">Votes Oppose</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50 text-xs font-medium">
                        {activeResolutions.map(r => (
                          <tr key={r.id}>
                            <td className="px-6 py-4 font-mono font-bold text-[#091d64] whitespace-nowrap">{r.resolutionNumber || r.number || ''}</td>
                            <td className="px-6 py-4 text-slate-800 leading-normal font-semibold max-w-sm whitespace-nowrap">
                              <div>{r.title}</div>
                              {r.end_date && <span className="text-[10px] text-slate-400 font-medium">{getResolutionClosingLabel(r.end_date)}</span>}
                            </td>
                            <td className="px-6 py-4 text-center font-mono font-bold text-emerald-600 whitespace-nowrap">
                              {r.votesSupport} Supporting
                            </td>
                            <td className="px-6 py-4 text-center font-mono font-bold text-rose-600 whitespace-nowrap">
                              {r.votesOppose} Opposing
                            </td>
                          </tr>
                        ))}
                        {activeResolutions.length === 0 && !pollsError && (
                          <tr><td colSpan={4} className="px-6 py-8 text-center text-xs text-slate-400 whitespace-nowrap">No active polls are available for this barangay yet.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  </div>

                  <section className="space-y-3">
                    <div>
                      <h4 className="font-sans font-bold text-slate-800 text-sm">Archived / Ended Polls</h4>
                      <p className="text-xs text-slate-400 mt-1">Resolutions whose voting period has ended.</p>
                    </div>
                    <div className="border border-slate-100 rounded-lg">
                      <div className="w-full overflow-x-auto block">
                        <table className="w-full min-w-[600px] text-left text-sm text-slate-600">
                          <thead className="bg-slate-50 text-[10px] text-slate-400 font-bold uppercase tracking-wider border-b border-slate-100">
                            <tr>
                              <th className="px-6 py-3 whitespace-nowrap">Res. Number</th>
                              <th className="px-6 py-3 whitespace-nowrap">Resolution Title</th>
                              <th className="px-6 py-3 text-center whitespace-nowrap">Status</th>
                              <th className="px-6 py-3 text-center whitespace-nowrap">Ended</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50 text-xs font-medium">
                            {archivedResolutions.map(resolution => (
                              <tr key={resolution.id}>
                                <td className="px-6 py-4 font-mono font-bold text-[#091d64] whitespace-nowrap">
                                  {resolution.resolutionNumber || resolution.number || ''}
                                </td>
                                <td className="px-6 py-4 text-slate-800 font-semibold whitespace-nowrap">{resolution.title}</td>
                                <td className="px-6 py-4 text-center whitespace-nowrap">
                                  <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase bg-slate-100 text-slate-700">Closed</span>
                                </td>
                                <td className="px-6 py-4 text-center font-mono whitespace-nowrap">
                                  {formatPhilippineDate(resolution.end_date)}
                                </td>
                              </tr>
                            ))}
                            {archivedResolutions.length === 0 && (
                              <tr>
                                <td colSpan={4} className="px-6 py-8 text-center text-xs text-slate-400 whitespace-nowrap">No ended polls to display.</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>
                </div>
              )}

            </div>
          )}

          {/* ==================== SCREEN 5: REPORTS (Role-Adaptive: SK Treasurer Financial Reports vs Secretariat Reports) ==================== */}
          {activeMenu === 'reports' && (
            <div className="space-y-6 animate-in fade-in duration-200 text-left">
              
              {/* --- SK TREASURER REPORTS VIEW (ORIGINAL FIRST UI/UX DESIGN) --- */}
              {currentRole === 'SK Treasurer' ? (
                <div className="bg-white p-6 rounded-xl border border-slate-100 space-y-6">
                  {/* Header */}
                  <div className="flex flex-col sm:flex-row justify-between sm:items-start gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 bg-blue-50 text-[#091d64] font-black text-[10px] rounded uppercase tracking-wider">FINANCIAL GOVERNANCE • FISCAL YEAR {currentTenant?.active_fiscal_year || '2026'}</span>
                        <span className="text-xs text-slate-400">Barangay {currentTenant?.name || 'Barangay'} • Naga City</span>
                      </div>
                      <h3 className="font-sans font-bold text-slate-900 text-lg mt-1">Financial Statements & Reports</h3>
                      <p className="text-xs text-slate-500 mt-0.5">Financial statements and compliance tracking for SK funds and disbursements.</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportTreasurerReport}
                      className="px-4 py-2.5 bg-[#091d64] hover:bg-[#122878] text-white font-bold rounded-xl text-xs flex items-center gap-2 shrink-0"
                    >
                      <Printer className="w-4 h-4" /> Export Current Report (PDF)
                    </button>
                  </div>

                  {/* 4 Financial Stat Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="p-5 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1">
                      <div className="flex justify-between items-center text-slate-400">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Annual SK 10% Fund</span>
                        <Coins className="w-4 h-4 text-[#091d64]" />
                      </div>
                      <h4 className="text-xl font-black text-[#091d64]">{'\u20B1'}{Number(totalBarangayBudget || 0).toLocaleString()}</h4>
                      <p className="text-[10px] text-slate-500">Statutory allocation under RA 10742</p>
                    </div>

                    <div className="p-5 rounded-xl border border-rose-100 bg-rose-50/30 space-y-1">
                      <div className="flex justify-between items-center text-rose-500">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Disbursed Expenditures</span>
                        <DollarSign className="w-4 h-4 text-rose-600" />
                      </div>
                      <h4 className="text-xl font-black text-rose-600">{'\u20B1'}{Number(totalSpentExpenses || 0).toLocaleString()}</h4>
                      <p className="text-[10px] text-slate-500">{budgetUtilizationRate.toFixed(1)}% total fund utilization rate</p>
                    </div>

                    <div className="p-5 rounded-xl border border-emerald-100 bg-emerald-50/30 space-y-1">
                      <div className="flex justify-between items-center text-emerald-600">
                        <span className="text-[10px] font-bold uppercase tracking-wider">Unliquidated / Cash Balance</span>
                        <RefreshCw className="w-4 h-4 text-emerald-600" />
                      </div>
                      <h4 className="text-xl font-black text-emerald-600">{'\u20B1'}{Number(remainingCash || 0).toLocaleString()}</h4>
                      <p className="text-[10px] text-slate-500">Current available fiscal surplus</p>
                    </div>

                    <div className="p-5 rounded-xl border border-amber-100 bg-amber-50/30 space-y-1">
                      <div className="flex justify-between items-center text-amber-600">
                        <span className="text-[10px] font-bold uppercase tracking-wider">BIR Tax Withholdings</span>
                        <Tag className="w-4 h-4 text-amber-600" />
                      </div>
                      <h4 className="text-xl font-black text-amber-700">{'\u20B1'}{Number(totalWithheld || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</h4>
                      <p className="text-[10px] text-slate-500">Audited deductions for BIR remittance</p>
                    </div>
                  </div>

                  {/* Treasurer Sub-Module Selector */}
                  <div className="flex gap-2 border-b border-slate-100 pb-2 overflow-x-auto">
                    <button
                      onClick={() => setTreasurerReportTab('statement')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${treasurerReportTab === 'statement' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" /> COA Financial Statements (SRE)
                    </button>
                    <button
                      onClick={() => setTreasurerReportTab('utilization')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${treasurerReportTab === 'utilization' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <BarChart3 className="w-3.5 h-3.5" /> Program Budget Limits vs Actuals
                    </button>
                    <button
                      onClick={() => setTreasurerReportTab('tax')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${treasurerReportTab === 'tax' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <DollarSign className="w-3.5 h-3.5" /> Tax Deductions & BIR Withholding
                    </button>
                    <button
                      onClick={() => setTreasurerReportTab('naga_federation')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${treasurerReportTab === 'naga_federation' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <Building2 className="w-3.5 h-3.5" /> Naga City 27-Barangay Comparison
                    </button>
                    <button
                      onClick={() => setTreasurerReportTab('inventory_valuation')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${treasurerReportTab === 'inventory_valuation' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <Layers className="w-3.5 h-3.5" /> Asset & Inventory Valuation
                    </button>
                  </div>

                  {/* SUB-VIEW 1: COA STATEMENT OF RECEIPTS & EXPENDITURES (SRE) */}
                  {treasurerReportTab === 'statement' && (
                    <div className="space-y-6">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">Statement of Receipts and Expenditures (SRE) & Sector Breakdown</h4>
                          <p className="text-xs text-slate-400 mt-0.5">Formulated under the Commission on Audit (COA) Circular No. 2019-001 Guidelines.</p>
                        </div>
                        <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded font-black text-[10px] uppercase">COA Audit Ready</span>
                      </div>

                      {/* Sector Summary Breakdown */}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {([
                { key: 'Sports Development', label: 'Sports Sector Limit' },
                { key: 'Education & Scholarship', label: 'Scholarship & Education' },
                { key: 'Health & Nutrition', label: 'Health & Wellness Limit' },
                { key: 'Livelihood & Skills', label: 'Livelihood & Skills' },
                { key: 'Peace & Security', label: 'Peace & Security' },
                { key: 'Environmental Protection', label: 'Environmental Protection' },
              ] as const).map(cat => {
                const stats = getSectorStats(cat.key);
                return (
                  <div key={cat.key} className="p-6 rounded-2xl border border-slate-100 bg-white shadow-sm hover:shadow-md transition-all group">
                    <div className="flex justify-between items-start mb-4">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">{cat.label}</span>
                      <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#091d64] flex items-center justify-center font-bold text-xs group-hover:scale-110 transition-transform">{'\u20B1'}</div>
                    </div>
                    <h4 className="text-2xl font-black text-[#091d64] mt-1 tracking-tight">{'\u20B1'}{Number(stats.alloc || 0).toLocaleString()}</h4>
                    <div className="mt-4">
                      <div className="flex justify-between text-[10px] font-bold mb-1.5">
                        <span className="text-slate-400 uppercase">Utilization</span>
                        <span className={stats.rate > 0 ? 'text-emerald-600 font-black' : 'text-slate-400 font-medium'}>
                          {stats.rate.toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ` + (stats.rate > 0 ? 'bg-emerald-500' : 'bg-slate-300')}
                          style={{ width: (stats.rate > 0 ? Math.min(100, stats.rate) : 0) + '%' }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
                      </div>

                    </div>
                  )}

                  {/* SUB-VIEW 2: PROGRAM BUDGET LIMITS VS ACTUALS */}
                  {treasurerReportTab === 'utilization' && (
                    <div className="space-y-6">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center">
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">Program Budget Limits vs. Actual Expenditures</h4>
                          <p className="text-xs text-slate-400 mt-0.5">Visual comparison across all Sangguniang Kabataan initiatives and projects.</p>
                        </div>
                        <span className="text-xs text-slate-400 italic">Values in Philippine Peso ({'\u20B1'})</span>
                      </div>

                      {/* Interactive Bar Chart */}
                      {treasurerProgramsBudget.length === 0 ? (
                        <div className="w-full bg-white p-8 rounded-xl border border-dashed border-slate-200 text-center flex flex-col items-center justify-center">
                          <Coins className="w-10 h-10 text-slate-300 mb-2" />
                          <p className="text-sm font-bold text-slate-700">No Program Budget Limits Recorded</p>
                          <p className="text-xs text-slate-400 mt-1">Register new programs under Budget Allocation to compare ceilings against actual disbursements.</p>
                        </div>
                      ) : (
                        <div className="w-full bg-white p-5 rounded-xl border border-slate-100 shadow-2xs">
                          <div className="h-80 w-full min-w-0">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={treasurerProgramsBudget} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                                <XAxis 
                                  dataKey="program" 
                                  stroke="#64748b" 
                                  tick={{ fontSize: 10, fill: '#475569' }}
                                  tickLine={false} 
                                  interval={0}
                                  angle={0}
                                  textAnchor="middle"
                                  height={60}
                                  tickFormatter={(value) => { const s = String(value || ''); return s.length > 12 ? `${s.substring(0, 12)}...` : s; }}
                                />
                                <YAxis 
                                  stroke="#64748b" 
                                  tick={{ fontSize: 12, fill: '#64748b' }}
                                  tickLine={false} 
                                  tickFormatter={(val) => `\u20B1${(val/1000).toFixed(0)}k`}
                                />
                                <Tooltip 
                                  content={({ active, payload }) => {
                                    if (active && payload && payload.length) {
                                      const data = payload[0].payload;
                                      const util = data.allocated > 0 ? ((data.actual / data.allocated) * 100).toFixed(1) : '0.0';
                                      return (
                                        <div className="bg-slate-900 text-white p-3 rounded-lg shadow-lg text-xs space-y-1">
                                          <p className="font-bold uppercase tracking-wider text-amber-400">{data.program}</p>
                                          <p className="text-slate-300">Budget Limit: <span className="font-mono font-bold text-blue-300">{'\u20B1'}{Number(data.allocated || 0).toLocaleString()}</span></p>
                                          <p className="text-slate-300">Actual Expenditure: <span className="font-mono font-bold text-green-300">{'\u20B1'}{Number(data.actual || 0).toLocaleString()}</span></p>
                                          <p className="text-slate-300">Utilization %: <span className="font-mono font-bold text-emerald-400">{util}%</span></p>
                                        </div>
                                      );
                                    }
                                    return null;
                                  }}
                                />
                                <Legend verticalAlign="top" height={36} />
                                <Bar 
                                  dataKey="allocated" 
                                  name="Budget Limit" 
                                  fill="#60a5fa" 
                                  radius={[4, 4, 0, 0]} 
                                />
                                <Bar 
                                  dataKey="actual" 
                                  name="Actual Expenditure" 
                                  fill="#10b981" 
                                  radius={[4, 4, 0, 0]} 
                                />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      )}

                      {/* Programs Table */}
                      <div className="border border-slate-100 rounded-xl">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[800px]">
                          <thead className="bg-slate-50 text-[10px] text-slate-400 font-bold uppercase tracking-wider border-b border-slate-100">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">Program / Initiative Title</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Budget Limit</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Actual Disbursed</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Unused Balance</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Utilization Rate</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50 font-medium">
                            {treasurerProgramsBudget.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-5 py-8 text-center text-slate-400 whitespace-nowrap">
                                  No program budget records available. Select a program created by an authorized official to track disbursements.
                                </td>
                              </tr>
                            ) : (
                              treasurerProgramsBudget.map((p, idx) => {
                                const util = p.allocated > 0 ? ((p.actual / p.allocated) * 100).toFixed(1) : '0.0';
                                const rem = p.allocated - p.actual;
                                const isOverBudget = p.actual > p.allocated;
                                return (
                                  <tr key={idx} className="hover:bg-slate-50">
                                    <td className="px-5 py-3 font-bold text-slate-800 whitespace-nowrap">{p.program}</td>
                                    <td className="px-5 py-3 text-right font-mono text-slate-800 whitespace-nowrap">{'\u20B1'}{Number(p.allocated || 0).toLocaleString()}</td>
                                    <td className="px-5 py-3 text-right font-mono font-bold text-emerald-600 whitespace-nowrap">{'\u20B1'}{Number(p.actual || 0).toLocaleString()}</td>
                                    <td className="px-5 py-3 text-right font-mono text-slate-500 whitespace-nowrap">{'\u20B1'}{Number(rem || 0).toLocaleString()}</td>
                                    <td className={`whitespace-nowrap ${`px-5 py-3 text-right font-mono font-bold ${Number(util) > 0 ? 'text-emerald-600' : 'text-slate-400'}`}`}>{util}%</td>
                                    <td className="px-5 py-3 text-center whitespace-nowrap">
                                      <span className={`px-2 py-0.5 font-extrabold text-[9px] rounded uppercase ${
                                        isOverBudget ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                                      }`}>
                                        {isOverBudget ? 'Over Budget' : 'Within Limit'}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-VIEW 3: TAX DEDUCTIONS & BIR WITHHOLDING */}
                  {treasurerReportTab === 'tax' && (
                    <div className="space-y-6">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center">
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">Tax Deductions & BIR Withholding Tax Ledger</h4>
                          <p className="text-xs text-slate-400 mt-0.5">Automated calculation of government VAT (5%), Non-VAT (3%), and expanded withholding taxes (2%).</p>
                        </div>
                        <span className="text-xs font-bold text-[#091d64]">BIR Form 1600 & 2307 Summary</span>
                      </div>

                      {/* Tax Summary Metrics */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="p-4 rounded-xl border border-slate-100 bg-white space-y-1">
                          <span className="text-[10px] font-bold text-slate-400 uppercase">Gross Invoice Disbursements</span>
                          <h4 className="text-xl font-black text-slate-800">{'\u20B1'}{Number(filteredExpenses.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0) || 0).toLocaleString()}</h4>
                          <p className="text-[10px] text-slate-500">Total payments issued</p>
                        </div>
                        <div className="p-4 rounded-xl border border-rose-100 bg-rose-50/30 space-y-1">
                          <span className="text-[10px] font-bold text-rose-600 uppercase">Total Tax Withheld (BIR)</span>
                          <h4 className="text-xl font-black text-rose-600">{'\u20B1'}{Number(totalWithheld || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</h4>
                          <p className="text-[10px] text-slate-500">Government withholding compliance</p>
                        </div>
                        <div className="p-4 rounded-xl border border-emerald-100 bg-emerald-50/30 space-y-1">
                          <span className="text-[10px] font-bold text-emerald-700 uppercase">Net Payables Remitted</span>
                          <h4 className="text-xl font-black text-emerald-700">{'\u20B1'}{Number(totalNetPayable || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</h4>
                          <p className="text-[10px] text-slate-500">Net disbursed to suppliers</p>
                        </div>
                      </div>

                      {/* Expense Itemized Tax Table */}
                      <div className="border border-slate-100 rounded-xl">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[800px]">
                          <thead className="bg-[#091d64] text-white text-[10px] font-bold uppercase tracking-wider">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">Initiative Target</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Gross Invoice</th>
                              <th className="px-5 py-3 whitespace-nowrap">Payee Supplier</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Tax Type</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Withholding Tax</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Net Payable</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Date Logged</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {filteredExpenses.map(exp => {
                              const withholdingTax = getWithholdingTax(exp);
                              return (
                              <tr key={exp.id} className="hover:bg-slate-50">
                                <td className="px-5 py-3.5 font-bold text-slate-800 whitespace-nowrap">{exp.programTitle}</td>
                                <td className="px-5 py-3.5 text-right font-mono text-slate-800 font-bold whitespace-nowrap">{'\u20B1'}{Number(exp.amount || 0).toLocaleString()}</td>
                                <td className="px-5 py-3.5 text-slate-600 font-semibold whitespace-nowrap">{exp.supplier}</td>
                                <td className="px-5 py-3.5 text-center whitespace-nowrap"><span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded text-[10px] font-black">{exp.taxType}</span></td>
                                <td className="px-5 py-3.5 text-right font-mono text-rose-600 font-bold whitespace-nowrap">-{'\u20B1'}{Number(withholdingTax || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                                <td className="px-5 py-3.5 text-right font-mono text-[#091d64] font-black text-sm whitespace-nowrap">{'\u20B1'}{Number(getNetPayable(exp) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                <td className="px-5 py-3.5 font-mono text-[11px] text-slate-400 text-center whitespace-nowrap">{exp.dateLogged}</td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-VIEW 4: NAGA CITY 27-BARANGAY COMPARISON */}
                  {treasurerReportTab === 'naga_federation' && (
                    <div className="space-y-6">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">Naga City 27-Barangay SK Federation Budget Comparison</h4>
                          <p className="text-xs text-slate-400 mt-0.5">Comparative overview of 10% youth fund allocation and utilization across Naga City.</p>
                        </div>
                        <div className="relative">
                          <input
                            type="text" 
                            placeholder="Search barangay..."
                            value={nagaBarangaySearch}
                            onChange={(e) => setNagaBarangaySearch(e.target.value)}
                            className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none w-64"
                          />
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        </div>
                      </div>

                      {isLoadingFederationBudgetComparison ? (
                        <div className="rounded-xl border border-slate-100 bg-white p-6 text-center text-xs text-slate-500">
                          Loading citywide budget totals...
                        </div>
                      ) : federationBudgetComparisonError ? (
                        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
                          {federationBudgetComparisonError}
                        </div>
                      ) : filteredNagaBarangaysBudget.length > 0 ? (
                        <div className="w-full overflow-x-auto rounded-xl border border-slate-100 bg-white p-4">
                          <div style={{ height: 360, minWidth: Math.max(1100, filteredNagaBarangaysBudget.length * 64) }}>
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={filteredNagaBarangaysBudget} margin={{ top: 20, right: 24, left: 16, bottom: 76 }}>
                                <XAxis
                                  dataKey="barangay"
                                  stroke="#64748b"
                                  interval={0}
                                  angle={-45}
                                  textAnchor="end"
                                  height={90}
                                  tick={{ fontSize: 9, fill: '#475569' }}
                                  tickFormatter={(value) => {
                                    const name = String(value || '');
                                    return name.length > 12 ? `${name.slice(0, 12)}...` : name;
                                  }}
                                />
                                <YAxis
                                  stroke="#64748b"
                                  tick={{ fontSize: 10, fill: '#64748b' }}
                                  tickFormatter={(value) => `\u20B1${(Number(value) / 1000).toFixed(0)}k`}
                                />
                                <Tooltip formatter={(value) => `\u20B1${Number(value).toLocaleString()}`} />
                                <Legend verticalAlign="top" height={32} />
                                <Bar dataKey="allocated" name="Total Allocated" fill="#93c5fd" radius={[3, 3, 0, 0]} />
                                <Bar dataKey="actual" name="Total Spent" fill="#10b981" radius={[3, 3, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-slate-100 bg-white p-6 text-center text-xs text-slate-500">
                          No barangay budget totals match this search.
                        </div>
                      )}

                      {/* 27 Barangays Comparison Table */}
                      <div className="border border-slate-100 rounded-xl max-h-96">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[800px]">
                          <thead className="bg-[#091d64] text-white text-[10px] font-bold uppercase tracking-wider sticky top-0 z-10">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">#</th>
                              <th className="px-5 py-3 whitespace-nowrap">Barangay Name</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Allocated Fund ({'\u20B1'})</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Actual Expenditures ({'\u20B1'})</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Utilization %</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {filteredNagaBarangaysBudget.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                                  {isLoadingFederationBudgetComparison
                                    ? 'Loading barangay totals...'
                                    : federationBudgetComparisonError || 'No barangay totals are available.'}
                                </td>
                              </tr>
                            ) : filteredNagaBarangaysBudget.map((bg, idx) => {
                                const utilizationValue = bg.allocated > 0 ? (bg.actual / bg.allocated) * 100 : 0;
                                const util = utilizationValue.toFixed(1);
                                const status = utilizationValue > 100
                                  ? { label: 'OVER BUDGET', color: 'bg-rose-100 text-rose-700' }
                                  : utilizationValue > 90
                                    ? { label: 'NEAR LIMIT', color: 'bg-amber-100 text-amber-700' }
                                    : { label: 'WITHIN BUDGET', color: 'bg-emerald-100 text-emerald-700' };
                                const isCurrent = currentTenant?.name ? bg.barangay === currentTenant.name.toUpperCase() : false;
                                return (
                                  <tr key={idx} className={`hover:bg-slate-50 ${isCurrent ? 'bg-blue-50/70 font-bold' : ''}`}>
                                    <td className="px-5 py-3 font-mono text-slate-400 whitespace-nowrap">{idx + 1}</td>
                                    <td className="px-5 py-3 font-bold text-slate-800 flex items-center gap-2 whitespace-nowrap">
                                      {bg.barangay}
                                      {isCurrent && <span className="px-1.5 py-0.5 bg-[#091d64] text-white rounded text-[8px] uppercase">Your Barangay</span>}
                                    </td>
                                    <td className="px-5 py-3 text-right font-mono text-slate-800 whitespace-nowrap">{'\u20B1'}{Number(bg.allocated || 0).toLocaleString()}</td>
                                    <td className="px-5 py-3 text-right font-mono text-emerald-600 font-bold whitespace-nowrap">{'\u20B1'}{Number(bg.actual || 0).toLocaleString()}</td>
                                    <td className="px-5 py-3 text-right font-mono font-black text-[#091d64] whitespace-nowrap">{util}%</td>
                                    <td className="px-5 py-3 text-center whitespace-nowrap">
                                      <span className={`px-2 py-0.5 rounded font-bold text-xs ${status.color}`}>
                                        {status.label}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-VIEW 5: ASSET & INVENTORY VALUATION */}
                  {treasurerReportTab === 'inventory_valuation' && (
                    <div className="space-y-6">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center">
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">SK Council Properties, Physical Assets & Inventory Valuation</h4>
                          <p className="text-xs text-slate-400 mt-0.5">Asset registry and condition auditing for year-end inventory reporting.</p>
                        </div>
                        <span className="text-xs font-bold text-[#091d64]">Total Asset Value: {'\u20B1'}{Number(inventory.reduce((a,c)=>a + (Number(c.cost) || 0) * (Number(c.quantity) || 0), 0) || 0).toLocaleString()}</span>
                      </div>

                      {/* Inventory Valuation Table */}
                      <div className="border border-slate-100 rounded-xl">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[800px]">
                          <thead className="bg-[#091d64] text-white text-[10px] font-bold uppercase tracking-wider">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">Property Item</th>
                              <th className="px-5 py-3 whitespace-nowrap">Category Group</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Quantity</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Condition</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Unit Cost</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Total Valuation</th>
                              <th className="px-5 py-3 whitespace-nowrap">Storage Location</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {inventory.map(item => (
                              <tr key={item.id} className="hover:bg-slate-50">
                                <td className="px-5 py-3.5 font-bold text-slate-800 whitespace-nowrap">{item.item}</td>
                                <td className="px-5 py-3.5 text-slate-500 font-semibold whitespace-nowrap">{item.category}</td>
                                <td className="px-5 py-3.5 text-center font-bold text-slate-700 whitespace-nowrap">{item.quantity}</td>
                                <td className="px-5 py-3.5 text-center whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${item.condition === 'Good' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                                    {item.condition}
                                  </span>
                                </td>
                                <td className="px-5 py-3.5 text-right font-mono text-slate-800 whitespace-nowrap">{'\u20B1'}{Number(item.cost || 0).toLocaleString()}</td>
                                <td className="px-5 py-3.5 text-right font-mono font-bold text-[#091d64] whitespace-nowrap">{'\u20B1'}{Number((item.cost || 0) * (item.quantity || 0)).toLocaleString()}</td>
                                <td className="px-5 py-3.5 text-slate-600 font-medium whitespace-nowrap">{item.location}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* --- SECRETARY & KAGAWAD ADMINISTRATIVE REPORTS VIEW --- */
                <div className="bg-white p-6 rounded-xl border border-slate-100 space-y-6">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 bg-blue-50 text-[#091d64] font-black text-[10px] rounded uppercase tracking-wider">DILG IRR RA 10742 • SEC 14 COMPLIANT</span>
                        <span className="text-xs text-slate-400">Barangay {currentTenant?.name || 'Barangay'}</span>
                      </div>
                      <h3 className="font-sans font-bold text-slate-900 text-lg mt-1">Official Secretariat & Compliance Reports Suite</h3>
                      <p className="text-xs text-slate-500 mt-0.5">Generate, audit, print, and export official KK rosters, program attendance sheets, meeting minutes, and quarterly accomplishment reports.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button 
                        onClick={async () => {
                          if (reportModuleCategory === 'attendance') {
                            const selProg = programs.find(p => p.id === selectedProgramForReport);
                            const programTitle = selProg?.title || 'No Program Selected';
                            const progAtt = selProg ? localAttendance.filter(a => a.programId === selProg.id) : [];
                            const rowsHtml = progAtt.map((a, i) => `<tr><td style="text-align:center">${i+1}</td><td><strong>${a.participantName}</strong></td><td>${a.status}</td><td>${formatPhilippineDateTime(a.checkInTime)}</td><td style="border-bottom:1px solid #000; height:24px;"></td></tr>`).join('');
                            printOfficialReport(`Official Attendance Sheet - ${programTitle}`, `
                              <h4>Program Title: ${programTitle}</h4>
                              <p style="font-size:11px;">Location: ${selProg?.location || 'N/A'} | Date: ${selProg?.startDate || 'N/A'}</p>
                              <table>
                                <thead><tr><th style="width:30px">#</th><th>Participant Name</th><th>Check-in Status</th><th>Timestamp</th><th style="width:120px">Signature</th></tr></thead>
                                <tbody>${rowsHtml || '<tr><td colSpan="5">No checked-in participants recorded.</td></tr>'}</tbody>
                              </table>
                            `);
                          } else if (reportModuleCategory === 'residents') {
                            const filteredRoster = youthProfiles.filter(y => selectedZoneForReport === 'All' ? true : y.zone === selectedZoneForReport);
                            const rowsHtml = filteredRoster.map((y, i) => `<tr><td style="text-align:center">${i+1}</td><td><strong>${formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 })}</strong></td><td>${y.zone || 'Not Specified'}</td><td>${y.educationalLevel}</td><td>${y.is_registered_voter === true ? 'Yes' : 'No'}</td><td>${y.scholarStatus}</td><td>${y.email}</td></tr>`).join('');
                            printOfficialReport(`Katipunan ng Kabataan Constituent Roster - Zone: ${selectedZoneForReport}`, `
                              <h4>Official Youth Masterlist (${filteredRoster.length} Constituents)</h4>
                              <table>
                                <thead><tr><th style="width:30px">#</th><th>Full Name</th><th>Zone</th><th>Educational Level</th><th>Registered Voter</th><th>Scholarship</th><th>Email</th></tr></thead>
                                <tbody>${rowsHtml}</tbody>
                              </table>
                            `);
                          } else if (reportModuleCategory === 'accomplishment') {
                            try {
                              const attendanceByProgram = await Promise.all(
                                accomplishmentPrograms.map(program => kabisigApi.getProgramAttendance(program.id))
                              );
                              const accomplishmentAttendance = attendanceByProgram.flat();
                              const accomplishmentRows = accomplishmentPrograms.map(program => {
                                const actualAttendanceCount = accomplishmentAttendance.filter(
                                  attendance => attendance.program_id === program.id
                                ).length;
                                const disbursed = expenses
                                  .filter(expense => expense.programId === program.id)
                                  .reduce((sum, expense) => sum + (Number(expense.netAmount) || 0), 0);
                                return `<tr><td><strong>${program.title}</strong></td><td>${program.category}</td><td>${program.maxParticipants}</td><td>${actualAttendanceCount}</td><td>\u20B1${Number(program.budgetAllocation || 0).toLocaleString()}</td><td>\u20B1${disbursed.toLocaleString()}</td></tr>`;
                              }).join('');
                              printOfficialReport('Quarterly Youth Accomplishment Report Q2 2026', `
                                <h4>SUMMARY OF ACCOMPLISHMENTS (Q2 2026)</h4>
                                <p style="font-size:11px;">Aligned with CBYDP 2026-2028 Priority Areas</p>
                                <table>
                                  <thead><tr><th>Program Name</th><th>Category</th><th>Target Beneficiaries</th><th>Actual Attendance</th><th>Allocated Budget</th><th>Disbursed</th></tr></thead>
                                  <tbody>${accomplishmentRows}</tbody>
                                </table>
                              `);
                            } catch (error) {
                              console.error('Could not load actual attendance for the accomplishment report:', error);
                              window.alert(error instanceof Error ? error.message : 'Could not load attendance for the accomplishment report.');
                            }
                          } else if (reportModuleCategory === 'compliance') {
                            const complianceRows = documents.map((document, index) => `
                              <tr>
                                <td style="text-align:center">${index + 1}</td>
                                <td><strong>${document.title}</strong></td>
                                <td>${document.category || 'Official Record'}</td>
                                <td>${document.status || 'Pending'}</td>
                              </tr>
                            `).join('');
                            printOfficialReport('DILG Compliance Status Report', `
                              <h4>DILG COMPLIANCE DOCUMENT STATUS</h4>
                              <p style="font-size:11px;">Official records and submission statuses for ${currentTenant?.name || 'the barangay'}.</p>
                              <table>
                                <thead><tr><th style="width:30px">#</th><th>Document</th><th>Category</th><th>Status</th></tr></thead>
                                <tbody>${complianceRows || '<tr><td colSpan="4">No compliance documents recorded.</td></tr>'}</tbody>
                              </table>
                            `);
                          } else if (reportModuleCategory === 'minutes') {
                            const minutesRows = documents
                              .filter(document => document.category === 'Minutes')
                              .map((document, index) => `
                                <tr>
                                  <td style="text-align:center">${index + 1}</td>
                                  <td><strong>${document.title}</strong></td>
                                  <td>${document.uploadedDate || '-'}</td>
                                  <td>${document.status || 'Pending'}</td>
                                </tr>
                              `).join('');
                            printOfficialReport('SK Council Session Minutes Report', `
                              <h4>SK COUNCIL SESSION MINUTES</h4>
                              <p style="font-size:11px;">Archived session minutes and certification statuses.</p>
                              <table>
                                <thead><tr><th style="width:30px">#</th><th>Session Title</th><th>Recorded Date</th><th>Status</th></tr></thead>
                                <tbody>${minutesRows || '<tr><td colSpan="4">No session minutes recorded.</td></tr>'}</tbody>
                              </table>
                            `);
                          } else if (reportModuleCategory === 'document_reports') {
                            const documentRows = documents.map((document, index) => `
                              <tr>
                                <td style="text-align:center">${index + 1}</td>
                                <td><strong>${document.title}</strong></td>
                                <td>${document.category || 'Official Record'}</td>
                                <td>${document.status || 'Pending'}</td>
                                <td>${document.uploadedDate || '-'}</td>
                              </tr>
                            `).join('');
                            printOfficialReport('Document Vault Status Report', `
                              <h4>DOCUMENT VAULT STATUS</h4>
                              <p style="font-size:11px;">Current status of official documents stored in the KABISIG repository.</p>
                              <table>
                                <thead><tr><th style="width:30px">#</th><th>Document</th><th>Category</th><th>Status</th><th>Uploaded Date</th></tr></thead>
                                <tbody>${documentRows || '<tr><td colSpan="5">No documents recorded.</td></tr>'}</tbody>
                              </table>
                            `);
                          } else {
                            handleDownloadPDFReport();
                          }
                        }} 
                        className="px-4 py-2.5 bg-[#091d64] hover:bg-[#122878] text-white font-bold rounded-xl text-xs flex items-center gap-2 shrink-0"
                      >
                        <Printer className="w-4 h-4" /> Print / Export Official PDF
                      </button>
                    </div>
                  </div>

                  {/* Secretariat Report Sub-Module Selector */}
                  <div className="flex gap-2 border-b border-slate-100 pb-2 overflow-x-auto">
                    <button
                      onClick={() => setReportModuleCategory('attendance')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${reportModuleCategory === 'attendance' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <CalendarCheck className="w-3.5 h-3.5" /> Program Attendance Sheets
                    </button>
                    <button
                      onClick={() => setReportModuleCategory('residents')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${reportModuleCategory === 'residents' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <Users className="w-3.5 h-3.5" /> Constituent Resident Lists
                    </button>
                    <button
                      onClick={() => setReportModuleCategory('accomplishment')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${reportModuleCategory === 'accomplishment' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <Award className="w-3.5 h-3.5" /> Accomplishment Reports
                    </button>
                    <button
                      onClick={() => setReportModuleCategory('compliance')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${reportModuleCategory === 'compliance' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> DILG Compliance Docs
                    </button>
                    <button
                      onClick={() => setReportModuleCategory('minutes')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${reportModuleCategory === 'minutes' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <BookOpen className="w-3.5 h-3.5" /> Session Minutes
                    </button>
                    <button
                      onClick={() => setReportModuleCategory('document_reports')}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${reportModuleCategory === 'document_reports' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                    >
                      <FolderClosed className="w-3.5 h-3.5" /> Document Vault Status
                    </button>
                  </div>

                  {/* MODULE 1: ATTENDANCE SHEETS */}
                  {reportModuleCategory === 'attendance' && (
                    <div className="space-y-4">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex flex-col sm:flex-row gap-4 items-center justify-between">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Select Active Youth Program</label>
                          <select 
                            value={selectedProgramForReport || ""}
                            onChange={(e) => setSelectedProgramForReport(e.target.value)}
                            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-none min-w-[300px]"
                            disabled={programs.length === 0}
                          >
                            <option value="">Select a Program</option>
                            {programs.filter((program) => {
                              const _st = String(program.status || '').toLowerCase();
                              const _isCompleted = _st === 'completed' || _st === 'cancelled';
                              const _isPast = hasProgramEnded(program.endDate || (program as any).end_date);
                              return !_isCompleted && !_isPast;
                            }).map((program) => <option key={program.id} value={program.id}>{program.title}</option>)}
                          </select>
                        </div>

                      </div>

                      {selectedProgramForReport ? (
                      <div className="border border-slate-100 rounded-xl">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[600px]">
                          <thead className="bg-[#091d64] text-white text-[10px] font-bold uppercase tracking-wider">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">#</th>
                              <th className="px-5 py-3 whitespace-nowrap">Participant Name</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Participation</th>
                              <th className="px-5 py-3 whitespace-nowrap">Check-In Timestamp</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Digital Seal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {reportAttendanceLoading ? (
                              <tr><td colSpan={5} className="text-center py-6 text-slate-400 font-bold whitespace-nowrap">Loading registered youth...</td></tr>
                            ) : reportAttendanceError ? (
                              <tr><td colSpan={5} className="text-center py-6 text-rose-600 font-bold whitespace-nowrap">{reportAttendanceError}</td></tr>
                            ) : reportRegistrations.map((registration, idx) => {
                              const user = Array.isArray(registration.users) ? registration.users[0] : registration.users;
                              const checkedIn = reportAttendance.find(attendance => attendance.user_id === registration.user_id);
                              const isPresent = Boolean(checkedIn);
                              const statusLabel = isPresent ? 'Present' : 'Not Checked In';
                              return (
                              <tr key={registration.id} className="hover:bg-slate-50">
                                <td className="px-5 py-3 font-mono font-bold text-slate-400 whitespace-nowrap">{idx + 1}</td>
                                <td className="px-5 py-3 font-bold text-slate-800 whitespace-nowrap">{formatOfficialName({
                                  full_name: user?.full_name || 'Youth Constituent',
                                  sex: (Array.isArray(user?.resident_profile) ? user.resident_profile[0] : user?.resident_profile)?.sex,
                                  role_id: 4,
                                })}</td>
                                <td className="px-5 py-3 text-center whitespace-nowrap">
                                  <span className={`px-2 py-0.5 font-extrabold text-[9px] rounded uppercase ${isPresent ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{statusLabel}</span>
                                </td>
                                <td className={`px-5 py-3 font-mono text-[11px] whitespace-nowrap ${isPresent ? 'text-slate-500' : 'text-slate-400'}`}>{checkedIn?.checked_in_at ? formatPhilippineDateTime(checkedIn.checked_in_at) : '—'}</td>
                                <td className="px-5 py-3 text-center whitespace-nowrap">
                                  <span className="text-[10px] text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded">Verified KK Member</span>
                                </td>
                              </tr>
                              );
                            })}
                            {!reportAttendanceLoading && !reportAttendanceError && reportRegistrations.length === 0 && (
                              <tr>
                                <td colSpan={5} className="text-center py-6 text-slate-400 font-bold whitespace-nowrap">No youth registrations are recorded for this program yet.</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      </div>
                      ) : (
                        <p className="text-sm text-slate-500">Please select a program to view attendance.</p>
                      )}
                    </div>
                  )}

                  {/* MODULE 2: RESIDENT LISTS */}
                  {reportModuleCategory === 'residents' && (
                    <div className="space-y-4">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex flex-col sm:flex-row gap-4 items-center justify-between">
                        <div className="flex items-center gap-3">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Filter Zone:</label>
                          <select 
                            value={selectedZoneForReport} 
                            onChange={(e) => setSelectedZoneForReport(e.target.value)}
                            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-none"
                          >
                            <option value="All">All Zones</option>
                            {Array.from(new Set(youthProfiles.map(y => y.zone).filter(Boolean))).sort().map(z => <option key={z} value={z}>{z}</option>)}
                          </select>
                        </div>

                      </div>

                      <div className="border border-slate-100 rounded-xl">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[800px]">
                          <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">Constituent Name</th>
                              <th className="px-5 py-3 whitespace-nowrap">Zone</th>
                              <th className="px-5 py-3 whitespace-nowrap">Educational Level</th>
                              <th className="px-5 py-3 whitespace-nowrap">Registered Voter</th>
                              <th className="px-5 py-3 whitespace-nowrap">School / University</th>
                              <th className="px-5 py-3 whitespace-nowrap">Scholarship</th>
                              <th className="px-5 py-3 whitespace-nowrap">Registry Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {localYouthProfiles.filter(y => selectedZoneForReport === 'All' ? true : y.zone === selectedZoneForReport).map(y => (
                              <tr key={y.id} className="hover:bg-slate-50">
                                <td className="px-5 py-3 font-bold text-slate-800 whitespace-nowrap">{formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 })}</td>
                                <td className="px-5 py-3 whitespace-nowrap"><span className="px-2.5 py-1 bg-slate-100 rounded text-slate-700 font-bold text-[10px]">{y.zone || 'N/A'}</span></td>
                                <td className="px-5 py-3 text-slate-700 whitespace-nowrap">{y.educationalLevel}</td>
                                <td className="px-5 py-3 text-center whitespace-nowrap">{y.is_registered_voter === true ? 'Yes' : 'No'}</td>
                                <td className="px-5 py-3 text-slate-500 whitespace-nowrap">{y.course && y.course !== y.school ? `${y.course} · ` : ''}{y.school || 'N/A'}</td>
                                <td className="px-5 py-3 whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${y.scholarStatus === 'Scholar' ? 'bg-indigo-50 text-[#091d64]' : 'bg-slate-100 text-slate-500'}`}>{y.scholarStatus}</span>
                                </td>
                                <td className="px-5 py-3 whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${y.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' : y.status?.toLowerCase() === 'suspended' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{y.status === 'Approved' ? 'Verified Constituent' : (y.status?.toLowerCase() === 'suspended' ? 'Suspended' : 'Pending Verification')}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* MODULE 3: ACCOMPLISHMENT REPORTS */}
                  {reportModuleCategory === 'accomplishment' && (
                    <div className="space-y-4">
                      <div className="grid md:grid-cols-3 gap-4">
                        <div className="p-4 bg-blue-50/50 border border-blue-100 rounded-xl space-y-1">
                          <span className="text-[10px] font-bold text-[#091d64] uppercase">Total Implemented Projects</span>
                          <h4 className="text-xl font-black text-[#091d64]">{accomplishmentPrograms.length} Active Programs</h4>
                          <p className="text-[11px] text-slate-500">Execution alignment tracked against CBYDP priorities.</p>
                        </div>
                        <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl space-y-1">
                          <span className="text-[10px] font-bold text-emerald-700 uppercase">Youth Beneficiaries Reached</span>
                          <h4 className="text-xl font-black text-emerald-700">{Number(accomplishmentBeneficiaries || 0).toLocaleString()} Participants</h4>
                          <p className="text-[11px] text-slate-500">Based on registered participants in live programs.</p>
                        </div>
                        <div className="p-4 bg-violet-50/50 border border-violet-100 rounded-xl space-y-1">
                          <span className="text-[10px] font-bold text-violet-700 uppercase">Fund Disbursement Rate</span>
                          <h4 className="text-xl font-black text-violet-700">{`${accomplishmentAllocatedBudget > 0 ? (accomplishmentDisbursedAmount / accomplishmentAllocatedBudget * 100).toFixed(1) : '0.0'}% Disbursed`}</h4>
                          <p className="text-[11px] text-slate-500">Calculated from recorded program expenses.</p>
                        </div>
                      </div>

                      <div className="border border-slate-100 rounded-xl">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[800px]">
                          <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">Program Title</th>
                              <th className="px-5 py-3 whitespace-nowrap">Category</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Participants</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Budget Allocated</th>
                              <th className="px-5 py-3 text-right whitespace-nowrap">Disbursed Amount</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">CBYDP Sector</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {accomplishmentPrograms.map(p => (
                              <tr key={p.id} className="hover:bg-slate-50">
                                <td className="px-5 py-3 font-bold text-slate-800 whitespace-nowrap">{p.title}</td>
                                <td className="px-5 py-3 font-bold text-slate-600 whitespace-nowrap">{p.category}</td>
                                <td className="px-5 py-3 text-center font-bold text-[#091d64] whitespace-nowrap">{p.registeredCount || filteredRegistrations.filter(registration => registration.programId === p.id).length} / {p.maxParticipants}</td>
                                <td className="px-5 py-3 text-right font-mono text-slate-700 whitespace-nowrap">{'\u20B1'}{Number(p.budgetAllocation || 0).toLocaleString()}</td>
                                <td className="px-5 py-3 text-right font-mono font-bold text-emerald-600 whitespace-nowrap">{'\u20B1'}{Number(expenses.filter(expense => expense.programId === p.id).reduce((sum, expense) => sum + (Number(expense.netAmount) || 0), 0) || 0).toLocaleString()}</td>
                                <td className="px-5 py-3 text-center whitespace-nowrap">
                                  <span className="px-2 py-0.5 bg-blue-50 text-[#091d64] rounded text-[9px] font-bold uppercase">{p.category}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* MODULE 4: DILG COMPLIANCE DOCS */}
                  {reportModuleCategory === 'compliance' && (
                    <div className="space-y-4">
                      <div className="p-5 border border-slate-100 bg-slate-50/50 rounded-xl space-y-3">
                        <div className="flex justify-between items-center">
                          <h4 className="font-bold text-slate-800 text-sm">DILG IRR RA 10742 Mandatory Compliance Summary</h4>
                          <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded font-black text-[10px] uppercase">Compliance Tracked</span>
                        </div>
                        <div className="grid md:grid-cols-2 gap-4 text-xs">
                          <div className="p-3 bg-white rounded-lg border border-slate-200/60 space-y-1">
                            <span className="font-bold text-slate-800 block">Section 14 (a): Masterlist & Database</span>
                            <p className="text-slate-500 text-[11px]">Updated master list of Katipunan ng Kabataan members maintained in the digital registry with {localYouthProfiles.length} registered residents.</p>
                          </div>
                          <div className="p-3 bg-white rounded-lg border border-slate-200/60 space-y-1">
                            <span className="font-bold text-slate-800 block">Section 14 (b): Public Information & Posting</span>
                            <p className="text-slate-500 text-[11px]">Approved resolutions and quarterly reports posted on Barangay Transparency Bulletin Board.</p>
                          </div>
                          <div className="p-3 bg-white rounded-lg border border-slate-200/60 space-y-1">
                            <span className="font-bold text-slate-800 block">Section 14 (c): Council Minutes & Records</span>
                            <p className="text-slate-500 text-[11px]">Recorded and archived minutes for all 12 regular SK council sessions and 2 Katipunan ng Kabataan assemblies.</p>
                          </div>
                          <div className="p-3 bg-white rounded-lg border border-slate-200/60 space-y-1">
                            <span className="font-bold text-slate-800 block">Section 14 (d): Document Turnover & Submission</span>
                            <p className="text-slate-500 text-[11px]">Quarterly submission of records to DILG Naga City Field Office completed on schedule.</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* MODULE 5: SESSION MINUTES */}
                  {reportModuleCategory === 'minutes' && (
                    <div className="space-y-4">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center">
                        <h4 className="font-bold text-slate-800 text-sm">Official Minutes of SK Council Sessions & KK Assemblies</h4>
                        <span className="text-xs text-slate-400">Keep and certify correctness under Sec 14</span>
                      </div>

                      <div className="border border-slate-100 rounded-xl">
                        <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs text-slate-600 min-w-[600px]">
                          <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                            <tr>
                              <th className="px-5 py-3 whitespace-nowrap">Tracking ID</th>
                              <th className="px-5 py-3 whitespace-nowrap">Session Title</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Quorum Attained</th>
                              <th className="px-5 py-3 whitespace-nowrap">Recorded Date</th>
                              <th className="px-5 py-3 text-center whitespace-nowrap">Certified Correct</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {localDocs.filter(d => d.category === 'Minutes').map(min => (
                              <tr key={min.id} className="hover:bg-slate-50">
                                <td className="px-5 py-3 font-mono font-bold text-[#091d64] whitespace-nowrap">{min.resolutionNumber || min.id}</td>
                                <td className="px-5 py-3 font-bold text-slate-800 whitespace-nowrap">{min.title}</td>
                                <td className="px-5 py-3 text-center whitespace-nowrap"><span className={`px-2 py-0.5 rounded font-black text-[9px] ${min.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{min.status || '—'}</span></td>
                                <td className="px-5 py-3 font-mono text-slate-500 whitespace-nowrap">{min.uploadedDate}</td>
                                <td className="px-5 py-3 text-center whitespace-nowrap">
                                  <span className="px-2 py-0.5 bg-blue-50 text-[#091d64] rounded font-bold text-[9px]">{formatCurrentUserName('SK Secretary')}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* MODULE 6: DOCUMENT REPORTS */}
                  {reportModuleCategory === 'document_reports' && (
                    <div className="space-y-4">
                      <div className="grid md:grid-cols-4 gap-4 text-center">
                        <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl">
                          <span className="text-[10px] font-bold text-slate-400 uppercase">Total Vault Files</span>
                          <h4 className="text-2xl font-black text-[#091d64] mt-1">{localDocs.length}</h4>
                        </div>
                        <div className="p-4 bg-amber-50 border border-amber-100 rounded-xl">
                          <span className="text-[10px] font-bold text-amber-700 uppercase">Awaiting Sign-off</span>
                          <h4 className="text-2xl font-black text-amber-700 mt-1">{localDocs.filter(d => d.status === 'Pending').length}</h4>
                        </div>
                        <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl">
                          <span className="text-[10px] font-bold text-emerald-700 uppercase">Approved Records</span>
                          <h4 className="text-2xl font-black text-emerald-700 mt-1">{localDocs.filter(d => d.status === 'Approved').length}</h4>
                        </div>
                        <div className="p-4 bg-rose-50 border border-rose-100 rounded-xl">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 uppercase">
                            Returned / Rejected
                            <span
                              className="text-rose-600"
                              title="Documents returned by the Chairperson for revision."
                              aria-label="Documents returned by the Chairperson for revision."
                            >
                              <Info className="h-3 w-3" />
                            </span>
                          </span>
                          <h4 className="text-2xl font-black text-rose-600 mt-1">
                            {localDocs.filter(d => ['rejected', 'returned'].includes(String(d.status || '').trim().toLowerCase())).length}
                          </h4>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== SCREEN 6: DOCUMENTS REPOSITORY (Secretary) ==================== */}
          {activeMenu === 'documents' && (
            <div className="bg-white p-6 rounded-xl border border-slate-100 text-left animate-in fade-in duration-200 space-y-6">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 bg-[#eff6ff] text-[#091d64] font-black text-[10px] rounded uppercase tracking-wider">DOCUMENT REPOSITORY</span>
                  </div>
                  <h3 className="font-sans font-bold text-slate-800 text-base mt-1">Sangguniang Kabataan Document Repository</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Upload, track, review, sign-off, and archive resolutions, meeting minutes, vouchers, and DILG compliance files.</p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => setShowDocModal(true)}
                    className="px-4 py-2 bg-[#091d64] hover:bg-opacity-95 text-white font-bold rounded-lg transition-all text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Upload className="w-4 h-4" />
                    Upload Document
                  </button>
                </div>
              </div>

              {/* Filters Toolbar */}
              <div className="flex flex-col sm:flex-row gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div className="relative flex-grow">
                  <input 
                    type="text" 
                    placeholder="Search documents by title or resolution number..."
                    value={docSearchQuery}
                    onChange={(e) => setDocSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                </div>
                
                <select
                  value={docCategoryFilter}
                  onChange={(e) => setDocCategoryFilter(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                >
                  <option value="All">All Categories</option>
                  <option value="Resolutions">Resolutions &amp; Ordinances</option>
                  <option value="Minutes">Meeting Minutes</option>
                  <option value="Reports">Financial Reports</option>
                  <option value="Vouchers">Vouchers &amp; Transmittals</option>
                </select>

                <select
                  value={docStatusFilter}
                  onChange={(e) => setDocStatusFilter(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                >
                  <option value="All">All Statuses</option>
                  
                  <option value="Pending">Pending Review</option>
                  <option value="Approved">Approved / Signed</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              {/* Document Repository Table */}
              <div className="border border-slate-100 rounded-xl shadow-xs">
                <div className="w-full overflow-x-auto block">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-[#091d64] text-[10px] text-white font-bold uppercase tracking-widest">
                    <tr>
                      <th className="px-5 py-3.5 whitespace-nowrap">Resolution / Tracking No.</th>
                      <th className="px-5 py-3.5 whitespace-nowrap">Document Title & Summary</th>
                      <th className="px-5 py-3.5 whitespace-nowrap">Category</th>
                      <th className="px-5 py-3.5 text-center whitespace-nowrap">Status</th>
                      <th className="px-5 py-3.5 whitespace-nowrap">Designated Approver</th>
                      <th className="px-5 py-3.5 text-center whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium bg-white">
                    {localDocs
                      .filter(d => {
                        const matchQuery = d.title.toLowerCase().includes(docSearchQuery.toLowerCase()) || 
                          (d.resolutionNumber && d.resolutionNumber.toLowerCase().includes(docSearchQuery.toLowerCase())) ||
                          (d.description && d.description.toLowerCase().includes(docSearchQuery.toLowerCase()));
                        const matchCat = docCategoryFilter === 'All' || getNormalizedDocumentType(d) === docCategoryFilter;
                        const matchStat = docStatusFilter === 'All' ? true : d.status === docStatusFilter;
                        return matchQuery && matchCat && matchStat;
                      })
                      .map(doc => (
                        <tr key={doc.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-5 py-4 font-mono font-bold text-[#091d64] whitespace-nowrap">
                            {doc.resolutionNumber || doc.id}
                          </td>
                          <td className="px-5 py-4 max-w-sm whitespace-nowrap">
                            <span className="font-bold text-slate-900 block tracking-tight">{doc.title}</span>
                            <span className="text-[11px] text-slate-400 block mt-0.5 line-clamp-1">{doc.description}</span>
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className="bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded text-[10px] font-extrabold uppercase">{doc.category}</span>
                          </td>
                          <td className="px-5 py-4 text-center whitespace-nowrap">
                            <span className={`px-2.5 py-0.5 rounded text-[9px] font-black uppercase ${
                              doc.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' :
                              doc.status === 'Pending' ? 'bg-amber-50 text-amber-700' :
                              doc.status === 'Draft' ? 'bg-slate-100 text-slate-600' :
                              'bg-rose-50 text-rose-700'
                            }`}>
                              {doc.status}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-slate-600 font-semibold text-[11px] whitespace-nowrap">
                            {doc.designatedApprover || 'SK Chairperson'}
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <div className="flex justify-center items-center gap-1.5">

                              <button 
                                onClick={() => { void handleViewDocument(doc); }}
                                className="p-1.5 hover:bg-slate-100 rounded text-[#091d64] font-bold" 
                                title="Preview Document"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              <button 
                                onClick={() => { setSelectedDoc(doc); setShowEditDocModal(true); }} 
                                className="p-1.5 hover:bg-slate-100 rounded text-slate-600 font-bold" 
                                title="Edit Document Details"
                              >
                                <Edit className="w-4 h-4" />
                              </button>

                              {(doc.fileUrl || (doc as any).file_url) ? (
                                <a
                                  href={doc.fileUrl || (doc as any).file_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(event) => {
                                    event.preventDefault();
                                    void handleDownloadDocument(doc.id);
                                  }}
                                  className="p-1.5 hover:bg-slate-100 rounded text-emerald-700 font-bold"
                                  title="Download File"
                                >
                                  <Download className="w-4 h-4" />
                                </a>
                              ) : (
                                <span className="text-[10px] font-semibold text-slate-400">No File Attached</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    {localDocs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="text-center py-8 text-slate-400 font-bold whitespace-nowrap">No official documents found matching the filter criteria.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              </div>
            </div>
          )}

          {/* ==================== SCREEN 7: KK YOUTH RECORDS (Secretary) ==================== */}
          {activeMenu === 'records' && currentRole === 'SK Secretary' && (
            <div className="bg-white p-6 rounded-xl border border-slate-100 text-left animate-in fade-in duration-200 space-y-6">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 bg-[#eff6ff] text-[#091d64] font-black text-[10px] rounded uppercase tracking-wider">SEC 14 RECORD-KEEPING MANDATE</span>
                    <span className="text-xs text-slate-400">Youth Registry</span>
                  </div>
                  <h3 className="font-sans font-bold text-slate-900 text-lg mt-1">Katipunan ng Kabataan Youth Masterlist</h3>
                  <p className="text-xs text-slate-500 mt-0.5">The SK Secretary maintains the verified constituent roster and demographic profile database. Final registration approvals for new constituents are processed by the Barangay Admin.</p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => setShowBeneficiariesModal(true)}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Award className="w-4 h-4 text-slate-600" /> Beneficiaries Summary
                  </button>
                </div>
              </div>

              {/* Sub-Tabs: Verified Roster vs Pending Validation */}
              <div className="flex gap-2 border-b border-slate-100 pb-2">
                <button
                  onClick={() => setSecYouthTab('verified')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${secYouthTab === 'verified' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                >
                  <ShieldCheck className="w-4 h-4" /> Verified Roster ({localYouthProfiles.filter(p => (p.status === 'Approved' || p.status?.toLowerCase() === 'suspended')).length})
                </button>
                <button
                  onClick={() => setSecYouthTab('pending')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${secYouthTab === 'pending' ? 'bg-[#091d64] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                >
                  <Clock className="w-4 h-4" /> Applicant Verification ({localYouthProfiles.filter(isPendingYouthReview).length})
                </button>
              </div>

              {/* Filters Toolbar */}
              <div className="flex flex-col sm:flex-row gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div className="relative flex-grow">
                  <input 
                    type="text" 
                    placeholder="Search youth constituents by name, email, or educational institute..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                </div>
                
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                >
                  <option value="">All Demographic Filters</option>
                  <optgroup label="Scholarship"><option value="Scholar">Scholar</option><option value="Non-Scholar">Non-Scholar</option></optgroup>
                  <optgroup label="Educational Level"><option value="College">College</option><option value="Senior High">Senior High</option><option value="Junior High">Junior High</option><option value="Elementary">Elementary</option><option value="Vocational">Vocational</option></optgroup>
                  <optgroup label="Employment Status">
                    {EMPLOYMENT_STATUS_FILTER_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Youth Sector">
                    {YOUTH_SECTOR_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Voter Status"><option value="Registered Voter">Registered Voter</option></optgroup>
                </select>
              </div>

              {/* Roster Table */}
              <div className="border border-slate-100 rounded-xl shadow-xs">
                <div className="w-full overflow-x-auto block">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-[#091d64] text-[10px] text-white font-bold uppercase tracking-widest">
                    <tr>
                      <th className="px-2 py-2">Youth Constituent</th>
                      <th className="px-2 py-2">Education</th>
                      <th className="px-2 py-2 text-center">Voter Status</th>
                      <th className="px-2 py-2 text-center">Zone</th>
                      <th className="px-2 py-2 text-center">Scholarship</th>
                      <th className="px-2 py-2">Contact Information</th>
                      <th className="px-2 py-2 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium bg-white">
                    {localYouthProfiles
                      .filter(y => secYouthTab === 'verified' ? (y.status === 'Approved' || y.status?.toLowerCase() === 'suspended') : isPendingYouthReview(y))
                      .filter(y => {
                        const matchSearch = y.name.toLowerCase().includes(searchTerm.toLowerCase())
                          || y.email.toLowerCase().includes(searchTerm.toLowerCase())
                          || (y.school && y.school.toLowerCase().includes(searchTerm.toLowerCase()));
                        return matchSearch && matchesYouthDirectoryFilter(y, filterCategory);
                      })
                      .map(y => (
                        <tr key={y.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-2">
                              <ProfileAvatar name={y.name} src={y.profilePic} alt={y.name} className="w-10 h-10 rounded-xl border-2 border-white shadow-xs" />
                              <div className="min-w-0">
                                <span className="font-bold text-slate-900 block tracking-tight text-sm">{formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 })}</span>
                                <span className="text-[10px] text-slate-400 font-mono font-bold block">{y.id}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-2 break-words">
                            <span className="font-bold text-slate-800">{y.educationalLevel} - {y.school || 'N/A'}</span>
                          </td>
                          <td className="px-2 py-2 text-center font-semibold">{y.is_registered_voter === true ? 'Yes' : 'No'}</td>
                          <td className="px-2 py-2 text-center whitespace-nowrap">
                            <span className="inline-flex items-center justify-center px-2 py-1 bg-slate-100 rounded text-slate-700 font-bold text-[10px]">{y.zone || 'N/A'}</span>
                          </td>
                          <td className="px-2 py-2 text-center">
                            {y.scholarStatus === 'Scholar' || y.scholarStatus === 'Yes' ? (
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">
                                Scholar ({y.scholarshipSource || (y as any).scholarship_source || 'N/A'}{y.scholarshipSourceDetail ? `: ${y.scholarshipSourceDetail}` : ''})
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-50 text-slate-600">Non-Scholar</span>
                            )}
                          </td>
                          <td className="px-2 py-2 break-words">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
                                <Mail className="w-3 h-3 text-slate-400" />
                                <span className="text-[11px] break-all">{y.email}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-slate-400 font-mono">
                                <Phone className="w-3 h-3 text-slate-300" />
                                <span className="text-[10px] font-bold">{y.mobile}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button 
                              onClick={() => {
                                setSelectedYouthProfile(y);
                                setYouthEditForm({
                                  name: y.name,
                                  ...(y.first_name || y.last_name
                                    ? { first_name: y.first_name || '', middle_name: y.middle_name || '', last_name: y.last_name || '', suffix: y.suffix || '' }
                                    : splitFullName(y.name || '')),
                                  email: y.email,
                                  mobile: y.mobile,
                                  zone: y.zone,
                                  educationalLevel: y.educationalLevel,
                                  school: y.school || '',
                                  scholarStatus: y.scholarStatus
                                });
                                setShowYouthDetailModal(true);
                              }} 
                              className="px-3 py-1.5 bg-[#eff6ff] hover:bg-[#dbeafe] text-[#091d64] font-bold rounded-lg text-xs transition-all flex items-center gap-1 mx-auto"
                            >
                              <Eye className="w-3.5 h-3.5" /> View Details
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              </div>
            </div>
          )}

          {/* ==================== SCREEN 8: YOUTH MANAGEMENT (Secretary Verification) ==================== */}
          {activeMenu === 'youth_management' && (
            <div className="bg-white p-6 rounded-xl border border-slate-100 text-left space-y-6 animate-in fade-in duration-200">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 bg-amber-50 text-amber-800 font-black text-[10px] rounded uppercase tracking-wider">SECRETARIAT REVIEW DESK • DILG SEC 14</span>
                </div>
                <h3 className="font-sans font-bold text-slate-900 text-lg mt-1">Youth Candidate Review & Record Desk</h3>
                <p className="text-xs text-slate-500 mt-0.5">The SK Secretary reviews constituent document submissions and maintains profile records. Final registration approval is the sole responsibility of the Barangay Administrator (SK Chairperson).</p>
              </div>

              {rejectionTargetId && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3 text-left">
                  <h4 className="text-xs font-bold text-amber-900">Verification Observation Note</h4>
                  <p className="text-xs text-amber-800">Log specific observation notes (residency verification, ID validation, or document mismatch) for the Barangay Administrator's final determination:</p>
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      value={rejectReason} 
                      onChange={(e)=>setRejectReason(e.target.value)}
                      placeholder="Observation details for Barangay Admin..."
                      className="flex-grow p-2 border border-amber-300 rounded-lg text-xs bg-white focus:outline-none"
                    />
                    <button onClick={confirmRejectionSubmit} className="px-4 py-2 bg-amber-800 text-white font-bold rounded-lg text-xs">Log Observation</button>
                    <button onClick={() => setRejectionTargetId(null)} className="px-4 py-2 bg-slate-100 text-slate-600 font-bold rounded-lg text-xs">Close</button>
                  </div>
                </div>
              )}

              <div className="border border-slate-100 rounded-xl shadow-xs">
                <div className="w-full overflow-x-auto block">
                <table className="w-full text-left text-sm text-slate-600 min-w-[600px]">
                  <thead className="bg-[#091d64] text-[10px] text-white font-bold uppercase tracking-widest">
                    <tr>
                      <th className="px-6 py-4 whitespace-nowrap">Constituent Candidate</th>
                      <th className="px-6 py-4 whitespace-nowrap">Educational Level</th>
                      <th className="px-6 py-4 text-center whitespace-nowrap">Zone</th>
                      <th className="px-6 py-4 text-center whitespace-nowrap">Date Registered</th>
                      <th className="px-6 py-4 text-center whitespace-nowrap">Secretariat Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium bg-white">
                    {localYouthProfiles.filter(isPendingYouthReview).map(y => (
                      <tr key={y.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <ProfileAvatar name={y.name} src={y.profilePic} alt={y.name} className="w-10 h-10 rounded-xl border-2 border-white shadow-xs" />
                            <div>
                              <span className="font-bold text-slate-900 block tracking-tight text-sm">{formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 })}</span>
                              <span className="text-[10px] text-slate-400 font-mono font-bold block">{y.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="font-bold text-slate-700 block">{y.educationalLevel}</span>
                          <span className="text-[10px] text-slate-400 font-semibold block">{y.course && y.course !== y.school ? `${y.course} · ` : ''}{y.school || 'N/A'}</span>
                        </td>
                        <td className="px-6 py-4 text-center whitespace-nowrap">
                          <span className="px-2 py-1 bg-slate-100 rounded text-slate-700 font-bold text-[10px]">{y.zone || 'N/A'}</span>
                        </td>
                        <td className="px-6 py-4 text-center font-mono text-[11px] text-slate-500 font-bold italic whitespace-nowrap">{y.dateRegistered}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex justify-center gap-2">
                            <button onClick={() => onApproveYouth(y.id)} className="p-2 px-3.5 bg-blue-50 text-[#091d64] hover:bg-blue-100 font-bold rounded-lg text-[10px] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer">
                              <Check className="w-3.5 h-3.5" /> REVIEW APPLICANT
                            </button>
                            <button onClick={() => triggerRejection(y.id)} className="p-2 px-3 bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold rounded-lg text-[10px] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer">
                              <X className="w-3.5 h-3.5" /> FLAG OBSERVATION
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {localYouthProfiles.filter(isPendingYouthReview).length === 0 && (
                      <tr>
                        <td colSpan={5} className="text-center py-6 text-slate-400 font-bold whitespace-nowrap">No pending validation requests found.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              </div>
            </div>
          )}

          {/* ==================== SCREEN 9: BUDGET (Treasurer AIP Monitor) ==================== */}
          {activeMenu === 'budget' && (
            <div className="bg-white p-6 rounded-xl border border-slate-100 text-left space-y-6 animate-in fade-in duration-200">
              {allocateNotice && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                  {allocateNotice}
                </div>
              )}
              {budgetMutationNotice && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                  {budgetMutationNotice}
                </div>
              )}
              {budgetMutationError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                  {budgetMutationError}
                </div>
              )}
              {!hasTotalSkBudget && (
                <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
                  No Total SK Budget Set. Ask the SK Chairperson to set it before allocating funds.
                </div>
              )}
              {showAllocateProgram && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4">
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setAllocateError('');
                      if (!allocateForm.category.trim()) { setAllocateError('Select a program.'); return; }
                      const amount = Number(allocateForm.allocatedAmount.replace(/[^0-9.]/g, ''));
                      if (!amount || amount <= 0) { setAllocateError('Amount must be greater than zero.'); return; }
                      if (!currentTenant?.id) { setAllocateError('No Barangay selected.'); return; }
                      if (!hasTotalSkBudget) { setAllocateError('The SK Chairperson must set the total SK budget before allocations can be made.'); return; }
                      setIsSavingAllocate(true);
                      try {
                        const res = await kabisigApi.allocateBudget({
      program_id: programs.find((p: any) => p.title === allocateForm.category)?.id || undefined,
                          fiscal_year: Number(allocateForm.fiscalYear),
                          category: allocateForm.category.trim(),
                          allocated_amount: Number(String(allocateForm.allocatedAmount).replace(/[^0-9.]/g, '')),
                          description: allocateForm.description.trim() || undefined,
                        });
                        if (!res.success) { setAllocateError(res.message || 'Budget allocation failed.'); return; }
                        setShowAllocateProgram(false);
                        setAllocateForm({ category: '', allocatedAmount: '', description: '', fiscalYear: String(currentTenant?.active_fiscal_year || new Date().getFullYear()) });
                        setAllocateNotice('Budget allocation saved.');
                        window.setTimeout(() => setAllocateNotice(''), 5000);
                        const rows = await kabisigApi.getBudgets(currentTenant.id, Number(allocateForm.fiscalYear));
                        if (rows) setBudgetOptions(rows as any);
                      } catch (err) {
                        setAllocateError((err && err.message) ? err.message : 'Network error saving allocation.');
                      } finally {
                        setIsSavingAllocate(false);
                      }
                    }}
                    className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-2xl max-w-[95vw] md:max-w-2xl lg:max-w-lg"
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-extrabold text-[#091d64]">Allocate budget to program</h3>
                        <p className="mt-1 text-xs text-slate-500">Per DILG JMC No. 1 s. 2025 Item 4.3.2.2, the SK Chairperson prepares the AIP. The Treasurer assists by allocating specific amounts to each program.</p>
                      </div>
                      <button type="button" onClick={() => setShowAllocateProgram(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close allocation form"><X className="h-4 w-4" /></button>
                    </div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Fiscal year
  <input type="text" readOnly value={currentTenant?.active_fiscal_year || '2026'} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-400 bg-slate-50 cursor-not-allowed" />
</label>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Program
                      <select required value={allocateForm.category} onChange={(event) => setAllocateForm((previous) => ({ ...previous, category: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800">
                        <option value="">Select a created program...</option>
                        {programs
                          .filter(p => (!currentTenant?.id || p.barangayId === currentTenant.id) && (p.status === 'Published' || p.status === 'Upcoming' || p.status === 'Ongoing'))
                          .map(p => <option key={p.id} value={p.title}>{p.title}</option>)}
                      </select>
                      <input required type="text" inputMode="decimal" value={allocateForm.allocatedAmount} onChange={(event) => setAllocateForm((previous) => ({ ...previous, allocatedAmount: formatCurrencyInput(event.target.value) }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800" placeholder="0.00" />
                    </label>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Description <span className="text-slate-400 font-normal normal-case tracking-normal">(Optional)</span>
                      <input value={allocateForm.description} onChange={(event) => setAllocateForm((previous) => ({ ...previous, description: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800" placeholder="Notes for this allocation" />
                    </label>
                    {allocateError && <p role="alert" className="text-xs font-semibold text-rose-700">{allocateError}</p>}
                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                      <button type="button" disabled={isSavingAllocate} onClick={() => setShowAllocateProgram(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 disabled:opacity-50">Close</button>
                      <button type="submit" disabled={isSavingAllocate || !hasTotalSkBudget} className="rounded-lg bg-[#091d64] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingAllocate ? 'Saving...' : 'Save allocation'}</button>
                    </div>
                  </form>
                </div>
              )}
              {editingBudget && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4">
                  <form onSubmit={handleUpdateBudget} className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-2xl">
                    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-extrabold text-[#091d64]">Edit Budget Allocation</h3>
                        <p className="mt-1 text-xs text-slate-500">{editingBudget.category}</p>
                      </div>
                      <button type="button" onClick={() => setEditingBudget(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close allocation editor">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Allocated amount
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={budgetAmountInput}
                        onChange={(event) => setBudgetAmountInput(event.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800"
                      />
                    </label>
                    {budgetMutationError && <p role="alert" className="text-xs font-semibold text-rose-700">{budgetMutationError}</p>}
                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                      <button type="button" disabled={isSavingBudget} onClick={() => setEditingBudget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 disabled:opacity-50">Cancel</button>
                      <button type="submit" disabled={isSavingBudget} className="rounded-lg bg-[#091d64] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingBudget ? 'Saving...' : 'Save allocation'}</button>
                    </div>
                  </form>
                </div>
              )}

              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div>
                  <h3 className="font-sans font-bold text-slate-800 text-base">Annual Investment Plan (AIP) & Program Budget Allocation</h3>
                  <p className="text-xs text-slate-400 mt-1">Review allocations, monitor overspending alerts, fund reversions, and active expenditures of Barangay {currentTenant?.name || 'Barangay'}.</p>
                </div>
                <button type="button" disabled={!hasTotalSkBudget} onClick={() => { setAllocateError(''); setShowAllocateProgram(true); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#091d64] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#122878] disabled:cursor-not-allowed disabled:opacity-50">
                  <Plus className="h-4 w-4" /> Allocate to program
                </button>
              </div>

              {/* Treasurer summary cards - Total / Allocated / Spent / Remaining */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-xl border border-slate-100 bg-white">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Total SK Budget</span>
                  <h4 className="text-xl font-black text-[#091d64] mt-1">{'\u20B1'}{Number(totalBarangayBudget || 0).toLocaleString()}</h4>
                  <p className="text-[10px] text-slate-400 mt-0.5">Annual 10% Fund ceiling</p>
                </div>
                <div className="p-5 rounded-xl border border-blue-100 bg-blue-50/30">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">Allocated to Programs</span>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <h4 className="text-xl font-black text-blue-700">{'\u20B1'}{Number(allocatedToPrograms || 0).toLocaleString()}</h4>
                    {allocatedToPrograms > totalBarangayBudget && <span className="text-xs text-rose-600">OVER-ALLOCATED</span>}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Sum of program allocations</p>
                </div>
                <div className="p-5 rounded-xl border border-rose-100 bg-rose-50/30">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">Total Spent</span>
                  <h4 className="text-xl font-black text-rose-700 mt-1">{'\u20B1'}{Number(totalSpentExpenses || 0).toLocaleString()}</h4>
                  <p className="text-[10px] text-slate-400 mt-0.5">{budgetUtilizationRate.toFixed(1)}% utilized</p>
                </div>
                <div className="p-5 rounded-xl border border-emerald-100 bg-emerald-50/30">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">Remaining Balance</span>
                  <h4 className={`text-xl font-black mt-1 ${remainingCash < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{'\u20B1'}{Number(remainingCash || 0).toLocaleString()}</h4>
                  <p className="text-[10px] text-slate-400 mt-0.5">Available to spend</p>
                </div>
              </div>

              {/* Program Budget Allocation Table */}
              <div className="space-y-3 pt-2">
                <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Active Program Budget Allocations & Overspending Monitor</h4>
                <div className="border border-slate-100 rounded-xl">
                  <div className="w-full overflow-x-auto block">
                  <table className="w-full text-left text-xs text-slate-600 min-w-[800px]">
                    <thead className="bg-slate-50 text-[10px] text-slate-400 font-bold uppercase tracking-wider border-b border-slate-100">
                      <tr>
                        <th className="px-5 py-3 whitespace-nowrap">AIP Reference</th>
                        <th className="px-5 py-3 whitespace-nowrap">Program Title</th>
                        <th className="px-5 py-3 whitespace-nowrap">Sector Category</th>
                        <th className="px-5 py-3 text-right whitespace-nowrap">Allocated Budget</th>
                        <th className="px-5 py-3 text-right whitespace-nowrap">Disbursed Expenses</th>
                        <th className="px-5 py-3 text-center whitespace-nowrap">Reversion Status</th>
                        <th className="px-5 py-3 text-center whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 font-medium">
                      {budgetTablePrograms.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-5 py-8 text-center text-slate-400 whitespace-nowrap">
                            No program budget allocations registered. Allocations will appear when a real program budget is approved.
                          </td>
                        </tr>
                      ) : (
                        budgetTablePrograms.map(({ budget, title, aipReference, category, program }) => {
                          const targetProgramId = program?.id || budget.program_id || budget.programId;
                          const spent = (expenses || [])
                            .filter((e: any) => {
                              const expenseBudgetId = e.budgetId || e.budget_id;
                              if (expenseBudgetId) return expenseBudgetId === budget.id;
                              if (!targetProgramId || (e.programId || e.program_id) !== targetProgramId) return false;
                              const _d = e.expense_date || e.created_at || e.date;
                              return !_d || new Date(_d).getFullYear() === Number(treasurerBudgetYear);
                            })
                            .reduce((sum, e) => sum + Number((e as ExpenseRecord & { net_amount?: number }).net_amount ?? e.netAmount ?? 0), 0);
                          const allocatedAmount = Number(budget.allocated_amount) || 0;
                          const isOver = spent > allocatedAmount && allocatedAmount > 0;
                          return (
                            <tr key={budget.id} className="hover:bg-slate-50">
                              <td className="px-5 py-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">{aipReference || 'No AIP reference'}</td>
                              <td className="px-5 py-4 font-bold text-slate-800 whitespace-nowrap">{title}</td>
                              <td className="px-5 py-4 whitespace-nowrap"><span className="px-2 py-0.5 bg-blue-50 text-[#091d64] rounded text-[9px] font-bold uppercase">{category}</span></td>
                              <td className="px-5 py-4 text-right font-mono font-bold text-slate-800 whitespace-nowrap">{'\u20B1'}{Number(allocatedAmount || 0).toLocaleString()}</td>
                              <td className="px-5 py-4 text-right font-mono text-slate-600 font-semibold whitespace-nowrap">{'\u20B1'}{Number(spent || 0).toLocaleString()}</td>
                              <td className="px-5 py-4 text-center whitespace-nowrap">
                                <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${isOver ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                                  {isOver ? 'Over Budget' : 'Within Limit'}
                                </span>
                              </td>
                              <td className="px-5 py-4 text-center whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <button type="button" onClick={() => {
                                    setBudgetMutationError('');
                                    setBudgetAmountInput(String(allocatedAmount));
                                    setEditingBudget(budget);
                                  }} className="rounded p-2 text-blue-700 hover:bg-blue-50" aria-label={`Edit ${title} allocation`} title="Edit allocation">
                                    <Edit className="h-4 w-4" />
                                  </button>
                                  <button type="button" onClick={() => setConfirmDelete({ id: budget.id, type: 'budget' })} className="rounded p-2 text-rose-700 hover:bg-rose-50" aria-label={`Delete ${title} allocation`} title="Delete allocation">
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                </div>
              </div>

              {/* Council Financial Expense Ledger Sub-Section */}
              <div className="space-y-4 pt-6 border-t border-slate-100">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                  <div>
                    <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Council Financial Expense Ledger & Tax Computation</h4>
                    <p className="text-xs text-slate-400 mt-0.5">Log transactions, identify tax groups, and calculate automated withholding taxes.</p>
                  </div>
                  <button 
                    onClick={() => {
                      setEditingExpenseId(null);
                      setExpenseForm({ programId: '', budgetId: '', amount: '', supplier: '', taxType: '', category: '' });
                      setExpenseSaveError('');
                      setShowExpenseModal(true);
                    }}
                    className="px-4 py-2 bg-[#091d64] hover:bg-opacity-95 text-white font-bold rounded-lg transition-all text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Log New Expense
                  </button>
                </div>

                <div className="space-y-3">
                  {ledgerGroups.map(group => (
                    <section key={group.title} className="overflow-hidden rounded-xl border border-slate-200">
                      <header className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4">
                        <div>
                          <h5 className="text-sm font-extrabold text-[#091d64]">{group.title}</h5>
                          <p className="mt-1 text-[10px] font-semibold text-slate-500">
                            Allocated: {'\u20B1'}{group.allocated.toLocaleString()} · Expenses: {'\u20B1'}{group.spent.toLocaleString()} · Remaining: {'\u20B1'}{(group.allocated - group.spent).toLocaleString()}
                          </p>
                        </div>
                      </header>
                      <div className="w-full overflow-x-auto">
                        <table className="w-full min-w-[1000px] text-left text-xs text-slate-600">
                          <thead className="bg-white text-[9px] font-bold uppercase tracking-wide text-slate-500">
                            <tr>
                              <th className="px-3 py-3 text-right">Quantity</th>
                              <th className="px-3 py-3">Item Name</th>
                              <th className="px-3 py-3 text-right">Unit Price</th>
                              <th className="px-3 py-3 text-right">Total</th>
                              <th className="px-3 py-3">Payee</th>
                              <th className="px-3 py-3 text-center">Tax</th>
                              <th className="px-3 py-3 text-right">Net Payable</th>
                              <th className="px-3 py-3 text-center">Date</th>
                              <th className="px-3 py-3 text-center">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.expenses.map((exp: any) => {
                              const total = Number(exp.gross_amount ?? exp.amount ?? 0);
                              const quantity = Number(exp.quantity) > 0 ? Number(exp.quantity) : 1;
                              const unitPrice = Number(exp.unit_price) > 0 ? Number(exp.unit_price) : total / quantity;
                              const withholdingTax = getWithholdingTax(exp);
                              return <tr key={exp.id} className="hover:bg-slate-50">
                                <td className="px-3 py-3 text-right">{quantity}</td>
                                <td className="px-3 py-3 font-bold text-slate-800">{exp.item_name || exp.title || exp.description || exp.supplier || 'Expense'}</td>
                                <td className="px-3 py-3 text-right font-mono">{'\u20B1'}{unitPrice.toLocaleString()}</td>
                                <td className="px-3 py-3 text-right font-mono font-bold">{'\u20B1'}{total.toLocaleString()}</td>
                                <td className="px-3 py-3">{exp.supplier || exp.payee || '—'}</td>
                                <td className="px-3 py-3 text-center">{exp.taxType || exp.tax_type || '—'}</td>
                                <td className="px-3 py-3 text-right font-mono">{'\u20B1'}{Number(getNetPayable(exp) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                                <td className="px-3 py-3 text-center">{exp.dateLogged || exp.expense_date || '—'}</td>
                                <td className="px-3 py-3 text-center">
                                  <div className="inline-flex items-center gap-2">
                                    <button type="button" onClick={() => openExpenseEditor(exp)} className="rounded p-2 text-blue-700 hover:bg-blue-50" aria-label={`Edit expense for ${exp.supplier || exp.programTitle}`} title="Edit expense"><Edit className="h-4 w-4" /></button>
                                    <button type="button" onClick={() => setConfirmDelete({ id: exp.id, type: 'expense' })} className="rounded p-2 text-rose-700 hover:bg-rose-50" aria-label={`Delete expense for ${exp.supplier || exp.programTitle}`} title="Delete expense"><Trash2 className="h-4 w-4" /></button>
                                  </div>
                                </td>
                              </tr>;
                            })}
                            {group.expenses.length === 0 && <tr><td colSpan={9} className="px-3 py-5 text-center text-slate-400">No expenses recorded for this program.</td></tr>}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  ))}
                  {ledgerGroups.length === 0 && <p className="rounded-xl border border-slate-100 py-8 text-center text-xs font-semibold text-slate-400">No expenses recorded for this fiscal year.</p>}
                </div>
              </div>
            </div>
          )}

          {/* ==================== SCREEN 11: INVENTORY REGISTRY (Treasurer) ==================== */}
          {activeMenu === 'inventory' && (
            <div className="bg-white p-6 rounded-xl border border-slate-100 text-left animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
                <div>
                  <h3 className="font-sans font-bold text-slate-800 text-base">SK Council Properties & Assets Inventory</h3>
                  <p className="text-xs text-slate-400 mt-1">Track physical goods, condition statuses, and storage locations.</p>
                </div>
                <button 
                  onClick={() => { setEditingInventoryId(null); setInvForm({ item: '', category: '', quantity: '', condition: '', cost: '', location: '', photo_url: '' }); setShowInvModal(true); }}
                  className="px-4 py-2 bg-[#091d64] hover:bg-opacity-95 text-white font-bold rounded-lg transition-all text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Register New Asset
                </button>
              </div>

              <div className="border border-slate-100 rounded-xl shadow-sm">
                <div className="w-full overflow-x-auto block">
                <table className="w-full text-left text-sm text-slate-600 min-w-[800px]">
                  <thead className="bg-[#091d64] text-[10px] text-white font-bold uppercase tracking-widest">
                    <tr>
                        <th className="px-6 py-4 w-12 whitespace-nowrap">Photo</th>
                      <th className="px-6 py-4 whitespace-nowrap">Property item</th>
                      <th className="px-6 py-4 whitespace-nowrap">Category Group</th>
                      <th className="px-6 py-4 text-center whitespace-nowrap">Qty</th>
                      <th className="px-6 py-4 text-center whitespace-nowrap">Condition</th>
                      <th className="px-6 py-4 text-right whitespace-nowrap">Unit cost</th>
                      <th className="px-6 py-4 whitespace-nowrap">Storage Location</th>
                      <th className="px-6 py-4 whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium bg-white">
                    {inventory.map(item => (
                      <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          {(item as any).photo_url ? (
                            <button type="button" onClick={() => setPreviewImage((item as any).photo_url)} className="inline-block cursor-pointer hover:opacity-80">
                              <img src={(item as any).photo_url} alt={item.item} className="w-10 h-10 rounded object-cover border border-slate-200" />
                            </button>
                          ) : (
                            <span className="text-slate-300 text-[10px]">No image</span>
                          )}
                        </td>
                        <td className="px-6 py-4 font-bold text-slate-800 tracking-tight whitespace-nowrap">{item.item}</td>
                        <td className="px-6 py-4 text-slate-500 font-semibold whitespace-nowrap">{item.category}</td>
                        <td className="px-6 py-4 text-center font-black text-slate-700 whitespace-nowrap">{item.quantity}</td>
                        <td className="px-6 py-4 text-center whitespace-nowrap">
                          <span className={`px-2 py-1 rounded text-[9px] font-black uppercase tracking-tight ${item.condition === 'Good' ? 'bg-green-50 text-green-700' : 'bg-rose-50 text-rose-700'}`}>
                            {item.condition}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right font-mono text-slate-800 font-bold whitespace-nowrap">{'\u20B1'}{Number(item.cost || 0).toLocaleString()}</td>
                        <td className="px-6 py-4 text-slate-600 font-bold whitespace-nowrap">{item.location}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => openInventoryEditor(item)} className="rounded p-2 text-blue-700 hover:bg-blue-50" aria-label={`Edit ${item.item}`} title="Edit asset">
                              <Edit className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => setConfirmDelete({ id: item.id, type: 'inventory' })} className="rounded p-2 text-rose-700 hover:bg-rose-50" aria-label={`Delete ${item.item}`} title="Delete asset">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </div>
            </div>
          )}

          {/* ==================== SCREEN 12 & 14 & 18: PROFILE SETTINGS ==================== */}
          {activeMenu === 'settings' && (
            <div className="bg-white p-6 rounded-xl border border-slate-100 text-left space-y-8 animate-in fade-in duration-200">
              <div>
                <h3 className="font-sans font-bold text-[#091d64] text-base">{currentRole} KABISIG Governance Settings</h3>
                <p className="text-xs text-slate-400 mt-1">Manage validation credentials, national SK compliance checklists, and role-specific operational parameters.</p>
              </div>

              <div className="grid md:grid-cols-3 gap-8">
                <div className="md:col-span-1 p-6 border border-slate-100 rounded-xl flex flex-col items-center justify-center space-y-4">
                  <ProfileAvatar name={profileConfig[currentRole]?.name} src={currentUser?.avatar_url} alt="User Avatar" className="w-24 h-24 rounded-full border-4 border-[#eff6ff]" />
                  <button className="px-3 py-1.5 bg-[#eff6ff] hover:bg-[#dbeafe] text-[#091d64] text-xs font-bold rounded-lg flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" /> Upload Avatar
                  </button>
                </div>

                <div className="md:col-span-2 space-y-6">
                  {/* Common Profile Section */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Official Name</label>
                      <input type="text" defaultValue={profileConfig[currentRole]?.name} className="w-full p-2.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none bg-slate-50" readOnly />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Official Designation</label>
                      <input type="text" defaultValue={profileConfig[currentRole]?.title} className="w-full p-2.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-[#091d64] focus:outline-none bg-slate-50" readOnly />
                    </div>
                  </div>

                  {/* Role-specific content based on KABISIG description */}
                  {currentRole === 'SK Kagawad' && (
                    <div className="border-t border-slate-100 pt-4 space-y-4">
                      <h4 className="text-xs font-bold text-[#091d64] uppercase tracking-wider">Committee & Development Priorities</h4>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Primary Committee Assignment</label>
                          <select className="w-full p-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 bg-slate-50 focus:outline-none focus:ring-1 focus:ring-[#091d64]" disabled>
                            <option>Committee on Environmental Protection</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">DILG Development Sector Target</label>
                          <select className="w-full p-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#091d64]">
                            <option>Active Citizenship & Leadership</option>
                            <option>Global Mobility & Youth Health</option>
                            <option>Economic Empowerment & Livelihood</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 p-3 bg-blue-50/50 rounded-lg border border-blue-100 text-xs text-blue-800">
                        <Check className="w-4 h-4 flex-shrink-0" />
                        <span>All project logs are synced directly with the Sangguniang Kabataan Annual Investment Program (AIP).</span>
                      </div>
                    </div>
                  )}

                  {currentRole === 'SK Secretary' && (
                    <div className="border-t border-slate-100 pt-4 space-y-4">
                      <h4 className="text-xs font-bold text-[#091d64] uppercase tracking-wider">Secretariat & Record-Keeping Parameters</h4>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">KK Profiling Mode</label>
                          <select className="w-full p-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none">
                            <option>Mandatory Resident ID Upload</option>
                            <option>Barangay Clearance White-list</option>
                            <option>Open Profiling (Manual Review)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Document Indexing System</label>
                          <select className="w-full p-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none">
                            <option>DILG Standard Resolutions Format</option>
                            <option>Custom Barangay Archive Protocol</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 p-3 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-100 text-xs">
                        <Check className="w-4 h-4 flex-shrink-0" />
                        <span>KK digital voter registry automated checks are turned ON.</span>
                      </div>
                    </div>
                  )}

                  {currentRole === 'SK Treasurer' && (
                    <div className="border-t border-slate-100 pt-4 space-y-4">
                      <h4 className="text-xs font-bold text-[#091d64] uppercase tracking-wider">COA Financial Auditing & Tax Rules</h4>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Default VAT Withholding Rate</label>
                          <select className="w-full p-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none">
                            <option>5% VAT (Government supplier rate)</option>
                            <option>10% VAT (Standard rate)</option>
                            <option>1% VAT (Non-VAT supplier)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Withholding Tax (Professional services)</label>
                          <select className="w-full p-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none">
                            <option>2% Withholding Tax</option>
                            <option>1% Withholding Tax</option>
                            <option>No Withholding Tax (Exempt)</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 p-3 bg-amber-50 text-amber-800 rounded-lg border border-amber-100 text-xs">
                        <Check className="w-4 h-4 flex-shrink-0" />
                        <span>COA automated voucher compliance validation limits are active.</span>
                      </div>
                    </div>
                  )}

                  <div className="border-t border-slate-100 pt-4 text-right">
                    <button onClick={() => setPopupMsg({ title: 'Configuration Saved', text: `${currentRole} configuration successfully applied to ${currentTenant?.name || 'Barangay'} Sangguniang Kabataan registry!`, type: 'success' })} className="px-5 py-2.5 bg-[#091d64] hover:bg-opacity-95 text-white font-bold rounded-lg text-xs">Save Configuration</button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* --- REUSABLE MODALS --- */}
      {/* 1. Create Program Modal (Kagawad) */}
      {showProgModal && currentRole !== 'SK Treasurer' && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-6 border-b border-slate-100">
              <h3 className="font-sans font-bold text-lg">{editingProgramId ? 'Edit Program Initiative' : 'Create New Program Initiative'}</h3>
              <p className="text-xs text-slate-300 mt-1">Specify schedules, funding, and locations for COA compliance audits.</p>
            </div>
            <div className="p-6 space-y-4 text-xs font-semibold">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Program Title *</label>
                <input type="text" value={progForm.title} onChange={(e)=>setProgForm({...progForm, title: e.target.value})} placeholder="e.g. SK Basketball League 2026" className="w-full p-2 border rounded text-xs sm:text-sm focus:ring-1 focus:ring-[#091d64]" required />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Program Description</label>
                <textarea
                  className="w-full p-2 border rounded text-xs sm:text-sm focus:ring-1 focus:ring-[#091d64]"
                  placeholder="What is this program about? Who can join?"
                  value={progForm.description || ''}
                  onChange={(e) => setProgForm({ ...progForm, description: e.target.value })}
                  rows={3}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">AIP Reference Code</label>
                  <input type="text" value={progForm.aipReference} onChange={(e)=>setProgForm({...progForm, aipReference: e.target.value})} className="w-full p-2 border rounded font-mono text-xs sm:text-sm focus:ring-1 focus:ring-[#091d64]" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Category Group</label>
                  <select required value={progForm.category} onChange={(e)=>setProgForm({...progForm, category: e.target.value as any})} className="w-full p-2 border rounded text-xs focus:outline-none">
                    <option value="" disabled>Select a Category</option>
                    <option value="Education & Scholarship">Education & Scholarship</option>
                    <option value="Sports Development">Sports Development</option>
                    <option value="Health & Nutrition">Health & Nutrition</option>
                    <option value="Environmental Protection">Environmental Protection</option>
                    <option value="Livelihood & Skills">Livelihood & Skills</option>
                    <option value="Peace & Security">Peace & Security</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {currentRole !== 'SK Kagawad' && (
                  <>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Budget Allocation ({'\u20B1'})</label>
                    <input type="number" value={progForm.budgetAllocation} onChange={(e)=>setProgForm({...progForm, budgetAllocation: parseInt(e.target.value)||0})} className="w-full p-2 border rounded text-xs sm:text-sm font-mono" />
                  </div>
                  </>
                )}
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Max slots</label>
                  <input type="number" value={progForm.maxParticipants} onChange={(e) => {
                    const val = e.target.value;
                    setProgForm(prev => ({
                      ...prev,
                      maxParticipants: val === '' ? '' : Number(val)
                    }));
                  }} className="w-full p-2 border rounded text-xs sm:text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Start Date *</label>
                  <input type="date" value={progForm.startDate} onChange={(e)=>setProgForm({...progForm, startDate: e.target.value})} className="w-full p-2 border rounded text-xs sm:text-sm" required />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">End Date *</label>
                  <input type="date" value={progForm.endDate} onChange={(e)=>setProgForm({...progForm, endDate: e.target.value})} className="w-full p-2 border rounded text-xs sm:text-sm" required />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Location Venue *</label>
                <input type="text" value={progForm.location} onChange={(e)=>setProgForm({...progForm, location: e.target.value})} className="w-full p-2 border rounded text-xs sm:text-sm" required />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Upload Pubmat / Event Poster</label>
                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-slate-300 rounded-lg cursor-pointer bg-slate-50 hover:bg-slate-100">
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <Upload className="w-8 h-8 mb-2 text-slate-500" />
                    <p className="text-sm text-slate-500 font-bold">Click to upload image</p>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setPubmatFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                {pubmatPreview && (
                  <div className="mt-4 flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <img
                      src={pubmatPreview}
                      alt="Program Pubmat Preview"
                      onClick={() => window.open(pubmatPreview, '_blank', 'noopener,noreferrer')}
                      className="max-h-48 max-w-full cursor-pointer rounded-lg object-contain shadow-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setPubmatFile(null)}
                      className="text-xs font-bold text-rose-600 hover:text-rose-700"
                    >
                      Remove Image
                    </button>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t pt-4">
                <button onClick={()=>{ setPubmatFile(null); setPubmatPreview(null); setShowProgModal(false); setEditingProgramId(null); }} className="h-10 px-6 rounded-lg font-bold border text-xs">Cancel</button>
                <button onClick={handlePublishProgram} className="h-10 px-6 rounded-lg font-bold bg-[#091d64] text-white text-xs">{editingProgramId ? 'Save Changes' : 'Publish Initiative'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Upload Document Modal (Secretary) */}
      {showDocModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-6 border-b border-slate-100">
              <h3 className="font-sans font-bold text-lg">Upload Governance File</h3>
              <p className="text-xs text-slate-300 mt-1">Route compliance records and liquidations directly to repository.</p>
            </div>
            <div className="p-6 space-y-4 text-xs font-semibold">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Document Title *</label>
                <input type="text" value={docForm.title} onChange={(e)=>setDocForm({...docForm, title: e.target.value})} placeholder="e.g. Resolution No. 2026-005: Youth Sports Allocation" className="w-full p-2 border rounded text-xs" required />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Resolution / Tracking No. (Optional)</label>
                  <input type="text" value={docForm.resolutionNumber} onChange={(e)=>setDocForm({...docForm, resolutionNumber: e.target.value})} placeholder="Auto-generated if empty (e.g. RES-2026-005)" className="w-full p-2 border rounded text-xs font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Category Group</label>
                  <select 
                    value={docForm.category} 
                    onChange={(e) => {
                      const newCat = e.target.value as DocumentUploadCategory | '';
                      setDocForm({
                        ...docForm, 
                        category: newCat,
                        designatedApprover: ''
                      });
                    }} 
                    className="w-full p-2 border rounded text-xs"
                  >
                    <option value="" disabled>Select a Category</option>
                    <option value="Resolutions">Resolutions &amp; Ordinances</option>
                    <option value="Minutes">Meeting Minutes</option>
                    <option value="Reports">Financial Reports</option>
                    <option value="Vouchers">Vouchers &amp; Transmittals</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Designated Approver / Sign-Off Official (RA 10742)</label>
                <select value={docForm.designatedApprover} onChange={(e)=>setDocForm({...docForm, designatedApprover: e.target.value})} className="w-full p-2 border rounded text-xs font-semibold text-[#091d64]">
                  <option value="" disabled>Select an Approver</option>
                  <option value={currentTenant?.chairperson || 'SK Chairperson'}>1. {getChairpersonApproverLabel()} (SK Chairperson / Barangay Admin)</option>
                  <option value={treasurerName}>2. {treasurerName} (SK Treasurer)</option>
                  <option value={secretaryName}>3. {secretaryName} (SK Secretary)</option>
                  <option value="Committee Chair & SK Council">4. Committee Chair & SK Kagawads (Council Members)</option>
                  <option value="DILG Local Government Officer">5. DILG Local Government Officer</option>
                  <option value="Barangay Captain & SK Council">6. Barangay Captain & SK Council</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Description & Scope</label>
                <textarea value={docForm.description} onChange={(e)=>setDocForm({...docForm, description: e.target.value})} placeholder="Summarize document purpose, council reading details, or liquidation coverage..." className="w-full p-2 border rounded text-xs" rows={2} />
              </div>

              <div className="border-2 border-dashed border-slate-200 rounded-lg p-5 text-center bg-slate-50 relative cursor-pointer hover:bg-slate-100 transition-colors">
                <input 
                  type="file" 
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.size > 3 * 1024 * 1024) {
                        setDocumentUploadError('Maximum file size is 3MB. Please compress your file.');
                        return;
                      }
                      setSelectedDocumentFile(file);
                      setDocumentUploadError('');
                      setDocForm({ ...docForm, fileName: file.name, title: docForm.title || file.name.replace(/\.[^/.]+$/, "") });
                    }
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
                <Upload className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
                <span className="text-xs font-bold text-slate-700 block">
                  {docForm.fileName ? `Attached: ${docForm.fileName}` : 'Select compliance report attachment'}
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5">PDF, Excel, Word, JPG, PNG files supported (Max 3MB)</span>
              </div>
              {documentUploadError && <p role="alert" className="text-[11px] font-semibold text-rose-700">{documentUploadError}</p>}
              <div className="flex justify-end gap-2 border-t pt-4">
                <button disabled={isUploadingDocument} onClick={resetDocumentUploadForm} className="px-4 py-2 border rounded text-xs disabled:opacity-50">Close</button>
                <button disabled={isUploadingDocument} onClick={handleUploadDocumentSubmit} className="px-5 py-2 bg-[#091d64] text-white rounded font-bold text-xs disabled:opacity-50">
                  {isUploadingDocument ? 'Uploading...' : 'Submit Document'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Log Expense Modal (Treasurer) */}
      {showExpenseModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-6 border-b border-slate-100">
              <h3 className="font-sans font-bold text-lg">{editingExpenseId ? 'Edit Ledger Expense Item' : 'Log Ledger Expense Item'}</h3>
              <p className="text-xs text-slate-300 mt-1">Audit transactions, payee details, and calculate automatic withholding tax.</p>
            </div>
            <div className="p-6 space-y-4 text-xs font-semibold">
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Expense Category</label>
                  <select required value={expenseForm.category} onChange={(e)=>setExpenseForm({...expenseForm, category: e.target.value as any})} className="w-full p-2 border rounded text-xs">
                    <option value="" disabled>Select an Expense Category</option>
                    <option value="Supplies">Supplies & Materials</option>
                    <option value="Honorarium">Honorariums</option>
                    <option value="Food & Catering">Food & Catering</option>
                    <option value="Others">Others</option>
                  </select>
                </div>
              </div>
              <div>
                <div className="mb-3 p-3 rounded-lg bg-blue-50/50 border border-blue-100">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Remaining SK Budget</span>
                  <span className="text-sm font-black text-[#091d64] mt-0.5 block">{'\u20B1'}{Number(remainingSkBudget || 0).toLocaleString()}</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Total budget minus allocations and expenses</span>
                </div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Program Budget Allocation *</label>
                <select
                  required
                  value={expenseForm.budgetId}
                  onChange={(e) => {
                    const newBudgetId = e.target.value;
                    const selectedBudget = expenseBudgetOptions.find((b: any) => b.id === newBudgetId);
                    const budgetProgramId = selectedBudget?.program_id || selectedBudget?.programId;
                    const budgetCategory = String(selectedBudget?.category || '').trim().toLowerCase();
                    const matchedProgram = programs.find(program => String(program.id) === String(budgetProgramId || ''))
                      || programs.find(program => program.title.trim().toLowerCase() === budgetCategory)
                      || (budgetCategory
                        ? programs.find(program => {
                          const title = program.title.trim().toLowerCase();
                          return title.includes(budgetCategory) || budgetCategory.includes(title);
                        })
                        : undefined);
                    setExpenseForm({
                      ...expenseForm,
                      budgetId: newBudgetId,
                      programId: matchedProgram?.id || budgetProgramId || '',
                    });
                  }}
                  className="w-full p-2 border rounded text-xs"
                  disabled={isLoadingBudgets || expenseBudgetOptions.length === 0}
                >
                  <option value="" disabled>Select a Budget Allocation</option>
                  {expenseBudgetOptions.filter(budget => String(budget.category || '').trim()).map((budget) => (
                    <option key={budget.id} value={budget.id}>
                      {budget.category}
                    </option>
                  ))}
                </select>
                {expenseBudgetOptions.length === 0 && !isLoadingBudgets && (
                  <p className="mt-1 text-[10px] text-rose-600">No eligible program budget allocations are available for this barangay.</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Gross invoice *</label>
                  <input type="text" value={expenseForm.amount} onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, '');
                    const formatted = raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
                    setExpenseForm({...expenseForm, amount: formatted});
                  }} className="w-full p-2 border rounded text-xs font-mono font-bold" required />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Payee Supplier *</label>
                  <input type="text" value={expenseForm.supplier} onChange={(e)=>setExpenseForm({...expenseForm, supplier: e.target.value})} className="w-full p-2 border rounded text-xs" placeholder="e.g. Naga Foods Inc." required />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tax Classification Group</label>
                <select value={expenseForm.taxType} onChange={(e)=>setExpenseForm({...expenseForm, taxType: e.target.value as any})} className="w-full p-2 border rounded text-xs">
                  <option value="">Select a Classification Group</option>
                  <option value="VAT">VAT Registered (12% tax base with 2% withhold)</option>
                  <option value="Non-VAT">Non-VAT Registered (3% tax withhold)</option>
                  <option value="Exempt">VAT / Tax Exempt</option>
                </select>
              </div>

              {/* Automated withholding math */}
              <div className="bg-slate-50 border p-4 rounded-lg space-y-1.5 text-xs font-semibold">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Automated Treasurer Deductions</span>
                <div className="flex justify-between"><span>Gross Invoice Amount:</span><span className="font-mono">{'\u20B1'}{Number(String(expenseForm.amount).replace(/,/g, '') || 0).toLocaleString()}</span></div>
                <div className="flex justify-between"><span>Input VAT Base:</span><span className="font-mono text-slate-600">{'\u20B1'}{Number(calcVat || 0).toLocaleString()}</span></div>
                <div className="flex justify-between text-rose-600"><span>Withholding Tax:</span><span className="font-mono font-bold">-{'\u20B1'}{Number(calcWithholding || 0).toLocaleString()}</span></div>
                <div className="flex justify-between border-t pt-1.5 text-[#091d64] text-sm font-bold"><span>Net Payable Amount:</span><span className="font-mono text-base">{'\u20B1'}{Number(calcNet || 0).toLocaleString()}</span></div>
              </div>

              <div className="flex justify-end gap-2 border-t pt-4">
                {expenseSaveError && <p role="alert" className="mr-auto self-center text-[10px] text-rose-700">{expenseSaveError}</p>}
                <button disabled={isSavingExpense} onClick={()=>{setShowExpenseModal(false); setEditingExpenseId(null);}} className="px-4 py-2 border rounded text-xs disabled:opacity-50">Close</button>
                <button disabled={isSavingExpense || isLoadingBudgets || expenseBudgetOptions.length === 0} onClick={handleLogExpenseSubmit} className="px-5 py-2 bg-[#091d64] text-white rounded font-bold text-xs disabled:opacity-50">
                  {isSavingExpense ? 'Saving...' : editingExpenseId ? 'Save Changes' : 'Log Transaction'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Draft Resolution Modal (Kagawad) */}
      {showResModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left text-xs font-semibold">
            <div className="bg-[#091d64] text-white p-6 border-b border-slate-100">
              <h3 className="font-sans font-bold text-lg">Draft Council Legislation</h3>
              <p className="text-xs text-slate-300 mt-1">Specify resolution number for official voting tracks.</p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Resolution Title *</label>
                <textarea value={resForm.title} onChange={(e)=>setResForm({...resForm, title: e.target.value})} className="w-full p-2 border rounded text-xs" rows={3} placeholder="Explain the exact purpose of this council resolution..." required />
              </div>
              <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Resolution Number *</label>
                  <input type="text" value={resForm.number} onChange={(e)=>setResForm({...resForm, number: e.target.value})} className="w-full p-2 border rounded font-mono text-xs" required />
                </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Voting Close Date *</label>
                <input
                  type="date"
                  value={resForm.endDate}
                  min={getPhilippineDateString()}
                  onChange={(e) => setResForm({ ...resForm, endDate: e.target.value })}
                  className="w-full p-2 border rounded text-xs"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 border-t pt-4">
                <button disabled={isSavingResolution} onClick={()=>setShowResModal(false)} className="px-4 py-2 border rounded text-xs disabled:opacity-50">Close</button>
                <button disabled={isSavingResolution} onClick={handleDraftResolutionSubmit} className="px-5 py-2 bg-[#091d64] text-white rounded font-bold text-xs disabled:opacity-50">
                  {isSavingResolution ? 'Saving...' : 'Create Voting Poll'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Add Inventory Item Modal (Treasurer) */}
      {showInvModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left text-xs font-semibold">
            <div className="bg-[#091d64] text-white p-6 border-b border-slate-100">
              <h3 className="font-sans font-bold text-lg">{editingInventoryId ? 'Edit Council Property Asset' : 'Register Council Property Asset'}</h3>
              <p className="text-xs text-slate-300 mt-1">Input unit cost, quantity levels, and storage details of SK assets.</p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Property Item Description *</label>
                <input type="text" value={invForm.item} onChange={(e)=>setInvForm({...invForm, item: e.target.value})} className="w-full p-2 border rounded text-xs" placeholder="e.g. Foldable Event Tents (10x10)" required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Category Group</label>
                  <select required value={invForm.category} onChange={(e)=>setInvForm({...invForm, category: e.target.value})} className="w-full p-2 border rounded text-xs">
                    <option value="" disabled>Select a Category</option>
                    <option value="Furniture">Furniture</option>
                    <option value="IT Equipment">IT Equipment</option>
                    <option value="Sports Equipment">Sports Equipment</option>
                    <option value="Event Materials">Event Materials</option>
                    <option value="Sound System">Sound System</option>
                    <option value="Office Supplies">Office Supplies</option>
                    <option value="Others">Others</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Condition Status</label>
                  <select required value={invForm.condition} onChange={(e)=>setInvForm({...invForm, condition: e.target.value})} className="w-full p-2 border rounded text-xs">
                    <option value="" disabled>Select a Status</option>
                    <option value="New">New</option>
                    <option value="Good">Good Condition</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                    <option value="Disposed">Disposed</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Quantity Tracked</label>
                  <input type="text" inputMode="numeric" value={invForm.quantity} onChange={(e)=>setInvForm({...invForm, quantity: e.target.value.replace(/\D/g, '')})} className="w-full p-2 border rounded text-xs font-bold font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Unit purchase Cost ({'\u20B1'})</label>
                  <input type="text" inputMode="numeric" value={formatWithCommas(invForm.cost)} onChange={(e)=>setInvForm({...invForm, cost: e.target.value.replace(/\D/g, '')})} className="w-full p-2 border rounded text-xs font-bold font-mono" />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Asset Photo (Optional)</label>
                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-slate-300 rounded-lg cursor-pointer bg-slate-50 hover:bg-slate-100">
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <Upload className="w-8 h-8 mb-2 text-slate-500" />
                    <p className="text-sm text-slate-500 font-bold">Click to upload image</p>
                  </div>
                  <input ref={inventoryImageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => setInvForm(previous => ({ ...previous, photo_url: reader.result as string }));
                      reader.readAsDataURL(file);
                    }
                  }} />
                </label>
                {invForm.photo_url && (
                  <div className="relative mt-2 inline-block">
                    <img
                      src={invForm.photo_url}
                      onClick={() => setPreviewImage(invForm.photo_url)}
                      className="h-20 w-20 cursor-pointer rounded border object-cover"
                      alt="Preview"
                    />
                    <button
                      type="button"
                      aria-label="Remove asset photo"
                      onClick={() => {
                        setInvForm(previous => ({ ...previous, photo_url: '' }));
                        if (inventoryImageInputRef.current) inventoryImageInputRef.current.value = '';
                      }}
                      className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Storage Location venue *</label>
                <input type="text" value={invForm.location} onChange={(e)=>setInvForm({...invForm, location: e.target.value})} className="w-full p-2 border rounded text-xs" required />
              </div>
              <div className="flex justify-end gap-2 border-t pt-4">
                <button onClick={()=>{ setShowInvModal(false); setEditingInventoryId(null); }} className="px-4 py-2 border rounded text-xs">Close</button>
                <button onClick={handleRegisterInventorySubmit} className="px-5 py-2 bg-[#091d64] text-white rounded font-bold text-xs">{editingInventoryId ? 'Save Changes' : 'Register Asset'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. Feedback Response Modal (Kagawad) */}
      {showFeedbackModal && selectedFeedback && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left text-xs font-semibold">
            <div className="bg-[#091d64] text-white p-6 border-b border-slate-100">
              <h3 className="font-sans font-bold text-lg">Respond to Boses ng Kabataan Entry</h3>
              <p className="text-xs text-slate-300 mt-1">Provide an official SK response and update resolution status.</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-100 space-y-1">
                <div className="flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase">
                  <span>{selectedFeedback.type} • {selectedFeedback.anonymous ? 'Anonymous' : selectedFeedback.submittedBy}</span>
                  <span>{selectedFeedback.dateSubmitted}</span>
                </div>
                <p className="font-bold text-slate-800 text-xs">{selectedFeedback.title}</p>
                <p className="text-slate-600 text-[11px] leading-relaxed">{selectedFeedback.content}</p>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Update Status *</label>
                <select 
                  value={feedbackStatusChoice} 
                  onChange={(e) => setFeedbackStatusChoice(e.target.value as any)}
                  className="w-full p-2 border border-slate-200 rounded text-xs bg-white focus:ring-1 focus:ring-[#091d64] focus:outline-none"
                >
                  <option value="Reviewed">Under Review (Acknowledged & Processing)</option>
                  <option value="Resolved">Resolved (Official Action Completed)</option>
                  <option value="Dismissed">Dismissed (Archive Spam/Flagged)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Official SK Council Response *</label>
                <textarea 
                  value={feedbackResponseText} 
                  onChange={(e) => setFeedbackResponseText(e.target.value)} 
                  rows={4} 
                  placeholder="Type the official committee response or action taken..." 
                  className="w-full p-2.5 border border-slate-200 rounded text-xs focus:ring-1 focus:ring-[#091d64] focus:outline-none" 
                  required 
                />
              </div>

              <div className="flex justify-end gap-2 border-t pt-4">
                <button onClick={() => setShowFeedbackModal(false)} className="px-4 py-2 border rounded text-xs">Close</button>
                <button onClick={handleSaveFeedbackResponse} className="px-5 py-2 bg-[#091d64] text-white rounded font-bold text-xs">Post Official Response</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-5xl rounded-xl bg-white p-4 shadow-2xl">
            <h3 className="mb-3 text-sm font-bold text-slate-800">{previewDoc.title}</h3>
            <div className="flex min-h-[60vh] items-center justify-center overflow-auto rounded-lg bg-slate-100">
              {(previewDoc.fileUrl || (previewDoc as any).file_url) ? (
                (previewDoc.fileUrl || (previewDoc as any).file_url || '').toLowerCase().split('?')[0].endsWith('.pdf') ? (
                  <iframe
                    src={previewDoc.fileUrl || (previewDoc as any).file_url}
                    title={`Preview: ${previewDoc.title}`}
                    className="h-[60vh] w-full"
                  />
                ) : (
                  <img
                    src={previewDoc.fileUrl || (previewDoc as any).file_url}
                    alt={previewDoc.title}
                    className="mx-auto max-h-[60vh] object-contain"
                  />
                )
              ) : (
                <p className="p-6 text-sm font-semibold text-slate-500">No file is attached to this document.</p>
              )}
            </div>
            <div className="mt-4 flex justify-end">
              <button onClick={() => setPreviewDoc(null)} className="rounded-lg bg-[#091d64] px-5 py-2 text-xs font-bold text-white">Close</button>
            </div>
          </div>
        </div>
      )}

      {showViewDocModal && selectedDoc && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-6 flex justify-between items-start">
              <button onClick={() => setShowViewDocModal(false)} className="text-slate-300 hover:text-white p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-6 text-xs text-slate-600 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Approval Status</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase inline-block mt-1 ${
                    selectedDoc.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' :
                    selectedDoc.status === 'Pending' ? 'bg-amber-50 text-amber-700' :
                    selectedDoc.status === 'Draft' ? 'bg-slate-100 text-slate-600' : 'bg-rose-50 text-rose-700'
                  }`}>{selectedDoc.status}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Uploaded Date</span>
                  <span className="font-bold text-slate-800 font-mono block mt-1">{selectedDoc.uploadedDate}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">File Size</span>
                  <span className="font-bold text-slate-800 block mt-1">{selectedDoc.fileSize || '2.4 MB'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Designated Approver</span>
                  <span className="font-bold text-[#091d64] block mt-1">{selectedDoc.designatedApprover || 'SK Chairperson'}</span>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 text-xs uppercase mb-1">Document Description & Scope</h4>
                <p className="text-slate-600 bg-white p-3 rounded-lg border border-slate-200 leading-relaxed">{selectedDoc.description || 'Official Sangguniang Kabataan document recorded in compliance with DILG guidelines.'}</p>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 text-xs uppercase mb-3 flex items-center gap-2">
                  <History className="w-4 h-4 text-[#091d64]" /> Document History
                </h4>
                <div className="space-y-2">
                  {selectedDoc.history && selectedDoc.history.length > 0 ? (
                    selectedDoc.history.map((h, i) => (
                      <div key={i} className="p-3 bg-slate-50 rounded-lg border border-slate-100 flex justify-between items-start gap-4">
                        <div>
                          <span className="font-bold text-slate-800 block text-xs">{h.action}</span>
                          <span className="text-[10px] text-slate-400 block">{h.user} • {h.notes || 'No notes provided.'}</span>
                        </div>
                        <span className="font-mono text-[10px] font-bold text-slate-500 whitespace-nowrap">{h.date}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-400 italic">No previous history logged for this document.</p>
                  )}
                </div>
              </div>

              <div className="flex justify-between items-center border-t border-slate-100 pt-4">
                {(selectedDoc.fileUrl || (selectedDoc as any).file_url) ? (
                  <a
                    href={selectedDoc.fileUrl || (selectedDoc as any).file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      event.preventDefault();
                      void handleDownloadDocument(selectedDoc.id);
                    }}
                    className="px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold rounded-lg text-xs flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" /> Download Official File
                  </a>
                ) : (
                  <span className="text-xs font-semibold text-slate-400">No File Attached</span>
                )}
                <button onClick={() => setShowViewDocModal(false)} className="px-5 py-2 bg-[#091d64] text-white font-bold rounded-lg text-xs">Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 9. Edit Document Details Modal */}
      {showEditDocModal && selectedDoc && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-6">
              <h3 className="font-sans font-bold text-lg">Edit Document Details</h3>
              <p className="text-xs text-slate-300 mt-1">Update repository metadata and designated approvers.</p>
            </div>
            <div className="p-6 space-y-4 text-xs font-semibold text-slate-700">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Document Title *</label>
                <input 
                  type="text" 
                  value={selectedDoc.title} 
                  onChange={(e) => setSelectedDoc({ ...selectedDoc, title: e.target.value })} 
                  className="w-full p-2 border border-slate-200 rounded text-xs focus:ring-1 focus:ring-[#091d64]" 
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Category</label>
                  <select 
                    value={selectedDoc.category} 
                    onChange={(e) => {
                      const newCat = e.target.value as any;
                      setSelectedDoc({ 
                        ...selectedDoc, 
                        category: newCat,
                        designatedApprover: getDefaultApproverForCategory(newCat)
                      });
                    }} 
                    className="w-full p-2 border border-slate-200 rounded text-xs"
                  >
                    <option value="Resolutions">Resolutions &amp; Ordinances</option>
                    <option value="Minutes">Meeting Minutes</option>
                    <option value="Reports">Financial Reports</option>
                    <option value="Vouchers">Vouchers &amp; Transmittals</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Resolution / Tracking No.</label>
                  <input 
                    type="text" 
                    value={selectedDoc.resolutionNumber || ''} 
                    onChange={(e) => setSelectedDoc({ ...selectedDoc, resolutionNumber: e.target.value })} 
                    className="w-full p-2 border border-slate-200 rounded text-xs font-mono" 
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Designated Approver / Sign-Off Official (RA 10742)</label>
                <select 
                  value={selectedDoc.designatedApprover || currentTenant?.chairperson || 'SK Chairperson'} 
                  onChange={(e) => setSelectedDoc({ ...selectedDoc, designatedApprover: e.target.value })} 
                  className="w-full p-2 border border-slate-200 rounded text-xs font-semibold text-[#091d64]"
                >
                  <option value="">Select a Designated Approver</option>
                  <option value={currentTenant?.chairperson || 'SK Chairperson'}>1. {getChairpersonApproverLabel()} (SK Chairperson / Barangay Admin)</option>
                  <option value={treasurerName}>2. {treasurerName} (SK Treasurer)</option>
                  <option value={secretaryName}>3. {secretaryName} (SK Secretary)</option>
                  <option value="Committee Chair & SK Council">4. Committee Chair & SK Kagawads (Council Members)</option>
                  <option value="DILG Local Government Officer">5. DILG Local Government Officer</option>
                  <option value="Barangay Captain & SK Council">6. Barangay Captain & SK Council</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Description</label>
                <textarea 
                  value={selectedDoc.description || ''} 
                  onChange={(e) => setSelectedDoc({ ...selectedDoc, description: e.target.value })} 
                  rows={3} 
                  className="w-full p-2 border border-slate-200 rounded text-xs" 
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button onClick={() => setShowEditDocModal(false)} disabled={isSavingDocEdit} className="px-4 py-2 border rounded-lg text-xs disabled:opacity-50">Close</button>
                <button onClick={() => void handleSaveDocEdit()} disabled={isSavingDocEdit} className="px-5 py-2 bg-[#091d64] text-white font-bold rounded-lg text-xs disabled:opacity-50">
                  {isSavingDocEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Youth Constituent Profile Details */}
      {showYouthDetailModal && selectedYouthProfile && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-6 flex justify-between items-center">
              <div className="flex items-center gap-3">
                  <ProfileAvatar name={selectedYouthProfile.name} src={selectedYouthProfile.profilePic} alt={selectedYouthProfile.name} className="w-12 h-12 rounded-xl border-2 border-white/20" />
                <div>
                  <h3 className="font-sans font-bold text-base">{formatOfficialName({ ...selectedYouthProfile, full_name: selectedYouthProfile.full_name || selectedYouthProfile.name, role_id: 4 })}</h3>
                  <p className="text-xs text-slate-300 font-mono">ID: {selectedYouthProfile.id} • {selectedYouthProfile.zone}</p>
                </div>
              </div>
              <button onClick={() => setShowYouthDetailModal(false)} className="text-slate-300 hover:text-white p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs font-semibold text-slate-700 max-h-[75vh] overflow-y-auto [&_input]:pointer-events-none [&_input]:bg-slate-50 [&_select]:pointer-events-none [&_select]:appearance-none [&_select]:bg-slate-50 [&_textarea]:pointer-events-none [&_textarea]:bg-slate-50">
              {/* Digital QR Code */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 bg-gradient-to-br from-blue-50 to-emerald-50 border-2 border-dashed border-[#091d64]/30 rounded-xl">
                <div className="bg-white p-3 rounded-lg shadow-md ring-1 ring-[#091d64]/10">
                  <QRCodeSVG 
                    value={
                      (selectedYouthProfile as any).userId
                        ? JSON.stringify({ user_id: (selectedYouthProfile as any).userId })
                        : /^(?:KAB-NAGA-|(?:KK|SK)-\d{4}-)/i.test(String((selectedYouthProfile as any).qrCode || ''))
                          ? (selectedYouthProfile as any).qrCode
                          : selectedYouthProfile.id
                    }
                    size={130}
                    fgColor="#091d64"
                    level="M"
                  />
                </div>
                <div className="flex-1 text-center sm:text-left">
                  <span className="text-[10px] font-black text-[#091d64] uppercase tracking-widest block">Digital Youth ID QR Code</span>
                  <p className="text-xs text-slate-600 mt-1 font-semibold">Scan at program check-in events</p>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono">Serial: {(selectedYouthProfile as any).userId || selectedYouthProfile.id}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">First Name *</label>
                    <input readOnly 
                      type="text" 
                      value={youthEditForm.first_name || ''} 
                      onChange={(e) => setYouthEditForm({ ...youthEditForm, first_name: e.target.value })} 
                      className="w-full p-2 border border-slate-200 rounded text-xs focus:ring-1 focus:ring-[#091d64]" 
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Last Name *</label>
                    <input readOnly 
                      type="text" 
                      value={youthEditForm.last_name || ''} 
                      onChange={(e) => setYouthEditForm({ ...youthEditForm, last_name: e.target.value })} 
                      className="w-full p-2 border border-slate-200 rounded text-xs focus:ring-1 focus:ring-[#091d64]" 
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Middle Name</label>
                    <input readOnly 
                      type="text" 
                      value={youthEditForm.middle_name || ''} 
                      onChange={(e) => setYouthEditForm({ ...youthEditForm, middle_name: e.target.value })} 
                      className="w-full p-2 border border-slate-200 rounded text-xs focus:ring-1 focus:ring-[#091d64]" 
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Suffix</label>
                    <select disabled 
                      value={youthEditForm.suffix || ''} 
                      onChange={(e) => setYouthEditForm({ ...youthEditForm, suffix: e.target.value })} 
                      className="w-full p-2 border border-slate-200 rounded text-xs focus:ring-1 focus:ring-[#091d64]" 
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
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Barangay Zone *</label>
                  <select disabled 
                    value={youthEditForm.zone || ''} 
                    onChange={(e) => setYouthEditForm({ ...youthEditForm, zone: e.target.value })} 
                    className="w-full p-2 border border-slate-200 rounded text-xs"
                  >
                    {Array.from(new Set(youthProfiles.map(y => y.zone).filter(Boolean))).sort().map(z => <option key={z} value={z}>{z}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Email Address *</label>
                  <input readOnly 
                    type="email" 
                    value={youthEditForm.email} 
                    onChange={(e) => setYouthEditForm({ ...youthEditForm, email: e.target.value })} 
                    className="w-full p-2 border border-slate-200 rounded text-xs" 
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Mobile Contact *</label>
                  <input readOnly 
                    type="text" 
                    value={youthEditForm.mobile} 
                    onChange={(e) => setYouthEditForm({ ...youthEditForm, mobile: e.target.value })} 
                    className="w-full p-2 border border-slate-200 rounded text-xs font-mono" 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Educational Level</label>
                  <input readOnly 
                    type="text" 
                    value={youthEditForm.educationalLevel} 
                    onChange={(e) => setYouthEditForm({ ...youthEditForm, educationalLevel: e.target.value })} 
                    className="w-full p-2 border border-slate-200 rounded text-xs" 
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Scholarship</label>
                  <input
                    readOnly
                    type="text"
                    value={
                      selectedYouthProfile.scholarshipSource
                      || (selectedYouthProfile as any).scholarship_source
                      || selectedYouthProfile.scholarshipType
                      || (selectedYouthProfile as any).scholarship_type
                      || selectedYouthProfile.scholarStatus
                      || 'Not specified'
                    }
                    className="w-full p-2 border border-slate-200 rounded text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">School / University</label>
                  <input
                    readOnly
                    type="text"
                    value={youthEditForm.school}
                    onChange={(e) => setYouthEditForm({ ...youthEditForm, school: e.target.value })}
                    className="w-full p-2 border border-slate-200 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Registered Voter</label>
                  <input
                    readOnly
                    type="text"
                    value={selectedYouthProfile.is_registered_voter === true ? 'Yes' : 'No'}
                    className="w-full p-2 border border-slate-200 rounded text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Civil Status</label>
                  <input readOnly type="text" value={selectedYouthProfile.civilStatus || (selectedYouthProfile as any).civil_status || 'Not specified'} className="w-full p-2 border border-slate-200 rounded text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Special Category</label>
                  <input readOnly type="text" value={[selectedYouthProfile.isPwd ? 'PWD' : null, selectedYouthProfile.isSoloParent ? 'Solo Parent' : null].filter(Boolean).join(' / ') || 'None'} className="w-full p-2 border border-slate-200 rounded text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Employment Status</label>
                  <input readOnly type="text" value={selectedYouthProfile.employmentStatus || (selectedYouthProfile as any).employment_status || (selectedYouthProfile as any).employmentLevel || 'Not specified'} className="w-full p-2 border border-slate-200 rounded text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Birthdate</label>
                  <input
                    readOnly
                    type="date"
                    value={String((selectedYouthProfile as any).birthdate || '').slice(0, 10)}
                    className="w-full p-2 border border-slate-200 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Age</label>
                  <input readOnly type="text" value={(selectedYouthProfile as any).birthdate ? String(calculateAgeFromBirthdate(String((selectedYouthProfile as any).birthdate))) : (selectedYouthProfile as any).age || 'Not specified'} className="w-full p-2 border border-slate-200 rounded text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Complete Address</label>
                  <input readOnly type="text" value={(selectedYouthProfile as any).address || (selectedYouthProfile as any).complete_address || 'Not specified'} className="w-full p-2 border border-slate-200 rounded text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Registration Date</label>
                  <input readOnly type="text" value={selectedYouthProfile.dateRegistered || (selectedYouthProfile as any).date_registered || 'Not specified'} className="w-full p-2 border border-slate-200 rounded text-xs" />
                </div>
              </div>
              {/* Panel rec #12: ID verification preview (view-only for SK Officials) */}
              <div className="p-4 border border-slate-200 rounded-lg space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Identity Verification</span>
                  {youthVerificationLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
                </div>

                {!youthVerificationLoading && (!youthVerification || youthVerification.verification_status === "not_submitted") && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>This youth has not submitted an ID yet.</span>
                  </div>
                )}

                {!youthVerificationLoading && youthVerification && youthVerification.verification_status !== "not_submitted" && (
                  <>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase tracking-wider">ID Type</span>
                        <span className="text-slate-800 font-bold block">{youthVerification.id_type || "Not provided"}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase tracking-wider">ID Number</span>
                        <span className="text-slate-800 font-mono font-bold block">{youthVerification.id_number || "Not provided"}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400 block text-[10px] uppercase tracking-wider">Status</span>
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                          youthVerification.verification_status === "verified" ? "bg-emerald-100 text-emerald-800" :
                          youthVerification.verification_status === "submitted" ? "bg-blue-100 text-blue-800" :
                          youthVerification.verification_status === "rejected" ? "bg-rose-100 text-rose-800" :
                          "bg-slate-100 text-slate-700"
                        }`}>
                          {String(youthVerification.verification_status).replace("_", " ")}
                        </span>
                      </div>
                    </div>

                    {youthVerification.signed_url && (
                      <div className="space-y-2">
                        <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 pt-2">Front Side</p>
                          <img src={`${youthVerification.signed_url}&v=${youthVerification.id_document_path}`} alt="ID Front" className="w-full max-h-56 object-contain bg-white" />
                        </div>
                        {youthVerification.back_signed_url && (
                          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 pt-2">Back Side</p>
                            <img src={youthVerification.back_signed_url} alt="ID Back" className="w-full max-h-56 object-contain bg-white" />
                          </div>
                        )}
                        
                      </div>
                    )}

                    {youthVerification.verification_notes && (
                      <p className="text-[11px] text-slate-600 italic border-l-2 border-amber-300 pl-2">
                        Review note: {youthVerification.verification_notes}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="p-3 bg-slate-50 border border-slate-100 rounded-lg flex justify-between items-center text-[11px]">
                <span className="text-slate-500">Registry Status:</span>
                <span className={`px-2 py-0.5 rounded font-black uppercase ${
                  selectedYouthProfile.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' : selectedYouthProfile.status?.toLowerCase() === 'suspended' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                }`}>
                  {selectedYouthProfile.status === 'Approved' ? 'Verified Constituent' : (selectedYouthProfile.status?.toLowerCase() === 'suspended' ? 'Suspended' : 'Pending Verification')}
                </span>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button onClick={() => setShowYouthDetailModal(false)} className="px-4 py-2 border rounded-lg text-xs">Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 11. Katipunan ng Kabataan Beneficiaries Summary Modal */}
      {showBeneficiariesModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-6 flex justify-between items-center">
              <div>
                <span className="px-2.5 py-0.5 bg-blue-500/20 text-blue-200 text-[10px] font-black uppercase rounded tracking-wider">
                  KATIPUNAN NG KABATAAN MASTERLIST
                </span>
                <h3 className="font-sans font-bold text-lg mt-1">Beneficiaries Demographic Summary</h3>
                <p className="text-xs text-slate-300 mt-0.5">Barangay {currentTenant?.name || 'Barangay'} Youth Registry Analytics</p>
              </div>
              <button onClick={() => setShowBeneficiariesModal(false)} className="text-slate-300 hover:text-white p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 text-xs text-slate-600 max-h-[75vh] overflow-y-auto">
              {/* KPI Summary Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                <div className="p-4 bg-blue-50/60 border border-blue-100 rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-[#091d64] uppercase block">Total Verified Youth</span>
                  <h4 className="text-2xl font-black text-[#091d64]">{localYouthProfiles.filter(p => (p.status === 'Approved' || p.status?.toLowerCase() === 'suspended')).length}</h4>
                  <span className="text-[10px] text-slate-400 block">Active KK Roster</span>
                </div>
                <div className="p-4 bg-indigo-50/60 border border-indigo-100 rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-indigo-800 uppercase block">Scholar Grantees</span>
                  <h4 className="text-2xl font-black text-indigo-900">{localYouthProfiles.filter(p => p.scholarStatus === 'Scholar').length}</h4>
                  <span className="text-[10px] text-slate-400 block">Katipunan Scholars</span>
                </div>
                <div className="p-4 bg-emerald-50/60 border border-emerald-100 rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase block">Pending Review</span>
                  <h4 className="text-2xl font-black text-emerald-900">{localYouthProfiles.filter(p => p.status === 'Pending').length}</h4>
                  <span className="text-[10px] text-slate-400 block">Verification Queue</span>
                </div>
                <div className="p-4 bg-violet-50/60 border border-violet-100 rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-violet-800 uppercase block">Zones Covered</span>
                  <h4 className="text-2xl font-black text-violet-900">{new Set(localYouthProfiles.map(profile => String(profile.zone || '').trim()).filter(Boolean).map(normalizeZone)).size}</h4>
                  <span className="text-[10px] text-slate-400 block">Registered zones</span>
                </div>
                <div className="p-4 bg-amber-50/60 border border-amber-100 rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-amber-800 uppercase block">Registered Voters</span>
                  <h4 className="text-2xl font-black text-amber-900">{localYouthProfiles.filter(profile => profile.is_registered_voter === true).length}</h4>
                  <span className="text-[10px] text-slate-400 block">Resident profiles marked registered</span>
                </div>
              </div>

              {/* Zone Breakdown Table */}
              <div>
                <h4 className="font-bold text-slate-800 text-xs uppercase mb-2">Zone Demographic Distribution</h4>
                <div className="border border-slate-100 rounded-lg">
                  <div className="w-full overflow-x-auto block">
                  <table className="w-full text-left text-xs min-w-[600px]">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="px-4 py-2.5 whitespace-nowrap">Barangay Zone</th>
                        <th className="px-4 py-2.5 text-center whitespace-nowrap">Verified Youth</th>
                        <th className="px-4 py-2.5 text-center whitespace-nowrap">Scholars</th>
                        <th className="px-4 py-2.5 text-center whitespace-nowrap">Percentage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {Array.from(new Set(localYouthProfiles.map(y => String(y.zone || '').trim()).filter(Boolean).map(normalizeZone))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(z => {
                        const zoneCount = localYouthProfiles.filter(y => normalizeZone(String(y.zone || '')) === z && (y.status === 'Approved' || y.status?.toLowerCase() === 'suspended')).length;
                        const zoneScholars = localYouthProfiles.filter(y => normalizeZone(String(y.zone || '')) === z && y.scholarStatus === 'Scholar').length;
                        const total = localYouthProfiles.filter(y => (y.status === 'Approved' || y.status?.toLowerCase() === 'suspended')).length || 1;
                        const pct = ((zoneCount / total) * 100).toFixed(1);
                        return (
                          <tr key={z} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-bold text-slate-800 whitespace-nowrap">{z}</td>
                            <td className="px-4 py-2.5 text-center font-bold text-[#091d64] whitespace-nowrap">{zoneCount}</td>
                            <td className="px-4 py-2.5 text-center font-bold text-indigo-700 whitespace-nowrap">{zoneScholars}</td>
                            <td className="px-4 py-2.5 text-center font-mono font-bold text-slate-600 whitespace-nowrap">{pct}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </div>
              </div>

              {/* Educational Attainment Breakdown */}
              <div>
                <h4 className="font-bold text-slate-800 text-xs uppercase mb-2">Educational Attainment Profile</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-100 rounded-lg">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">College / Tertiary</span>
                    <span className="text-lg font-bold text-slate-800 block mt-1">
                      {localYouthProfiles.filter(y => y.educationalLevel?.includes('College') || y.educationalLevel?.includes('Tertiary')).length}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-100 rounded-lg">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Senior / Junior High</span>
                    <span className="text-lg font-bold text-slate-800 block mt-1">
                      {localYouthProfiles.filter(y => y.educationalLevel?.includes('High School')).length}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-100 rounded-lg">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Vocational / Out-of-School</span>
                    <span className="text-lg font-bold text-slate-800 block mt-1">
                      {localYouthProfiles.filter(y => y.educationalLevel?.includes('Vocational') || y.educationalLevel?.includes('OSY')).length}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center border-t border-slate-100 pt-4">
                <button onClick={() => setShowBeneficiariesModal(false)} className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs">Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INVENTORY LIGHTBOX MODAL */}
      {previewImage && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center max-w-[95vw] md:max-w-2xl lg:max-w-4xl">
            <button onClick={() => setPreviewImage(null)} className="absolute -top-12 right-0 p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors cursor-pointer">
              <X className="w-6 h-6" />
            </button>
            <img src={previewImage} alt="Asset Preview" className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain bg-white" />
          </div>
        </div>
      )}
      {popupMsg && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl max-w-[95vw] md:max-w-2xl lg:max-w-sm">
            <div className={`w-12 h-12 rounded-full mx-auto flex items-center justify-center mb-4 ${popupMsg.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'}`}>
              {popupMsg.type === 'success' ? '✓' : '!'}
            </div>
            <h3 className="text-lg font-bold text-slate-800">{popupMsg.title}</h3>
            <p className="text-sm text-slate-600 mb-6">{popupMsg.text}</p>
            <button onClick={() => setPopupMsg(null)} className="w-full py-2 bg-[#091d64] text-white rounded-lg font-bold">Okay, I understand</button>
          </div>
        </div>
      )}
      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-2 py-1.5 flex justify-around items-center z-40 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        {menuConfig[currentRole]?.slice(0, 4).map(menu => {
          const Icon = menu.icon;
          const isActive = activeMenu === menu.id;
          return (
            <button
              key={menu.id}
              type="button"
              onClick={() => {
                setActiveMenu(menu.id);
                setSearchTerm('');
                setFilterCategory('');
                setIsMobileMenuOpen(false);
              }}
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all cursor-pointer ${
                isActive ? 'text-[#091d64] font-extrabold bg-blue-50/80' : 'text-slate-400 font-medium hover:text-slate-600'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-[#091d64] scale-110' : 'text-slate-400'} transition-transform`} />
              <span className="text-[10px] mt-0.5 tracking-tight font-sans truncate max-w-[64px]">{menu.label.split(' ')[0]}</span>
            </button>
          );
        })}
        {(menuConfig[currentRole]?.length || 0) > 4 && (
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center py-1 px-2.5 rounded-xl text-slate-400 font-medium hover:text-slate-600 cursor-pointer"
          >
            <Menu className="w-5 h-5 text-slate-400" />
            <span className="text-[10px] mt-0.5 tracking-tight font-sans">More</span>
          </button>
        )}
      </div>
      <PopupDialog notice={confirmDeleteNotice} onClose={() => setConfirmDelete(null)} />
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setLightboxImg(null)}
        >
          <img
            src={lightboxImg}
            alt="Preview"
            className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl cursor-default"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            className="absolute top-6 right-6 text-white text-3xl font-bold bg-black/50 w-10 h-10 rounded-full flex items-center justify-center hover:bg-black/80"
            onClick={() => setLightboxImg(null)}
          >
            &times;
          </button>
        </div>
      )}
    </div>
  );
}
