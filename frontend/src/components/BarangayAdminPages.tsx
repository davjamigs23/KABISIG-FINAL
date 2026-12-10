import { formatCurrencyInput } from '../lib/utils';
import { formatOfficialName } from '../lib/officialFormatting';
import { formatBirthdate, formatPhilippineDate, formatPhilippineDateTime, getPhilippineDateString } from '../lib/dateUtils';
import { generateBudgetUtilizationReport } from '../lib/pdfReports';
import ProfileSettings from './ProfileSettings';
import RestrictedUsersPanel from './RestrictedUsersPanel';
import RestrictedUsers from './RestrictedUsers';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid } from 'recharts';
import { FolderClosed } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { createClient } from '@supabase/supabase-js';
import { 
  Building2, 
  Users, 
  Calendar, 
  DollarSign, 
  Check, 
  X, 
  Search, 
  Filter, 
  Eye, 
  Plus, 
  FileText, 
  Award, 
  TrendingUp, 
  MapPin, 
  User, 
  Phone, 
  Mail, 
  BookOpen, 
  ShieldAlert,
  Shield,
  Download,
  CalendarCheck,
  TrendingDown,
  LayoutDashboard,
  LogOut,
  Menu,
  ChevronDown,
  ClipboardList,
  Package,
  Coins,
  Folder,
  BarChart3,
  Megaphone,
  Settings as SettingsIcon,
  MoreVertical,
  Clock,
  Briefcase,
  AlertTriangle,
  History,
  CheckCircle2,
  Lock,
  Upload,
  Upload as UploadIcon,
  FileCheck,
  XCircle,
  Facebook,
  Pencil,
  Printer,
  FileSpreadsheet,
  Sparkles,
  Layers,
  HelpCircle,
  TrendingUpIcon,
  Trash2
, AlertCircle, Loader2, ShieldCheck, AlertOctagon, Info } from 'lucide-react';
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
import { AnnouncementRecord, BarangayTenant, Program, YouthProfile, DocumentRecord, ExpenseRecord, SystemAuditLog } from '../types';
import ProfileAvatar from './ProfileAvatar';
import { 
  classifyDemographics, 
  calculateEngagementScore, 
  recommendPrograms, 
  detectLowEngagement, 
  detectScheduleConflicts, 
  getBudgetAnalytics, 
  monitorBudgets, 
  getComplianceIssues, 
  analyzeFeedbackSentiment,
  type EngagementAnalytics
} from '../lib/intelligence';
import { KabisigLogo } from './PublicPages';
import { UserMenu } from './UserMenu';
import NotificationMenu, { NotificationMenuItem } from './NotificationMenu';
import { DEFAULT_BARANGAY_LOGOS } from '../data';
import kabisigApi from '../lib/api';
import { openPrintableReport } from '../lib/reportGenerator';
import PopupDialog, { PopupMessage } from './PopupDialog';
import { useTenantFinancialRealtime } from '../hooks/useTenantFinancialRealtime';
import AuditLogAccordion from './AuditLogAccordion';
import { getYouthSectorDisplay } from '../lib/youthSectorOptions';

// Distinct calendar colors per program — deterministic hash so colors are consistent across reloads
const CALENDAR_COLORS: string[] = [
  'bg-blue-600 hover:bg-blue-700',
  'bg-emerald-600 hover:bg-emerald-700',
  'bg-amber-500 hover:bg-amber-600',
  'bg-rose-600 hover:bg-rose-700',
  'bg-indigo-600 hover:bg-indigo-700',
  'bg-purple-600 hover:bg-purple-700',
  'bg-teal-600 hover:bg-teal-700',
  'bg-orange-600 hover:bg-orange-700',
];
function getProgramCalendarColor(key: string): string {
  const s = String(key || '');
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash) + s.charCodeAt(i);
    hash = hash | 0;
  }
  const idx = Math.abs(hash) % CALENDAR_COLORS.length;
  return CALENDAR_COLORS[idx] || 'bg-blue-600 hover:bg-blue-700';
}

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

function createEmptyProgramForm() {
  return {
    title: '',
    description: '',
    category: '' as Program['category'],
    startDate: '',
    endDate: '',
    location: '',
    maxParticipants: 0,
    budgetAllocation: null as number | null,
    aipReference: '',
    status: 'Upcoming' as 'Draft' | 'Published' | 'Upcoming' | 'Ongoing' | 'Completed',
  };
}

function createAnnouncementStorageClient(accessToken: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Announcement image upload requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to be configured.');
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export interface BarangayAdminPagesProps {
  currentBarangay: BarangayTenant;
  currentUser?: any;
  notifications?: any[];
  programs: Program[];
  youthProfiles: YouthProfile[];
  youthProfilesLoading: boolean;
  youthProfilesError: string | null;
  onRetryYouthProfiles: () => void;
  documents: DocumentRecord[];
  auditLogs?: SystemAuditLog[];
  registrations?: any[];
  feedback?: any[];
  expenses?: any[];
  resolutions?: any[];
  onApproveYouth: (id: string) => void;
  onRejectYouth: (id: string, reason: string) => void;
  onBulkReviewYouth: (ids: string[], action: 'approve' | 'reject', reason?: string) => Promise<void>;
  onApproveDocument: (id: string, notes: string) => Promise<DocumentRecord>;
  onRejectDocument: (id: string, notes: string) => Promise<DocumentRecord>;
  onAddExpense: (expense: ExpenseRecord) => Promise<void>;
  onAddDocument: (document: DocumentRecord) => void;
  onCreateProgram: (newProg: Program) => Promise<boolean>;
  onUpdateProgram: (program: Program) => Promise<boolean>;
  onDeleteProgram: (programId: string) => Promise<boolean>;
  onAnnouncementsChanged?: (announcements: AnnouncementRecord[]) => void;
  onRefreshPrograms?: () => Promise<void>;
  onRefreshExpenses?: () => Promise<void>;
  onTotalBudgetSaved?: (allocatedBudget: number, fiscalYear: number) => void;
  onLogout: () => void;
}

export default function BarangayAdminPages({
  currentBarangay,
  currentUser,
  notifications = [],
  programs = [],
  youthProfiles = [],
  youthProfilesLoading = false,
  youthProfilesError = null,
  onRetryYouthProfiles,
  documents = [],
  auditLogs = [],
  registrations = [],
  feedback = [],
  expenses = [],
  resolutions = [],
  onApproveYouth,
  onRejectYouth,
  onBulkReviewYouth,
  onApproveDocument,
  onRejectDocument,
  onAddExpense,
  onAddDocument,
  onCreateProgram,
  onUpdateProgram,
  onDeleteProgram,
  onAnnouncementsChanged,
  onRefreshPrograms,
  onRefreshExpenses,
  onTotalBudgetSaved,
  onLogout
}: BarangayAdminPagesProps) {
  const [popupMsg, setPopupMsg] = useState<{ title: string; text: string; type: 'success' | 'error' } | null>(null);
  const [selectedYouthIds, setSelectedYouthIds] = useState<Set<string>>(new Set());
  const [isBulkReviewingYouth, setIsBulkReviewingYouth] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState<PopupMessage | null>(null);
  const [pubmatFile, setPubmatFile] = useState<File | null>(null);
  const programImageInputRef = useRef<HTMLInputElement | null>(null);
  const [activeMenu, setActiveMenu] = useState<
    'dashboard' | 'youth' | 'programs' | 'budget' | 'documents' | 'reports' | 'announcements' | 'audit' | 'calendar' | 'facebook_sync' | 'settings' | 'profile'
   | 'profile' | 'inventory' | 'restrictions'>('dashboard');
  const getAlertDestination = (code: string): 'budget' | 'documents' | 'youth' | 'dashboard' => {
    const c = (code || '').toUpperCase();
    if (c.includes('DOCUMENT') || c.includes('LIQUIDATION') || c.includes('COMPLIANCE') || c.includes('REPORT')) return 'documents';
    if (c.includes('BUDGET') || c.includes('DEFICIT') || c.includes('OVER') || c.includes('ALLOCAT')) return 'budget';
    if (c.includes('DOC')) return 'documents';
    if (c.includes('YOUTH') || c.includes('APPROVAL') || c.includes('REGISTRATION') || c.includes('ENGAGEMENT')) return 'youth';
    return 'dashboard';
  };
  const navigateFromAlert = (code: string) => {
    const alertCode = code.toUpperCase();
    if (['COMPLIANCE', 'DOCUMENT', 'LIQUIDATION', 'REPORT'].some(keyword => alertCode.includes(keyword))) {
      setActiveMenu('reports');
      setReportSubTab('compliance');
      return;
    }
    setActiveMenu(getAlertDestination(code));
  };
  const [inventory, setInventory] = useState<any[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [engagementAnalytics, setEngagementAnalytics] = useState<EngagementAnalytics | null>(null);
  useEffect(() => {
    let isMounted = true;
    setEngagementAnalytics(null);

    const refreshEngagementAnalytics = async () => {
      if (!currentBarangay?.id) {
        return;
      }

      try {
        const analytics = await kabisigApi.getBarangayAnalytics(currentBarangay.id);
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
      }
    };

    refreshEngagementAnalytics();
    const intervalId = window.setInterval(refreshEngagementAnalytics, 30000);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [currentBarangay?.id]);
  useEffect(() => {
    if (activeMenu !== 'budget') return;
    let isMounted = true;
    const refreshInventory = () => {
      kabisigApi.getInventory()
        .then((rows: any[]) => {
          if (isMounted) setInventory(Array.isArray(rows) ? rows : []);
        })
        .catch((error: unknown) => {
          console.error('Failed to refresh the Barangay inventory:', error);
        });
    };
    refreshInventory();
    const intervalId = window.setInterval(refreshInventory, 30000);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [activeMenu]);

  const [searchTerm, setSearchTerm] = useState('');
  const [auditSearchTerm, setAuditSearchTerm] = useState('');
  const [auditDateFilter, setAuditDateFilter] = useState('');
  const [reportSubTab, setReportSubTab] = useState<'executive'|'attendance'|'accomplishments'|'beneficiaries'|'demographics'|'financial'|'compliance'>('attendance');
  const [showClosedPolls, setShowClosedPolls] = useState(false);
  const barangayLogo = currentBarangay?.logo_url || currentBarangay?.logo || DEFAULT_BARANGAY_LOGOS[currentBarangay?.name || ''] || '/images/default-barangay.png';
  const filteredAuditLogs = useMemo(() => {
    const searchValue = auditSearchTerm.trim().toLowerCase();
    const dateFormatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return auditLogs.filter(log => {
      const searchableText = `${log.user} ${log.action} ${log.timestamp}`.toLowerCase();
      const matchesSearch = !searchValue || searchableText.includes(searchValue);
      if (!matchesSearch) return false;
      if (!auditDateFilter) return true;
      const timestamp = new Date(log.timestamp);
      return !Number.isNaN(timestamp.getTime()) && dateFormatter.format(timestamp) === auditDateFilter;
    });
  }, [auditDateFilter, auditLogs, auditSearchTerm]);
  const closedPolls = (resolutions || []).filter((resolution: any) =>
    String(resolution.status || '').toLowerCase() === 'closed'
    || Boolean(resolution.end_date && new Date(resolution.end_date).getTime() < Date.now())
  );
  const openPolls = (resolutions || []).filter((resolution: any) => !closedPolls.includes(resolution));

  const generatePDFReport = (title: string = 'COA Financial Performance Report') => {
    try {
      openPrintableReport(
        title,
        'Barangay SK Financial Summary',
        ['Category', 'Allocated', 'Spent', 'Remaining'],
        (budgetAllocations || []).map(b => [
          b.category || 'General',
          `\u20B1${(Number(b.allocated_amount || 0) || 0).toLocaleString()}`,
          `\u20B1${(Number(b.spent_amount || 0) || 0).toLocaleString()}`,
          `\u20B1${(Number(b.remaining_amount || 0) || 0).toLocaleString()}`
        ]),
        {
          barangay: currentBarangay?.name,
          preparedByUser: {
            ...currentUser,
            full_name: currentUser?.full_name || 'SK Chairperson',
            role_id: currentUser?.role_id ?? 2,
            official_role: currentUser?.official_role || currentUser?.position || 'SK Chairperson',
            sex: currentUser?.sex || currentUser?.resident_profile?.sex,
          },
          preparedByTitle: 'SK Chairperson',
          approvedByUser: {
            full_name: federationPresidentName || 'SK Federation President',
            role_id: 1,
          },
          approvedByTitle: 'SK Federation President'
        }
      );
    } catch (e) {
      console.error(e);
      setPopupMsg({ title: 'Export Failed', text: 'Failed to export PDF', type: 'error' });
    }
};

  const [filterStatus, setFilterStatus] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showFacebookGuide, setShowFacebookGuide] = useState(false);

  // Document repository & digital approval states
  const [docSearchTerm, setDocSearchTerm] = useState('');
  const [docCategoryFilter, setDocCategoryFilter] = useState('All');
  const [docStatusFilter, setDocStatusFilter] = useState('All');
  const [inspectDoc, setInspectDoc] = useState<DocumentRecord | null>(null);
  const [showUploadDocModal, setShowUploadDocModal] = useState(false);
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [isUploadingDocument, setIsUploadingDocument] = useState(false);
  const [documentUploadError, setDocumentUploadError] = useState('');
  const [showApproveDocModal, setShowApproveDocModal] = useState(false);
  const [selectedDocForApprove, setSelectedDocForApprove] = useState<DocumentRecord | null>(null);
  const [approvalDecision, setApprovalDecision] = useState<'Approved' | 'Rejected'>('Approved');
  const [approvalNotes, setApprovalNotes] = useState('');
  const [isReviewingDocument, setIsReviewingDocument] = useState(false);
  const [documentReviewError, setDocumentReviewError] = useState('');
  const [newDocForm, setNewDocForm] = useState<{
    title: string;
    category: DocumentRecord['category'];
    resolutionNumber: string;
    description: string;
    fileSize: string;
    designatedApprover: string;
  }>({
    title: '',
    category: 'Resolutions',
    resolutionNumber: '',
    description: '',
    fileSize: '1.4 MB',
    designatedApprover: 'Hon. SK Chairperson'
  });

  const [auditLogRoleFilter, setAuditLogRoleFilter] = useState<'All' | 'Treasurer' | 'Secretary'>('All');

  // Reports states
  const [reportCategoryFilter, setReportCategoryFilter] = useState<'All' | 'Demographic' | 'Accomplishment' | 'Attendance' | 'Beneficiary' | 'Financial' | 'Feedback'>('All');
  const [reportSearchQuery, setReportSearchQuery] = useState('');
  const [federationPresidentName, setFederationPresidentName] = useState('');

  useEffect(() => {
    let isMounted = true;
    kabisigApi.getFederationPresident()
      .then(result => {
        if (!result.success) throw new Error(result.message || 'Unable to load the SK Federation President name.');
        if (isMounted && result.data?.full_name) setFederationPresidentName(result.data.full_name);
      })
      .catch(error => {
        console.error('Failed to retrieve SK Federation President name:', error);
      });
    return () => { isMounted = false; };
  }, []);


  const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);

  const openDynamicPrintPDF = (
    title: string,
    subtitle: string,
    refCode: string,
    headers: string[],
    rowsHTML: string,
    summaryStatsHTML: string,
    targetWindow?: Window
  ) => {
    const printWindow = targetWindow || window.open('', '_blank');
    if (!printWindow) {
      setPopupMsg({ title: 'Pop-up Blocked', text: 'Please allow popups for this website to export the PDF report.', type: 'error' });
      return;
    }
    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${escapeHtml(title)} - Barangay ${escapeHtml(currentBarangay?.name || 'Barangay')}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800;900&display=swap');
          body { font-family: 'Poppins', ui-sans-serif, system-ui, sans-serif; color: #0f172a; margin: 0; padding: 40px; background: #ffffff; }
          .header { text-align: center; border-bottom: 3px solid #091d64; padding-bottom: 20px; margin-bottom: 25px; }
          .header .republic { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 1.5px; margin: 0; }
          .header .city { font-size: 13px; font-weight: 700; color: #1e293b; margin: 2px 0; }
          .header h2 { font-size: 22px; font-weight: 800; color: #091d64; margin: 6px 0 4px 0; letter-spacing: -0.5px; }
          .header .meta { font-size: 11px; color: #475569; font-weight: 600; margin: 0; }
          .stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 25px; }
          .stat-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px; }
          .stat-label { font-size: 9px; font-weight: 800; color: #64748b; text-transform: uppercase; }
          .stat-value { font-size: 18px; font-weight: 800; color: #091d64; margin-top: 2px; }
          .section-title { font-size: 12px; font-weight: 800; color: #091d64; background: #eff6ff; padding: 8px 12px; border-left: 4px solid #091d64; margin: 20px 0 12px 0; text-transform: uppercase; }
          table { width: 100%; max-width: 100%; table-layout: fixed; word-wrap: break-word; border-collapse: collapse; margin-bottom: 25px; font-size: 11px; }
          th { background: #091d64; color: #ffffff; font-weight: 700; text-align: left; padding: 9px 10px; border: 1px solid #091d64; text-transform: uppercase; font-size: 10px; }
          td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; color: #334155; }
          tr:nth-child(even) { background-color: #f8fafc; }
          .text-right { text-align: right; }
          .text-center { text-align: center; }
          .badge { display: inline-block; padding: 2px 7px; font-size: 9px; font-weight: 800; border-radius: 4px; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; text-transform: uppercase; }
          .badge-blue { background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; }
          .badge-amber { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
          .footer { margin-top: 45px; display: flex; justify-content: space-between; width: 100%; gap: 12px; align-items: flex-end; font-size: 11px; color: #475569; page-break-inside: avoid; }
          .sign-box { width: 42%; text-align: center; min-width: 0; }
          .sign-line { border-bottom: 1.5px solid #091d64; margin-bottom: 6px; padding-top: 35px; }
          .sign-title { font-weight: 800; color: #091d64; font-size: 11px; }
          .sign-role { font-size: 10px; color: #64748b; font-weight: 600; }
          .print-button { position: fixed; top: 16px; right: 16px; padding: 10px 16px; border: 0; border-radius: 8px; background: #091d64; color: white; font-weight: 700; cursor: pointer; }
          @media print {
            body { padding: 15px; font-size: 12px; }
            table { width: 100%; max-width: 100%; table-layout: fixed; word-wrap: break-word; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid; break-inside: avoid; }
            .print-button { display: none; }
          }
        </style>
      </head>
      <body>
        <button class="print-button" onclick="window.print()">Print</button>
        <div class="header">
          <p class="republic">Republic of the Philippines &bull; Province of Camarines Sur &bull; City of Naga</p>
          <p class="city">SANGGUNIANG KABATAAN EXECUTIVE COUNCIL &bull; BARANGAY ${escapeHtml(currentBarangay?.name?.toUpperCase() || 'BARANGAY')}</p>
          <h2>${escapeHtml(title)}</h2>
          <p class="meta">${escapeHtml(subtitle)}</p>
          <p class="meta">Statutory Document Ref: <strong>${escapeHtml(refCode)}</strong> &bull; Generated: ${formatPhilippineDate(new Date())} &bull; DILG RA 10742 Compliant System Record</p>
        </div>

        ${summaryStatsHTML}

        <div class="section-title">Official Registry Ledger & Audit Schedule</div>
        <table>
          <thead>
            <tr>
              ${headers.map(header => `<th>${escapeHtml(header)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rowsHTML}
          </tbody>
        </table>

        <div class="footer">
          <div class="sign-box">
            <div class="sign-line"><strong>            ${escapeHtml(formatOfficialName({
              ...currentUser,
              full_name: currentUser?.full_name || currentBarangay?.chairperson || 'SK Chairperson',
              role_id: currentUser?.role_id ?? 2,
              official_role: currentUser?.official_role || currentUser?.position || 'SK Chairperson',
            }))}</strong></div>
            <div class="sign-title">Prepared by · SK Chairperson</div>
          </div>
          <div class="sign-box">
            <div class="sign-line"><strong>            ${escapeHtml(formatOfficialName({
              full_name: federationPresidentName || 'SK Federation President',
              role_id: 1,
            }))}</strong></div>
            <div class="sign-title">Approved by · SK Federation President</div>
          </div>
        </div>

      </body>
      </html>
    `;
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const handleExportMasterPDF = async () => {
    const activeReportTab = reportSubTab;
    let printWindow: Window | null = null;
    if (activeReportTab === 'attendance') {
      printWindow = window.open('', '_blank');
      if (!printWindow) {
        setPopupMsg({ title: 'Pop-up Blocked', text: 'Please allow popups for this website to export the PDF report.', type: 'error' });
        return;
      }
    }

    let title: string;
    let headers: string[];
    let records: unknown[][];
    let totalAmount = 0;

    switch (activeReportTab) {
      case 'attendance':
        title = 'Program Attendance Log';
        headers = ['Program', 'Participant', 'Zone', 'Check-in Time', 'Status'];
        try {
          const attendanceByProgram = await Promise.all(programs.map(async program => {
            const attendance = await kabisigApi.getProgramAttendance(program.id);
            if (!Array.isArray(attendance)) {
              throw new Error(`Attendance records for ${program.title} could not be loaded.`);
            }
            return attendance.map(record => {
              const user = Array.isArray(record.users) ? record.users[0] : record.users;
              const profile = youthProfiles.find(youth =>
                youth.userId === record.user_id || youth.id === record.user_id
              );
              return [
                program.title,
                user?.full_name || profile?.name || 'Youth Constituent',
                profile?.zone || record.zone || 'Not Specified',
                record.checked_in_at ? formatPhilippineDateTime(record.checked_in_at) : '—',
                'Present',
              ];
            });
          }));
          records = attendanceByProgram.flat();
        } catch (error) {
          printWindow?.close();
          setPopupMsg({
            title: 'Attendance Export Failed',
            text: error instanceof Error ? error.message : 'Attendance records could not be loaded.',
            type: 'error',
          });
          return;
        }
        break;
      case 'accomplishments': {
        title = 'Program Accomplishment Report';
        headers = ['Program', 'Category', 'Status', 'Actual Attendance', 'Actual Expenses'];
        try {
          const attendanceByProgram = await Promise.all(programs.map(async program => {
            const attendance = await kabisigApi.getProgramAttendance(program.id);
            if (!Array.isArray(attendance)) {
              throw new Error(`Attendance records for ${program.title} could not be loaded.`);
            }
            return attendance;
          }));
          const attendanceRecords = attendanceByProgram.flat();
          records = programs.map(program => {
            const actualAttendance = attendanceRecords.filter(record => record.program_id === program.id).length;
            const programExpenses = expenses.filter(expense => {
              const linkedExpense = expense as ExpenseRecord & { program_id?: string; gross_amount?: number };
              return expense.programId === program.id || linkedExpense.program_id === program.id;
            });
            const spent = programExpenses.reduce((sum, expense) => sum + (Number(expense.netAmount) || 0), 0);
            totalAmount += spent;
            return [program.title, program.category, program.status, actualAttendance, `\u20B1${Number(spent || 0).toLocaleString()}`];
          });
        } catch (error) {
          setPopupMsg({
            title: 'Accomplishment Export Failed',
            text: error instanceof Error ? error.message : 'Attendance records could not be loaded.',
            type: 'error',
          });
          return;
        }
        break;
      }
      case 'beneficiaries':
        title = 'Youth Beneficiary Registry';
        headers = ['Name', 'Zone', 'Status'];
        records = youthProfiles.map(youth => [youth.name, youth.zone || 'Not Specified', youth.status]);
        break;
      case 'demographics': {
        title = 'Youth Demographic Summary';
        headers = ['Category', 'Breakdown'];
        const counts = new Map<string, Map<string, number>>();
        const addCount = (demographicCategory: string, specificGroup: string) => {
          const group = specificGroup || 'Not Specified';
          const categoryCounts = counts.get(demographicCategory) || new Map<string, number>();
          categoryCounts.set(group, (categoryCounts.get(group) || 0) + 1);
          counts.set(demographicCategory, categoryCounts);
        };
        youthProfiles.forEach(youth => {
          const age = Number(youth.age);
          const ageGroup = youth.is_age_out ? 'Age Out'
            : age >= 15 && age <= 17 ? '15-17'
            : age >= 18 && age <= 21 ? '18-21'
              : age >= 22 && age <= 25 ? '22-25'
                : age >= 26 && age <= 30 ? '26-30'
                  : 'Not Specified';
          addCount('Sex', youth.sex);
          addCount('Age', ageGroup);
          addCount('Education', youth.educationalLevel || youth.education || '');
          addCount('Employment', youth.employmentStatus || youth.employment || '');
          const scholarStatus = String(youth.scholarStatus || (youth.isScholar ? 'Scholar' : '')).trim().toLowerCase();
          addCount(
            'Scholar Status',
            ['scholar', 'yes'].includes(scholarStatus)
              ? 'Scholar'
              : ['non-scholar', 'no'].includes(scholarStatus)
                ? 'Not Scholar'
                : ''
          );
          addCount(
            'Youth Sector',
            getYouthSectorDisplay(
              youth.youthSector ?? (youth as YouthProfile & { youth_sector?: string }).youth_sector,
              youth.employmentStatus || youth.employment || (youth as YouthProfile & { employment_status?: string }).employment_status
            )
          );
        });
        records = Array.from(counts.entries()).map(([category, groups]) => [
          category,
          Array.from(groups.entries()).map(([group, count]) => `${group} (${count})`).join(', '),
        ]);
        break;
      }
      case 'financial':
        title = 'Program Financial Utilization Report';
        headers = ['Program', 'Allocated', 'Actual Expenses', 'Balance'];
        records = programs.map(program => {
          const programExpenses = expenses.filter(expense => {
            const linkedExpense = expense as ExpenseRecord & { program_id?: string; gross_amount?: number };
            return expense.programId === program.id || linkedExpense.program_id === program.id;
          });
          const spent = programExpenses.reduce((sum, expense) => sum + (Number(expense.netAmount) || 0), 0);
          const allocated = Number(program.budgetAllocation) || 0;
          totalAmount += spent;
          return [program.title, `\u20B1${Number(allocated || 0).toLocaleString()}`, `\u20B1${Number(spent || 0).toLocaleString()}`, `\u20B1${Number(allocated - spent || 0).toLocaleString()}`];
        });
        break;
      case 'compliance': {
        title = 'Compliance Documents Report';
        headers = ['Document', 'Category', 'Status'];
        const complianceDocuments = documents.filter(document =>
          /compliance|resolution|minutes|report|budget|voucher|liquidation/i.test(`${document.category} ${document.title}`)
        );
        records = complianceDocuments.map(document => [document.title, document.category, document.status]);
        break;
      }
      case 'executive':
      default:
        title = 'Executive Governance Summary';
        headers = ['Program', 'Category', 'Status', 'Registrations', 'Allocated'];
        records = programs.map(program => {
          const allocated = Number(program.budgetAllocation) || 0;
          totalAmount += allocated;
          return [program.title, program.category, program.status, program.registeredCount, `\u20B1${Number(allocated || 0).toLocaleString()}`];
        });
    }

    const rowsHTML = records.length
      ? records.map(record => `<tr>${record.map(value => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${headers.length}" class="text-center">No records found.</td></tr>`;
    const summaryStatsHTML = `
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-label">Report Records</div><div class="stat-value">${Number(records.length || 0).toLocaleString()}</div></div>
        <div class="stat-box"><div class="stat-label">Barangay</div><div class="stat-value">${escapeHtml(currentBarangay?.name || 'Not specified')}</div></div>
        ${totalAmount > 0 ? `<div class="stat-box"><div class="stat-label">Total Amount</div><div class="stat-value">\u20B1${Number(totalAmount || 0).toLocaleString()}</div></div>` : ''}
      </div>
    `;
    openDynamicPrintPDF(
      title,
      `${title} for Barangay ${currentBarangay?.name || 'Barangay'} — ${formatPhilippineDate(new Date())}`,
      `SK-${activeReportTab.toUpperCase()}-${new Date().getFullYear()}`,
      headers,
      rowsHTML,
      summaryStatsHTML,
      printWindow || undefined,
    );
  };

  const [inspectProfile, setInspectProfile] = useState<YouthProfile | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [historyYouth, setHistoryYouth] = useState<YouthProfile | null>(null);
  const [youthHistory, setYouthHistory] = useState<{ registrations: any[]; attendance: any[]; feedback: any[] } | null>(null);
  const [youthHistoryLoading, setYouthHistoryLoading] = useState(false);
  const [youthHistoryError, setYouthHistoryError] = useState('');

  const openYouthHistory = async (youth: YouthProfile) => {
    setHistoryYouth(youth);
    setYouthHistory(null);
    setYouthHistoryError('');
    setYouthHistoryLoading(true);
    try {
      if (!youth.userId) throw new Error('The youth account identifier is unavailable.');
      const result = await kabisigApi.getYouthEngagementHistory(youth.userId);
      if (!result.success || !result.data) throw new Error(result.message || 'Engagement history could not be loaded.');
      setYouthHistory(result.data);
    } catch (error) {
      setYouthHistoryError(error instanceof Error ? error.message : 'Engagement history could not be loaded.');
    } finally {
      setYouthHistoryLoading(false);
    }
  };

  // Panel rec #12: ID verification preview state
  const [youthVerification, setYouthVerification] = useState<any>(null);
  const [youthVerificationLoading, setYouthVerificationLoading] = useState(false);


  useEffect(() => {
    if (!inspectProfile) {
      setYouthVerification(null);
      return;
    }
    let cancelled = false;
    setYouthVerificationLoading(true);
    kabisigApi.getUserVerification((inspectProfile as any).user_id || inspectProfile.userId || inspectProfile.id).then((res) => {
      if (!cancelled && res.success) {
        setYouthVerification(res.data || {
          id_type: null,
          id_number: null,
          id_document_path: null,
          has_document: false,
          verification_status: 'not_submitted',
        });
      }
    }).catch(() => {
      if (!cancelled) setYouthVerification(null);
    }).finally(() => {
      if (!cancelled) setYouthVerificationLoading(false);
    });
    return () => { cancelled = true; };
  }, [inspectProfile]);
  const [showRejectField, setShowRejectField] = useState(false);

  const [showCreateProgDrawer, setShowCreateProgDrawer] = useState(false);
  const [progListFilter, setProgListFilter] = useState<'List' | 'Calendar'>('List');
  const [programStatusFilter, setProgramStatusFilter] = useState<'All' | 'Active' | 'Completed'>('All');
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [viewingProgram, setViewingProgram] = useState<Program | null>(null);
  const [modalRegistrations, setModalRegistrations] = useState<any[]>([]);
  const [modalAttendance, setModalAttendance] = useState<any[]>([]);
  const [loadingModalRegs, setLoadingModalRegs] = useState(false);

  useEffect(() => {
    if (!viewingProgram?.id) {
      setModalRegistrations([]);
      setModalAttendance([]);
      return;
    }
    let cancelled = false;
    setModalRegistrations([]);
    setModalAttendance([]);
    setLoadingModalRegs(true);
    Promise.all([
      kabisigApi.getProgramRegistrations(viewingProgram.id),
      kabisigApi.getProgramAttendance(viewingProgram.id),
    ])
      .then(([rows, attendance]) => {
        if (!cancelled) {
          setModalRegistrations(rows || []);
          setModalAttendance(attendance || []);
        }
      })
      .catch((err) => {
        console.warn("Failed to fetch modal program participants or attendance:", err);
        if (!cancelled) {
          setModalRegistrations([]);
          setModalAttendance([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingModalRegs(false);
      });
    return () => { cancelled = true; };
  }, [viewingProgram?.id]);
  const [newProgForm, setNewProgForm] = useState(createEmptyProgramForm);
  const [pubmatPreviewUrl, setPubmatPreviewUrl] = useState<string | null>(null);
  const resetProgramForm = () => {
    setNewProgForm(createEmptyProgramForm());
    setPubmatFile(null);
    setLightboxImg(null);
    if (programImageInputRef.current) programImageInputRef.current.value = '';
  };
  const closeProgramEditor = () => {
    resetProgramForm();
    setEditingProgram(null);
    setShowCreateProgDrawer(false);
  };
  useEffect(() => {
    if (!pubmatFile) {
      setPubmatPreviewUrl(null);
      return;
    }
    const previewUrl = URL.createObjectURL(pubmatFile);
    setPubmatPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [pubmatFile]);

  const [budgetYear, setBudgetYear] = useState(String(currentBarangay?.active_fiscal_year || new Date().getFullYear()));
  const [availableYears, setAvailableYears] = useState<number[]>([new Date().getFullYear()]);
  const [budgetProgramFilter, setBudgetProgramFilter] = useState('All Programs');
  const [expandedBudgetProgramId, setExpandedBudgetProgramId] = useState<string | null>(null);
  const [budgetAllocations, setBudgetAllocations] = useState<any[]>([]);
  const [showRecordExpense, setShowRecordExpense] = useState(false);
  const [showSetTotal, setShowSetTotal] = useState(false);
  const [totalForm, setTotalForm] = useState({ amount: '', fiscalYear: String(new Date().getFullYear()) });
  const [totalFormError, setTotalFormError] = useState('');
  const [isSavingTotal, setIsSavingTotal] = useState(false);
  const [savedTotalBudget, setSavedTotalBudget] = useState<{ amount: number; fiscalYear: string } | null>(null);
  const [totalBudgetNotice, setTotalBudgetNotice] = useState('');
  const [showSetBudget, setShowSetBudget] = useState(false);
  const [budgetForm, setBudgetForm] = useState({ category: '', allocatedAmount: '', description: '', fiscalYear: String(new Date().getFullYear()) });
  const [budgetFormError, setBudgetFormError] = useState('');
  const [isSavingBudget, setIsSavingBudget] = useState(false);
  const [budgetNotice, setBudgetNotice] = useState('');
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    amount: '',
    budgetId: '',
    programId: '',
    expenseDate: getPhilippineDateString(),
    taxType: 'Exempt' as 'VAT' | 'Non-VAT' | 'Exempt',
  });
  const [expenseFormError, setExpenseFormError] = useState('');
  const [isSavingExpense, setIsSavingExpense] = useState(false);

  const [localDocs, setLocalDocs] = useState<DocumentRecord[]>(documents);

  // Keep localDocs in sync with the parent `documents` prop when it changes
  // (initial mount happens before App.tsx finishes loading /api/documents).
  useEffect(() => {
    setLocalDocs(documents);
  }, [documents]);
  useEffect(() => {
    let isMounted = true;
    setBudgetAllocations([]);
    void kabisigApi.getBudgets(currentBarangay?.id, Number(budgetYear)).then(allocations => {
      if (!isMounted) return;
      setBudgetAllocations(allocations);
      setExpenseForm(previous => ({
        ...previous,
        budgetId: allocations.some(allocation => allocation.id === previous.budgetId)
          ? previous.budgetId
          : allocations[0]?.id || '',
      }));
    });
    return () => {
      isMounted = false;
    };
  }, [currentBarangay?.id, budgetYear]);

  useTenantFinancialRealtime(currentBarangay?.id, () => {
    void onRefreshPrograms?.();
    void onRefreshExpenses?.();
    if (currentBarangay?.id) {
      void kabisigApi.getBudgets(currentBarangay.id, Number(budgetYear))
        .then(setBudgetAllocations)
        .catch(error => console.error('Failed to refresh budget allocations after a realtime update:', error));
    }
  });

  // Fetch all available years for the dropdown
  useEffect(() => {
    if (!currentBarangay?.id) return;
    kabisigApi.getBudgets(currentBarangay.id).then((budgets) => {
      const years = budgets.map((b: any) => Number(b.fiscal_year));
      const active = Number(currentBarangay.active_fiscal_year || new Date().getFullYear());
      const current = Number(new Date().getFullYear());
      setAvailableYears(prev => Array.from(new Set([...prev, ...years, active, current].filter(y => !isNaN(y)))).sort((a, b) => b - a));
    }).catch(console.error);
  }, [currentBarangay?.id, currentBarangay?.active_fiscal_year]);

  const handleRecordExpense = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setExpenseFormError('');
    const amount = Number(expenseForm.amount);
    const budget = budgetAllocations.find(allocation => allocation.id === expenseForm.budgetId);
    if (!expenseForm.title.trim() || !budget || !Number.isFinite(amount) || amount <= 0) {
      setExpenseFormError('Enter an expense title, amount, and budget category.');
      return;
    }
    if (amount > Number(budget.remaining_amount || 0)) {
      setExpenseFormError(`This amount exceeds the category balance of \u20B1${Number(budget.remaining_amount || 0).toLocaleString()}.`);
      return;
    }

    const selectedProgram = programs.find(program => program.id === expenseForm.programId);
    setIsSavingExpense(true);
    try {
      await onAddExpense({
        id: `expense-${Date.now()}`,
        programId: expenseForm.programId,
        budgetId: expenseForm.budgetId,
        programTitle: selectedProgram?.title || expenseForm.title.trim(),
        amount,
        supplier: expenseForm.title.trim(),
        category: 'Others',
        taxType: expenseForm.taxType,
        status: 'Approved',
        date: expenseForm.expenseDate,
        dateLogged: expenseForm.expenseDate,
        barangayId: currentBarangay.id,
      });
      const refreshedBudgets = await kabisigApi.getBudgets(currentBarangay.id, Number(budgetYear));
      setBudgetAllocations(refreshedBudgets);
      setExpenseForm(previous => ({ ...previous, title: '', amount: '', programId: '' }));
      setShowRecordExpense(false);
    } catch (error: any) {
      setExpenseFormError(error.message || 'The expense could not be recorded.');
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handleReviewDocument = async () => {
    if (!selectedDocForApprove) return;
    if (approvalDecision === 'Rejected' && approvalNotes.trim().length < 5) {
      setDocumentReviewError('Enter at least five characters explaining the rejection.');
      return;
    }

    setIsReviewingDocument(true);
    setDocumentReviewError('');
    try {
      const reviewed = approvalDecision === 'Approved'
        ? await onApproveDocument(selectedDocForApprove.id, approvalNotes.trim())
        : await onRejectDocument(selectedDocForApprove.id, approvalNotes.trim());
      setLocalDocs(previous => previous.map(doc => doc.id === reviewed.id ? reviewed : doc));
      setShowApproveDocModal(false);
      setSelectedDocForApprove(null);
      setApprovalNotes('');
    } catch (error: any) {
      setDocumentReviewError(error.message || 'Document review could not be saved.');
    } finally {
      setIsReviewingDocument(false);
    }
  };

  // Backend already scopes by tenant_id; frontend only needs to confirm the profile belongs here.
  const isMatchBarangay = (profile: YouthProfile) =>
    !currentBarangay?.id || profile.barangayId === currentBarangay.id;
  const isPendingYouthReview = (profile: YouthProfile) => {
    const status = String(profile.status || '').trim().toLowerCase();
    const verificationStatus = String(
      profile.verificationStatus || (profile as YouthProfile & { verification_status?: string }).verification_status || ''
    ).trim().toLowerCase();
    return status !== 'rejected' && (status === 'pending' || verificationStatus === 'pending');
  };

  const getProfileStatusPriority = (profile: YouthProfile) => {
    const status = String(profile.status || '').trim().toLowerCase();
    if (status === 'approved' || status === 'active') return 2;
    if (status === 'pending') return 1;
    return 0;
  };
  const getProfileUpdatedAt = (profile: YouthProfile) => {
    const rawTimestamp = profile.updatedAt
      || (profile as YouthProfile & { updated_at?: string }).updated_at
      || profile.dateRegistered;
    const timestamp = Date.parse(rawTimestamp || '');
    return Number.isNaN(timestamp) ? 0 : timestamp;
  };
  const uniqueYouthProfiles = Array.from(youthProfiles.reduce((profiles, profile) => {
    const normalizedName = String(profile.full_name || profile.name || '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ');
    const key = normalizedName || profile.userId || profile.id;
    const existing = profiles.get(key);
    const isBetterRecord = !existing
      || getProfileStatusPriority(profile) > getProfileStatusPriority(existing)
      || (
        getProfileStatusPriority(profile) === getProfileStatusPriority(existing)
        && getProfileUpdatedAt(profile) > getProfileUpdatedAt(existing)
      );
    if (isBetterRecord) profiles.set(key, profile);
    return profiles;
  }, new Map<string, YouthProfile>()).values());
  const pendingRegistrations = uniqueYouthProfiles.filter(profile => isPendingYouthReview(profile) && isMatchBarangay(profile));
  const filteredProfiles = uniqueYouthProfiles.filter(profile => {
    const matchesBarangay = isMatchBarangay(profile);
    const matchesSearch = profile.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      profile.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(profile.zone || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === 'All'
      ? true
      : filterStatus === 'Pending'
        ? isPendingYouthReview(profile)
        : profile.status === filterStatus;
    return matchesBarangay && matchesSearch && matchesStatus;
  });
  const hasPendingApprovalStatus = (profile: YouthProfile) => {
    const status = String(profile.status || '').trim().toLowerCase();
    const verificationStatus = String(
      profile.verificationStatus || (profile as YouthProfile & { verification_status?: string }).verification_status || ''
    ).trim().toLowerCase();
    return status === 'pending' || verificationStatus === 'pending';
  };
  const sortedProfiles = [...filteredProfiles].sort(
    (a, b) => Number(hasPendingApprovalStatus(b)) - Number(hasPendingApprovalStatus(a))
  );
  const selectableYouthProfiles = filteredProfiles.filter(profile =>
    isPendingYouthReview(profile) && Boolean(profile.userId)
  );
  const selectedPendingYouthIds = pendingRegistrations
    .filter(profile => Boolean(profile.userId))
    .map(profile => profile.userId!)
    .filter(userId => selectedYouthIds.has(userId));
  const allVisiblePendingYouthSelected = selectableYouthProfiles.length > 0
    && selectableYouthProfiles.every(profile => selectedYouthIds.has(profile.userId!));

  const handleBulkYouthReview = async (action: 'approve' | 'reject') => {
    const userIds = selectedPendingYouthIds;
    if (!userIds.length || isBulkReviewingYouth) return;
    const reason = action === 'reject'
      ? window.prompt('Reason for rejecting the selected applications:', 'Application did not meet verification requirements.')
      : undefined;
    if (action === 'reject' && reason === null) return;

    setIsBulkReviewingYouth(true);
    try {
      await onBulkReviewYouth(userIds, action, reason?.trim() || undefined);
      setSelectedYouthIds(previous => {
        const next = new Set(previous);
        userIds.forEach(userId => next.delete(userId));
        return next;
      });
      setPopupMsg({
        title: action === 'approve' ? 'Applications Approved' : 'Applications Rejected',
        text: `${userIds.length} youth application${userIds.length === 1 ? '' : 's'} ${action === 'approve' ? 'approved' : 'rejected'}.`,
        type: 'success',
      });
    } catch (error: any) {
      setPopupMsg({
        title: 'Bulk Review Failed',
        text: error?.message || 'The selected applications could not be reviewed.',
        type: 'error',
      });
    } finally {
      setIsBulkReviewingYouth(false);
    }
  };

  // Beneficiary Distribution Audit — count all registrations for outreach and financial programs for assistance review.
  const youthProgramCounts = uniqueYouthProfiles.map(youth => {
    const youthIds = new Set([youth.id, youth.userId].filter(Boolean).map(String));
    const registeredProgramIds = new Set<string>();
    const assistanceProgramIds = new Set<string>();

    registrations.forEach((registration: any) => {
      const registrationStatus = String(registration.status || '').trim().toLowerCase();
      if (registrationStatus === 'rejected' || registrationStatus === 'cancelled') return;

      const registrationYouthIds = [registration.participantId, registration.participant_id, registration.userId, registration.user_id]
        .filter(Boolean)
        .map(String);
      if (!registrationYouthIds.some(id => youthIds.has(id))) return;

      const programId = String(registration.programId || registration.program_id || '');
      if (!programId) return;
      registeredProgramIds.add(programId);

      const program = programs.find(item => String(item.id) === programId);
      if (!program) return;
      const category = String(program.category || '').trim().toLowerCase();
      const offersAssistance = category.includes('education & scholarship')
        || category.includes('financial assistance')
        || Number(program.budgetAllocation || (program as Program & { budget_allocation?: number }).budget_allocation || 0) > 0;
      if (offersAssistance) assistanceProgramIds.add(programId);
    });

    return {
      ...youth,
      programCount: registeredProgramIds.size,
      assistanceProgramCount: assistanceProgramIds.size,
    };
  });
  const underservedYouth = youthProgramCounts.filter(y =>
    y.programCount === 0
    && ['approved', 'active'].includes(String(y.status || '').trim().toLowerCase())
    && isMatchBarangay(y)
  );
  const overBenefitedYouth = youthProgramCounts
    .filter(y => y.assistanceProgramCount >= 3)
    .sort((a, b) => b.assistanceProgramCount - a.assistanceProgramCount);

  const localProfiles = youthProfiles.filter(p => isMatchBarangay(p));
  // ===== Fiscal Year Filtered Arrays (PATCH 205) =====
  const _filterPrograms = (programs || []).filter((p: any) => {
    const _d = p.startDate || p.start_date || p.created_at;
    if (!_d) return false;
    return new Date(_d).getFullYear() === Number(budgetYear);
  });
  const _filterExpenses = (expenses || []).filter((e: any) => {
    const _d = e.expense_date || e.created_at || e.date;
    if (!_d) return false;
    return new Date(_d).getFullYear() === Number(budgetYear);
  });
  const _filterYouth = (localProfiles || youthProfiles || []).filter((y: any) => {
    const _d = y.created_at || y.createdAt || y.registered_at;
    if (!_d) return true;
    return new Date(_d).getFullYear() === Number(budgetYear);
  });
  const _filterDocs = (documents || localDocs || []).filter((d: any) => {
    const _d = d.created_at || d.createdAt;
    if (!_d) return true;
    return new Date(_d).getFullYear() === Number(budgetYear);
  });
  const _filterRegs = (registrations || []).filter((r: any) => {
    const _d = r.created_at || r.registered_at || r.registeredAt;
    if (!_d) return true;
    return new Date(_d).getFullYear() === Number(budgetYear);
  });
  // ===== End Filtered Arrays =====

  const savedTotalBudgetForYear = savedTotalBudget?.fiscalYear === budgetYear ? savedTotalBudget.amount : undefined;
  const generalFundBudget = budgetAllocations.find((budget: any) =>
    String(budget.category || '').trim().toLowerCase() === 'general youth development fund'
  );
  const selectedYearIsActive = Number(currentBarangay.active_fiscal_year) === Number(budgetYear);
  const selectedYearBudget = selectedYearIsActive
    ? Number(currentBarangay.allocated_budget ?? currentBarangay.allocatedBudget ?? 0)
    : savedTotalBudgetForYear ?? (Number(generalFundBudget?.allocated_amount) || 0);
  const selectedYearSpent = _filterExpenses.reduce((sum, expense: any) =>
    sum + Number(expense.gross_amount ?? expense.amount ?? 0), 0
  );
  const programAllocatedBudgetForYear = budgetAllocations
    .filter((budget: any) => {
      const category = String(budget.category || '').trim().toLowerCase();
      return category !== 'general youth development fund' && !['heha', 'aaaa'].includes(category);
    })
    .reduce(
    (sum: number, budget: any) => sum + (Number(budget.allocated_amount) || 0),
    0
  );
  const budgetAnalytics = getBudgetAnalytics(programAllocatedBudgetForYear, _filterPrograms, _filterExpenses);
  const budgetAlerts = currentBarangay
    ? monitorBudgets(
      { ...currentBarangay, totalBudget: selectedYearBudget, spentBudget: selectedYearSpent },
      _filterPrograms,
      _filterExpenses
    )
    : [];
  const budgetAlertSignature = budgetAlerts
    .map(alert => `${alert.code}:${alert.level}:${alert.message}`)
    .join('|');
  const complianceIssues = getComplianceIssues('SK Chairperson', _filterYouth, _filterPrograms, _filterDocs, _filterExpenses);
  const dashboardAlerts = [
    ...budgetAlerts,
    ...complianceIssues.map(issue => ({
      code: issue.code,
      message: issue.message,
      level: issue.level === 'Urgent' ? 'Critical' as const : issue.level,
    })),
  ];
  const systemInsights = useMemo(() => {
    const approvedProfiles = youthProfiles.filter(profile =>
      profile.status === 'Approved'
      && (!currentBarangay?.id || profile.barangayId === currentBarangay.id)
    );
    const profilesWithRegistrations = approvedProfiles.map(profile => {
      const profileIds = new Set(
        [profile.id, profile.userId].filter((id): id is string => Boolean(id))
      );
      const profileRegistrations = registrations
        .filter((registration: any) => [
          registration.participantId,
          registration.participant_id,
          registration.userId,
          registration.user_id,
        ].some(id => typeof id === 'string' && profileIds.has(id)))
        .map((registration: any) => ({ ...registration, participantId: profile.id }));

      return { profile, profileRegistrations };
    });
    const activePrograms = programs.filter(program => program.status !== 'Completed');
    const scheduleConflicts = activePrograms.flatMap((program, index) =>
      detectScheduleConflicts(
        {
          title: program.title,
          startDate: program.startDate,
          endDate: program.endDate,
          location: program.location,
        },
        activePrograms.slice(index + 1)
      )
    );
    const activeProgramCount = engagementAnalytics?.active_program_count || 0;
    const attendanceByUser = new Map(
      (engagementAnalytics?.youth_scores || []).map(metric => [metric.user_id, metric.attendance_count])
    );
    const recommendations = profilesWithRegistrations
      .flatMap(({ profile, profileRegistrations }) => {
        const attendanceCount = attendanceByUser.get(profile.userId || profile.id);
        const engagementScore = activeProgramCount > 0 && attendanceCount !== undefined
          ? calculateEngagementScore(attendanceCount, activeProgramCount).score
          : undefined;
        return recommendPrograms(profile, programs, profileRegistrations, engagementScore);
      })
      .sort((a, b) => b.relevanceScore - a.relevanceScore);
    const engagementScores = profilesWithRegistrations.flatMap(({ profile }) => {
      const attendanceCount = attendanceByUser.get(profile.userId || profile.id);
      return engagementAnalytics && activeProgramCount > 0 && attendanceCount !== undefined
        ? [calculateEngagementScore(attendanceCount, activeProgramCount).score]
        : [];
    });
    const averageEngagementScore = engagementScores.length > 0
      ? Math.round(engagementScores.reduce((total, score) => total + score, 0) / engagementScores.length)
      : null;

    return {
      scheduleConflicts,
      topRecommendation: recommendations[0] || null,
      averageEngagementScore,
    };
  }, [currentBarangay?.id, youthProfiles, registrations, programs, feedback, resolutions, engagementAnalytics]);
  const lowEngagementItems = engagementAnalytics
    ? detectLowEngagement(_filterYouth, engagementAnalytics.youth_scores, engagementAnalytics.active_program_count)
    : [];
  const complianceIssueSignature = complianceIssues
    .map(issue => `${issue.code}:${issue.level}:${issue.message}`)
    .join('|');

  useEffect(() => {
    if (!currentBarangay?.id || !currentUser?.id || !kabisigApi.getToken() || complianceIssues.length === 0) return;

    const persistIssues = async () => {
      const results = await Promise.all(
        complianceIssues.map(issue => kabisigApi.persistComplianceIssue({
          report_type: issue.code,
          fiscal_year: new Date().getFullYear(),
          status: 'pending',
          notes: `${issue.message} Recommended action: ${issue.action}`,
        }))
      );

      const failed = results.find(result => !result.success);
      if (failed) {
        const message = failed.message || 'Failed to persist one or more compliance issues.';
        if (message.includes("Could not find the table 'public.compliance_monitoring'")) {
          console.warn('Compliance persistence is unavailable until migration 002 is applied in Supabase.');
        } else {
          console.error(message);
        }
      }
    };

    void persistIssues();
  }, [complianceIssueSignature, currentBarangay?.id, currentUser?.id]);

  useEffect(() => {
    if (!currentBarangay?.id || !currentUser?.id || !kabisigApi.getToken() || budgetAlerts.length === 0) return;

    const persistAlerts = async () => {
      const results = await Promise.all(
        budgetAlerts.map(alert => kabisigApi.persistBudgetAlert({
          alert_code: alert.code,
          level: alert.level,
          message: alert.message,
          link: `/budget?alert=${encodeURIComponent(alert.code)}`,
        }))
      );

      const failed = results.find(result => !result.success);
      if (failed) {
        const message = failed.message || 'Failed to persist one or more budget alerts.';
        if (message.includes("Could not find the table 'public.notifications'")) {
          console.warn('Budget-alert persistence is unavailable until migration 002 is applied in Supabase.');
        } else {
          console.error(message);
        }
      }
    };

    void persistAlerts();
  }, [budgetAlertSignature, currentBarangay?.id, currentUser?.id]);

  const [announcementsList, setAnnouncementsList] = useState<any[]>([]);
  const [announcementError, setAnnouncementError] = useState('');
  const [programNotice, setProgramNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isLoadingAnnouncements, setIsLoadingAnnouncements] = useState(false);

  const [annTitle, setAnnTitle] = useState('');
  const [annWhat, setAnnWhat] = useState('');
  const [annWhere, setAnnWhere] = useState('');
  const [annWhen, setAnnWhen] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annHashtags, setAnnHashtags] = useState('');
  const [announcementImages, setAnnouncementImages] = useState<Array<{ file: File | null; preview: string; path: string }>>([]);
  const [selectedAnnouncementFileNames, setSelectedAnnouncementFileNames] = useState<string[]>([]);
  const [annImageUploading, setAnnImageUploading] = useState(false);
  const annImageUploadRequestRef = useRef(0);
  useEffect(() => {
    if (activeMenu !== 'announcements') {
      setAnnouncementImages([]);
      setSelectedAnnouncementFileNames([]);
      setAnnImageUploading(false);
    }
    return () => {
      if (activeMenu === 'announcements') {
        annImageUploadRequestRef.current += 1;
      }
    };
  }, [activeMenu]);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(null);
  const [mutatingAnnouncementId, setMutatingAnnouncementId] = useState<string | null>(null);
  const [annPostToFb, setAnnPostToFb] = useState(false);
  const [announcementSuccess, setAnnouncementSuccess] = useState('');
  const [isSubmittingAnnouncement, setIsSubmittingAnnouncement] = useState(false);
  const [facebookPosts, setFacebookPosts] = useState<Record<string, { post_id: string; post_url: string; posted_at: string }>>({});
  const [facebookIntegration, setFacebookIntegration] = useState<{
    id: string;
    page_id: string;
    page_name: string;
    is_active: boolean;
    last_verified_at: string | null;
  } | null>(null);
  const [facebookPageId, setFacebookPageId] = useState('');
  const [facebookPageToken, setFacebookPageToken] = useState('');
  const [facebookIntegrationLoading, setFacebookIntegrationLoading] = useState(false);
  const [facebookIntegrationSaving, setFacebookIntegrationSaving] = useState(false);
  const [facebookIntegrationTesting, setFacebookIntegrationTesting] = useState(false);
  const [facebookIntegrationError, setFacebookIntegrationError] = useState('');
  const [facebookIntegrationNotice, setFacebookIntegrationNotice] = useState('');
  const [facebookTestPageName, setFacebookTestPageName] = useState('');

  const refreshFacebookIntegration = async () => {
    if (!currentBarangay?.id || !kabisigApi.getToken()) return;
    setFacebookIntegrationLoading(true);
    setFacebookIntegrationError('');
    try {
      const result = await kabisigApi.getFacebookIntegration();
      if (!result.success) throw new Error(result.message || 'Facebook integration could not be loaded.');
      const connection = result.data?.is_active ? result.data : null;
      setFacebookIntegration(connection);
      setFacebookPageId(connection?.page_id || '');
    } catch (error) {
      setFacebookIntegrationError(error instanceof Error ? error.message : 'Facebook integration could not be loaded.');
    } finally {
      setFacebookIntegrationLoading(false);
    }
  };

  useEffect(() => {
    void refreshFacebookIntegration();
  }, [currentBarangay?.id, currentUser?.id]);

  const handleTestFacebookIntegration = async () => {
    setFacebookIntegrationError('');
    setFacebookIntegrationNotice('');
    setFacebookTestPageName('');
    if (!facebookPageId.trim() || !facebookPageToken.trim()) {
      setFacebookIntegrationError('Enter both the Page ID and Page Access Token to test the connection.');
      return;
    }
    setFacebookIntegrationTesting(true);
    try {
      const result = await kabisigApi.testFacebookIntegration(facebookPageId.trim(), facebookPageToken.trim());
      if (!result.success || !result.data) throw new Error(result.message || 'Facebook Page verification failed.');
      setFacebookTestPageName(result.data.page_name);
      setFacebookIntegrationNotice(`Connection verified for "${result.data.page_name}".`);
    } catch (error) {
      setFacebookIntegrationError(error instanceof Error ? error.message : 'Facebook Page verification failed.');
    } finally {
      setFacebookIntegrationTesting(false);
    }
  };

  const handleConnectFacebookIntegration = async () => {
    setFacebookIntegrationError('');
    setFacebookIntegrationNotice('');
    if (!facebookPageId.trim() || !facebookPageToken.trim()) {
      setFacebookIntegrationError('Enter both the Page ID and Page Access Token to connect.');
      return;
    }
    setFacebookIntegrationSaving(true);
    try {
      const result = await kabisigApi.connectFacebookIntegration(facebookPageId.trim(), facebookPageToken.trim());
      if (!result.success || !result.data) throw new Error(result.message || 'Facebook Page could not be connected.');
      setFacebookIntegration(result.data);
      setFacebookPageId(result.data.page_id);
      setFacebookPageToken('');
      setFacebookIntegrationNotice(result.message || `Connected to "${result.data.page_name}".`);
    } catch (error) {
      setFacebookIntegrationError(error instanceof Error ? error.message : 'Facebook Page could not be connected.');
    } finally {
      setFacebookIntegrationSaving(false);
    }
  };

  const handleDisconnectFacebookIntegration = async () => {
    setFacebookIntegrationError('');
    setFacebookIntegrationNotice('');
    setFacebookIntegrationSaving(true);
    try {
      const result = await kabisigApi.disconnectFacebookIntegration();
      if (!result.success) throw new Error(result.message || 'Facebook Page could not be disconnected.');
      setFacebookIntegration(null);
      setFacebookPageId('');
      setFacebookPageToken('');
      setFacebookIntegrationNotice(result.message || 'Facebook Page disconnected.');
    } catch (error) {
      setFacebookIntegrationError(error instanceof Error ? error.message : 'Facebook Page could not be disconnected.');
    } finally {
      setFacebookIntegrationSaving(false);
    }
  };

  const mapAnnouncement = (announcement: any): AnnouncementRecord => ({
    id: announcement.id,
    title: announcement.title,
    content: announcement.content,
    what: announcement.what || '',
    where: announcement.where_text || '',
    when: announcement.event_when || '',
    hashtags: announcement.hashtags || '',
    imageUrl: announcement.image_urls?.[0] || announcement.image_url || '',
    imageUrls: announcement.image_urls?.length ? announcement.image_urls : (announcement.image_url ? [announcement.image_url] : []),
    imagePath: announcement.image_path || '',
    imagePaths: announcement.image_paths?.length ? announcement.image_paths : announcement.image_urls?.length ? announcement.image_urls : (announcement.image_path ? [announcement.image_path] : []),
    author: formatOfficialName(
      announcement.author?.full_name || currentUser?.full_name || 'SK Official',
      announcement.author?.sex || currentUser?.sex,
      announcement.author?.role_id || currentUser?.role_id || 2,
      announcement.author?.position || announcement.author?.official_role || currentUser?.position || 'SK Chairperson'
    ),
    barangay: currentBarangay?.name || 'Barangay',
    datePosted: getPhilippineDateString(announcement.published_at || announcement.created_at || new Date()),
    category: announcement.category === 'Advisory' ? 'Notice' : announcement.category,
    status: announcement.status,
    attachments: [],
    facebookPostUrl: facebookPosts[announcement.id]?.post_url,
    facebookPostId: facebookPosts[announcement.id]?.post_id,
    facebookPostedAt: facebookPosts[announcement.id]?.posted_at,
  });

  const refreshAnnouncements = async () => {
    if (!currentBarangay?.id || !kabisigApi.getToken()) return;
    setIsLoadingAnnouncements(true);
    setAnnouncementError('');
    try {
      const rows = await kabisigApi.getAnnouncements(currentBarangay.id);
      const mapped = rows.map(mapAnnouncement);
      setAnnouncementsList(mapped);
      onAnnouncementsChanged?.(mapped);
    } catch (error: any) {
      const message = error?.message || 'Announcements could not be loaded.';
      setAnnouncementError(message);
    } finally {
      setIsLoadingAnnouncements(false);
    }
  };

  useEffect(() => {
    void refreshAnnouncements();
  }, [currentBarangay?.id]);

  const handleAnnouncementImageSelected = async (files: FileList | null) => {
    if (!files?.length) return;
    const selectedFiles = Array.from(files);
    if (announcementImages.length + selectedFiles.length > 10) {
      setAnnouncementError('An announcement can include up to 10 images.');
      return;
    }
    if (selectedFiles.some(file => {
      const validMime = file.type === 'image/jpeg' || file.type === 'image/png';
      const validExtension = /\.(jpe?g|png)$/i.test(file.name);
      return !validMime || !validExtension || file.size > 3 * 1024 * 1024;
    })) {
      setAnnouncementError('Each image must be a JPG or PNG no larger than 3MB.');
      return;
    }
    const accessToken = kabisigApi.getToken();
    if (!currentBarangay?.id || !accessToken) {
      setAnnouncementError('Sign in again before uploading an announcement image.');
      return;
    }

    const uploadRequestId = ++annImageUploadRequestRef.current;
    setAnnouncementError('');
    setAnnouncementSuccess('');
    setAnnImageUploading(true);
    const storage = createAnnouncementStorageClient(accessToken).storage.from('announcement-pubmats');
    const uploadedImages: Array<{ file: File; preview: string; path: string }> = [];
    try {
      for (const file of selectedFiles) {
        const safeFileName = file.name.split(/[\\/]/).pop()?.replace(/[^A-Za-z0-9._-]/g, '_') || 'announcement-pubmat';
        const path = `${currentBarangay.id}/${crypto.randomUUID()}/${safeFileName}`;
        const { data: upload, error: uploadError } = await storage.upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (uploadError) throw new Error(`Announcement image upload failed: ${uploadError.message}`);
        const { data: signedUrl, error: signedUrlError } = await storage.createSignedUrl(upload.path, 60 * 60);
        if (signedUrlError || !signedUrl?.signedUrl) {
          await storage.remove([upload.path]);
          throw new Error(`Image uploaded, but its signed preview URL could not be created: ${signedUrlError?.message || 'No URL was returned.'}`);
        }
        uploadedImages.push({ file, preview: signedUrl.signedUrl, path: upload.path });
      }
      if (uploadRequestId !== annImageUploadRequestRef.current) {
        await storage.remove(uploadedImages.map(image => image.path));
        return;
      }
      setAnnouncementImages(previous => [...previous, ...uploadedImages]);
      setSelectedAnnouncementFileNames(previous => [...previous, ...uploadedImages.map(image => image.file.name)]);
    } catch (error) {
      if (uploadedImages.length) {
        const { error: cleanupError } = await storage.remove(uploadedImages.map(image => image.path));
        if (cleanupError) console.error('Failed to clean up partially uploaded announcement images:', cleanupError);
      }
      if (uploadRequestId !== annImageUploadRequestRef.current) return;
      setAnnouncementError(error instanceof Error ? error.message : 'Announcement image upload failed.');
    } finally {
      if (uploadRequestId === annImageUploadRequestRef.current) setAnnImageUploading(false);
    }
  };

  const removeAnnouncementImage = async (index: number) => {
    const image = announcementImages[index];
    if (!image) return;
    if (image.file) {
      const accessToken = kabisigApi.getToken();
      if (!accessToken) {
        setAnnouncementError('Sign in again before removing an uploaded announcement image.');
        return;
      }
      const { error } = await createAnnouncementStorageClient(accessToken)
        .storage.from('announcement-pubmats').remove([image.path]);
      if (error) {
        setAnnouncementError(`The uploaded image could not be removed: ${error.message}`);
        return;
      }
      const selectedFileIndex = announcementImages.slice(0, index).filter(item => item.file).length;
      setSelectedAnnouncementFileNames(previous => previous.filter((_, fileIndex) => fileIndex !== selectedFileIndex));
    }
    setAnnouncementImages(previous => previous.filter((_, imageIndex) => imageIndex !== index));
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim() || !annHashtags.trim() || isSubmittingAnnouncement) return;
    setIsSubmittingAnnouncement(true);
    setAnnouncementError('');
    setAnnouncementSuccess('');
    try {
      const payload = {
        title: annTitle.trim(),
        content: annContent.trim(),
        what: annWhat.trim() || null,
        where: annWhere.trim() || null,
        when: annWhen.trim() || null,
        hashtags: annHashtags.trim(),
        category: 'Notice' as const,
        status: editingAnnouncementId
          ? announcementsList.find(item => item.id === editingAnnouncementId)?.status === 'draft' ? 'draft' as const : 'published' as const
          : 'published' as const,
        image_urls: announcementImages.map(image => image.path),
      };
      const result = editingAnnouncementId
        ? await kabisigApi.updateAnnouncement(editingAnnouncementId, payload)
        : await kabisigApi.createAnnouncement(payload);
      if (!result.success || !result.data) {
        const message = result.message || 'Announcement could not be saved.';
        setAnnouncementError(message);
        return;
      }
      const wasEditing = Boolean(editingAnnouncementId);
      setAnnTitle('');
      setAnnWhat('');
      setAnnWhere('');
      setAnnWhen('');
      setAnnContent('');
      setAnnHashtags('');
      setAnnouncementImages([]);
      setSelectedAnnouncementFileNames([]);
      setEditingAnnouncementId(null);
      if (!wasEditing && annPostToFb) {
        const facebookResult = await kabisigApi.publishAnnouncementToFacebook(result.data.id);
        if (!facebookResult.success || !facebookResult.data) {
          const graphError = facebookResult.details?.graph;
          const reason = graphError
            ? `Facebook Graph error (code: ${graphError.code ?? 'unknown'}, type: ${graphError.type || 'unknown'}, message: ${graphError.message || facebookResult.message || 'Unknown Facebook error.'})`
            : facebookResult.message || 'Unknown Facebook error.';
          setAnnouncementError(`Announcement saved to portal, but Facebook publishing failed: ${reason}`);
        } else {
          setFacebookPosts(previous => ({ ...previous, [result.data.id]: facebookResult.data! }));
          setAnnouncementSuccess('Announcement published to portal and Facebook.');
        }
      } else {
        setAnnouncementSuccess(wasEditing ? 'Announcement updated.' : 'Announcement published to the portal.');
      }
      setAnnPostToFb(false);
      await refreshAnnouncements();
    } catch (error: any) {
      setAnnouncementError(error?.message || 'Announcement could not be saved.');
    } finally {
      setIsSubmittingAnnouncement(false);
    }
  };

  const handleEditAnnouncement = (announcement: AnnouncementRecord) => {
    setEditingAnnouncementId(announcement.id);
    setAnnTitle(announcement.title);
    setAnnWhat(announcement.what || '');
    setAnnWhere(announcement.where || '');
    setAnnWhen(announcement.when || '');
    setAnnContent(announcement.content);
    setAnnHashtags(announcement.hashtags || '');
    const imagePaths = announcement.imagePaths || (announcement.imagePath ? [announcement.imagePath] : []);
    const imageUrls = announcement.imageUrls || (announcement.imageUrl ? [announcement.imageUrl] : []);
    setSelectedAnnouncementFileNames([]);
    setAnnouncementImages(imagePaths.map((path, index) => ({
      file: null,
      path,
      preview: imageUrls[index] || '',
    })));
    setAnnouncementError('');
    setAnnouncementSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelAnnouncementEdit = () => {
    setEditingAnnouncementId(null);
    setAnnTitle('');
    setAnnWhat('');
    setAnnWhere('');
    setAnnWhen('');
    setAnnContent('');
    setAnnHashtags('');
    setAnnouncementImages([]);
    setSelectedAnnouncementFileNames([]);
    setAnnouncementError('');
  };

  const performDeleteAnnouncement = async (announcement: AnnouncementRecord) => {
    setMutatingAnnouncementId(announcement.id);
    setAnnouncementError('');
    setAnnouncementSuccess('');
    try {
      const result = await kabisigApi.deleteAnnouncement(announcement.id);
      if (!result.success) {
        setAnnouncementError(result.message || 'Announcement could not be deleted.');
        return;
      }
      if (editingAnnouncementId === announcement.id) handleCancelAnnouncementEdit();
      setAnnouncementSuccess(result.message || 'Announcement deleted.');
      await refreshAnnouncements();
    } catch (error: any) {
      setAnnouncementError(error?.message || 'Announcement could not be deleted.');
    } finally {
      setMutatingAnnouncementId(null);
    }
  };
  const handleDeleteAnnouncement = (announcement: AnnouncementRecord) => {
    setConfirmMsg({
      title: 'Delete Announcement?',
      message: `Delete "${announcement.title}"? This cannot be undone.`,
      type: 'error',
      confirmLabel: 'Delete',
      onConfirm: () => { void performDeleteAnnouncement(announcement); }
    });
  };

  const maleCount = localProfiles.filter(p => p.sex === 'Male').length;
  const femaleCount = localProfiles.filter(p => p.sex === 'Female').length;
  const otherCount = localProfiles.filter(p => p.sex !== 'Male' && p.sex !== 'Female').length;
  const demographicsDonutData = [
    { name: 'Male', value: maleCount, color: '#1e3a8a' },
    { name: 'Female', value: femaleCount, color: '#dc2626' },
    { name: 'Other', value: otherCount, color: '#f59e0b' }
  ];

  const budgetPrograms = programs.filter(program => {
    if (['heha', 'aaaa'].includes(program.title.trim().toLowerCase())) return false;
    const yr = Number(budgetYear);
    const start = new Date(program.startDate).getFullYear();
    const end = program.endDate ? new Date(program.endDate).getFullYear() : start;
    const inYear = start <= yr && end >= yr;
    const matchesFilter = budgetProgramFilter === 'All Programs' || program.id === budgetProgramFilter;
    return inYear && matchesFilter;
  });
  const totalBudget = selectedYearBudget;
  const totalSpent = selectedYearSpent;
  const hasTotalBudget = totalBudget > 0;
  const allocatedToPrograms = programAllocatedBudgetForYear;
  const remainingBalance = hasTotalBudget ? totalBudget - totalSpent : 0;
  const utilizationRate = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;

  const budgetUtilizationTable = [
    ...budgetAllocations
    .filter((budget: any) => {
      const category = String(budget.category || '').trim().toLowerCase();
      const programId = budget.program_id || budget.programId;
      if (!budget.id || !programId || category === 'unassigned expenses') return false;
      if (category === 'general youth development fund' || ['heha', 'aaaa'].includes(category)) return false;
      if (budgetProgramFilter === 'All Programs') return true;
      const program = programs.find(item => item.id === programId)
        || programs.find(item => item.title.trim().toLowerCase() === category);
      return String(programId || '') === budgetProgramFilter
        || category === budgetProgramFilter.toLowerCase()
        || program?.id === budgetProgramFilter;
    })
    .map((budget: any) => {
      const allocated = Number(budget.allocated_amount) || 0;
      const programId = budget.program_id || budget.programId;
      const program = programs.find(p => p.id === programId)
        || programs.find(p => p.title.trim().toLowerCase() === String(budget.category || '').trim().toLowerCase());
      const programExpenses = expenses
        .filter((expense: any) => {
          const expenseDate = expense.expense_date || expense.created_at || expense.date;
          if (expenseDate && new Date(expenseDate).getFullYear() !== Number(budgetYear)) return false;
          const expenseBudgetId = expense.budgetId || expense.budget_id;
          if (expenseBudgetId) return String(expenseBudgetId) === String(budget.id);
          const expenseProgramId = expense.programId || expense.program_id;
          return Boolean(programId && String(expenseProgramId) === String(programId))
            || Boolean(program && expense.programId === program.id);
        });
      const spent = programExpenses.reduce((sum, expense: any) => sum + Number(expense.gross_amount ?? expense.amount ?? 0), 0);
      const remaining = allocated - spent;
      const rate = allocated > 0 ? Number(((spent / allocated) * 100).toFixed(1)) : 0;
      return {
        id: String(budget.id),
        programId: String(programId || ''),
        program: program?.title || budget.category || 'Unallocated',
        allocated,
        spent,
        remaining,
        rate,
        expenses: programExpenses,
      };
    })
    .filter(row => String(row.program || '').trim().toLowerCase() !== 'unassigned expenses'),
  ];
  const overspentBudgetPrograms = budgetUtilizationTable.filter(row => row.spent > row.allocated && row.allocated > 0);

  const handleCreateProgramSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    if (!newProgForm.title) {
      setPopupMsg({ title: 'Program Title Required', text: 'Please enter a Program Title.', type: 'error' });
      return;
    }
    if (!newProgForm.category) {
      setPopupMsg({ title: 'Program Category Required', text: 'Please select a Program Category.', type: 'error' });
      return;
    }

    const createdProg: any = {
      id: editingProgram?.id || `prog-${Date.now().toString().slice(-3)}`,
      title: newProgForm.title,
      description: newProgForm.description,
      startDate: newProgForm.startDate,
      endDate: newProgForm.endDate,
      location: newProgForm.location,
      maxParticipants: newProgForm.maxParticipants,
      budgetAllocation: newProgForm.budgetAllocation ?? 0,
      spentBudget: 0,
      aipReference: newProgForm.aipReference.trim(),
      category: newProgForm.category,
      status: newProgForm.status,
      image_base64: image_base64,
      image_mime_type: image_mime_type,
      registeredCount: 0
    };

    try {
      const isEditing = Boolean(editingProgram);
      const success = isEditing
        ? await onUpdateProgram(createdProg)
        : await onCreateProgram(createdProg as any);
      if (!success) {
        setProgramNotice({
          type: 'error',
          text: isEditing
            ? 'Failed to update program. Please check the details and try again.'
            : 'Failed to create program. Please check the details and try again.',
        });
        return;
      }

      if (isEditing) {
        setProgramNotice({ type: 'success', text: `"${createdProg.title}" updated successfully.` });
      } else {
        setPopupMsg({
          title: 'Program Published',
          text: `"${createdProg.title}" has been successfully created.`,
          type: 'success'
        });
        setProgramNotice({ type: 'success', text: `"${createdProg.title}" created successfully.` });
      }
      closeProgramEditor();
      window.setTimeout(() => setProgramNotice(null), 5000);
    } catch (error) {
      setProgramNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Program could not be saved. Please try again.',
      });
    }
  };

  const calendarStart = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const calendarDays = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
  const calendarOffset = calendarStart.getDay();
  const calendarCells = Array.from({ length: Math.ceil((calendarOffset + calendarDays) / 7) * 7 }, (_, index) => {
    const day = index - calendarOffset + 1;
    return day > 0 && day <= calendarDays ? new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day) : null;
  });
  const filteredPrograms = programs.filter(program => {
    const status = String(program.status || '').trim().toLowerCase();
    if (programStatusFilter === 'All') return true;
    if (programStatusFilter === 'Completed') return status === 'completed';
    return status === 'upcoming' || status === 'ongoing';
  });
  const programsForDay = (day: Date) => filteredPrograms.filter(program => {
    const start = new Date(program.startDate);
    const end = new Date(program.endDate || program.startDate);
    const current = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    return current >= new Date(start.getFullYear(), start.getMonth(), start.getDate())
      && current <= new Date(end.getFullYear(), end.getMonth(), end.getDate());
  });
  const openProgramEditor = (program?: Program, mode: 'edit' | 'view' = 'edit') => {
    if (mode === 'view' && program) { setViewingProgram(program); return; }
    resetProgramForm();
    if (!program) {
      setEditingProgram(null);
    } else {
      setEditingProgram(program);
      setNewProgForm({
        title: program.title,
        description: program.description,
        category: program.category,
        startDate: program.startDate,
        endDate: program.endDate,
        location: program.location,
        maxParticipants: program.maxParticipants,
        budgetAllocation: Number(program.budgetAllocation) || 0,
        aipReference: program.aipReference || '',
        status: program.status,
      });
    }
    setShowCreateProgDrawer(true);
  };
return (
    <div className="flex flex-col lg:flex-row h-screen bg-[#f8fafc] overflow-hidden font-sans text-slate-800">
      {programNotice && (
        <div className={"fixed top-6 right-6 z-[100] px-4 py-3 rounded-xl shadow-lg border text-xs font-bold max-w-sm " + (programNotice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800')}>
          {programNotice.text}
        </div>
      )}

      {viewingProgram && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" onClick={() => setViewingProgram(null)}>
          <div className="bg-white rounded-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] flex flex-col overflow-y-auto shadow-2xl border border-slate-100" onClick={(e) => e.stopPropagation()}>
            <div className="bg-[#091d64] text-white p-6 flex justify-between items-start">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300 mb-1">Program Details</p>
                <h3 className="text-lg font-black leading-tight">{viewingProgram.title}</h3>
                <p className="text-xs text-blue-100 mt-1">{getStandardCategory(viewingProgram.category)}</p>
              </div>
              <button onClick={() => setViewingProgram(null)} className="p-1.5 rounded-lg hover:bg-white/10 text-white/80">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
              {((viewingProgram as any).image_url || viewingProgram.imageUrl) && (
                <img
                  src={(viewingProgram as any).image_url || viewingProgram.imageUrl}
                  alt={viewingProgram.title}
                  className="max-h-64 w-full object-contain rounded-lg mb-4 cursor-pointer hover:opacity-90"
                  onClick={() => setLightboxImg((viewingProgram as any).image_url || viewingProgram.imageUrl || null)}
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Start Date</span>
                  <span className="font-bold text-slate-800">{viewingProgram.startDate || '—'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">End Date</span>
                  <span className="font-bold text-slate-800">{viewingProgram.endDate || '—'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Venue / Location</span>
                  <span className="font-bold text-slate-800">{viewingProgram.location || '—'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Status</span>
                  <span className="inline-block mt-1 px-2 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-black rounded uppercase">{viewingProgram.status}</span>
                </div>
                <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-100">
                  <span className="text-[10px] font-bold text-emerald-600 uppercase block">Budget Allocation</span>
                  <span className="font-bold text-emerald-800 font-mono">{'\u20B1'}{(Number(viewingProgram.budgetAllocation) || 0).toLocaleString()}</span>
                </div>
                <div className="p-3 bg-blue-50 rounded-lg border border-blue-100">
                  <span className="text-[10px] font-bold text-blue-600 uppercase block">Max Slots</span>
                  <span className="font-bold text-blue-800 font-mono">{viewingProgram.maxParticipants || 0}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Registered</span>
                  <span className="font-bold text-slate-800 font-mono">{viewingProgram.registeredCount || 0}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">AIP Reference</span>
                  <span className="font-bold text-slate-800 font-mono">{viewingProgram.aipReference || '—'}</span>
                </div>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Description</span>
                <p className="text-slate-700 leading-relaxed whitespace-pre-line">{viewingProgram.description || 'No description provided.'}</p>
              </div>
              <div className="border-t border-slate-100 pt-4 mt-4">
                <h4 className="text-xs font-black text-[#091d64] uppercase tracking-wider mb-3">Registered Participants</h4>
                {(() => {
                  const progRegs = modalRegistrations;
                  if (loadingModalRegs) return <p className="text-[11px] text-slate-400 italic">Loading participants...</p>;
                  if (progRegs.length === 0) return <p className="text-[11px] text-slate-400 italic">No participants have registered for this program yet.</p>;
                  return (
                    <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg">
                      <div className="w-full overflow-x-auto block">
                        <table className="w-full text-left text-xs min-w-[600px]">
                        <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase sticky top-0">
                          <tr>
                            <th className="px-3 py-2 whitespace-nowrap">Name</th>
                            <th className="px-3 py-2 whitespace-nowrap">Zone</th>
                            <th className="px-3 py-2 whitespace-nowrap">Contact</th>
                            <th className="px-3 py-2 text-right whitespace-nowrap">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">{progRegs.map((r: any) => {
                            const u = Array.isArray(r.users) ? r.users[0] : r.users;
                            const rp = Array.isArray(u?.resident_profile) ? u.resident_profile[0] : u?.resident_profile;
                            const displayName = formatOfficialName({
                              full_name: u?.full_name || r.participantName || 'Unknown',
                              sex: rp?.sex,
                              role_id: 4,
                            });
                            const zone = rp?.zone || '—';
                            const contact = u?.phone || '—';
                            const isAttended = modalAttendance.some(attendance => attendance.user_id === r.user_id);
                            return (
                              <tr key={r.id}>
                                <td className="px-3 py-2 font-bold text-slate-800 whitespace-nowrap">{displayName}</td>
                                <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{zone}</td>
                                <td className="px-3 py-2 text-slate-600 font-mono text-[10px] whitespace-nowrap">{contact}</td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${isAttended ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}`}>
                                    {isAttended ? 'ATTENDED' : 'REGISTERED'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-between gap-2 sticky bottom-0 bg-white">
              <button onClick={() => setConfirmMsg({
                title: 'Delete Program?',
                message: `Delete "${viewingProgram.title}"?`,
                type: 'error',
                confirmLabel: 'Delete',
                onConfirm: () => {
                  void (async () => {
                    try {
                      const deleted = await onDeleteProgram(viewingProgram.id);
                      if (deleted) {
                        setPopupMsg({ title: 'Program Deleted', text: 'The program has been successfully removed.', type: 'success' });
                        setViewingProgram(null);
                      } else {
                        setPopupMsg({ title: 'Delete Failed', text: 'The program could not be deleted.', type: 'error' });
                      }
                    } catch (error: any) {
                      setPopupMsg({ title: 'Delete Failed', text: error.message || 'The program could not be deleted.', type: 'error' });
                    }
                  })();
                }
              })} className="px-4 py-2 text-xs font-bold border border-rose-200 rounded-lg text-rose-600 hover:bg-rose-50">Delete</button>
              <div className="flex gap-2">
                <button onClick={() => setViewingProgram(null)} className="px-4 py-2 text-xs font-bold border border-slate-200 rounded-lg text-slate-600 max-w-md whitespace-normal break-words hover:bg-slate-50">Close</button>
              <button onClick={() => { const p = viewingProgram; setViewingProgram(null); if (p) openProgramEditor(p); }} className="px-4 py-2 text-xs font-bold bg-[#091d64] hover:bg-[#061344] text-white rounded-lg">Edit Program</button>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* MOBILE HEADER */}
      <div className="lg:hidden bg-[#091d64]/95 backdrop-blur-md text-white px-4 py-2 flex justify-between items-center sticky top-0 z-50 shadow-sm border-b border-white/10 h-14">
        <div className="flex items-center gap-2.5">
          <div className="h-10 px-1.5 rounded-lg bg-white shadow-md ring-1 ring-white/30 flex items-center justify-center overflow-hidden flex-shrink-0">
            <img src="/images/Kabisig_logo.png" alt="KABISIG" className="h-9 w-auto object-contain" />
            <img
              src={barangayLogo}
              alt={`${currentBarangay?.name || 'Barangay'} Seal`}
              className="h-8 w-auto object-contain ml-2"
              onError={(e) => { e.currentTarget.src = '/icon.png'; }}
            />
          </div>
          <span className="text-[10px] font-bold bg-[#1e3a8a] px-2 py-0.5 rounded text-sky-200">Brgy. {currentBarangay?.name}</span>
        </div>
        <div className="flex items-center gap-2">
            <NotificationMenu
              userRole="Barangay Admin"
              items={notifications}
              buttonClassName="text-white hover:bg-white/10"
              onNavigate={link => {
                const target = link.toLowerCase();
                if (target.includes('budget') || target.includes('expense')) setActiveMenu('budget');
                else if (target.includes('document') || target.includes('resolution')) setActiveMenu('documents');
                else if (target.includes('program') || target.includes('calendar') || target.includes('attendance')) setActiveMenu('programs');
                else if (target.includes('registration') || target.includes('approval') || target.includes('youth')) setActiveMenu('youth');
                else if (target.includes('report')) setActiveMenu('reports');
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

      {/* MOBILE DRAWER */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 lg:hidden flex flex-col justify-between p-6 animate-in fade-in duration-200">
          <div className="relative z-50 space-y-6 overflow-y-auto">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
              <div className="flex items-center gap-3">
                <KabisigLogo className="scale-90" />
              </div>
              <button 
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <nav className="space-y-2">
              <div className="text-[10px] font-black text-slate-300 uppercase tracking-wider mb-2 truncate">
                Executive SK Console — Brgy. {currentBarangay?.name}
              </div>
              <button
                onClick={() => { setActiveMenu('dashboard'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'dashboard' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <LayoutDashboard className="w-4.5 h-4.5 text-amber-400" />
                Dashboard
              </button>
              <button
                onClick={() => { setActiveMenu('youth'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between ${activeMenu === 'youth' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <span className="flex items-center gap-3">
                  <Users className="w-4.5 h-4.5 text-amber-400" />
                  Youth Management
                </span>
                {pendingRegistrations.length > 0 && (
                  <span className="bg-rose-500 text-white text-[9px] font-extrabold px-2 py-0.5 rounded-full font-mono">
                    {pendingRegistrations.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => { setActiveMenu('programs'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'programs' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <ClipboardList className="w-4.5 h-4.5 text-amber-400" />
                Programs & Projects
              </button>
              <button
                onClick={() => { setActiveMenu('budget'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'budget' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <Coins className="w-4.5 h-4.5 text-amber-400" />
                Budget Monitoring
              </button>
              <button
                onClick={() => { setActiveMenu('documents'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'documents' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <Folder className="w-4.5 h-4.5 text-amber-400" />
                Document Repository
              </button>
              <button
                onClick={() => { setActiveMenu('reports'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'reports' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <BarChart3 className="w-4.5 h-4.5 text-amber-400" />
                Reports Desk
              </button>
              <button
                onClick={() => { setActiveMenu('announcements'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'announcements' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <Megaphone className="w-4.5 h-4.5 text-amber-400" />
                Announcements
              </button>
              <button
                onClick={() => { setActiveMenu('settings'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'settings' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <SettingsIcon className="w-4.5 h-4.5 text-amber-400" />
                Settings
              </button>
              <button
                onClick={() => { setActiveMenu('audit'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-3 ${activeMenu === 'audit' ? 'bg-[#091d64] text-white shadow-md' : 'text-slate-200 hover:bg-white/10'}`}
              >
                <History className="w-4.5 h-4.5 text-amber-400" />
                Audit Log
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

      {/* DESKTOP SIDEBAR */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-100 flex-col justify-between h-full flex-shrink-0 z-40 shadow-sm">
        <div className="flex flex-col h-full overflow-y-auto">
          <div className="p-5 border-b border-slate-100 flex flex-col items-center gap-3 bg-gradient-to-b from-blue-50/40 to-transparent">
            <KabisigLogo className="scale-90" />
          </div>

          <nav className="p-4 space-y-1 flex-1">
            <button
              onClick={() => setActiveMenu('dashboard')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'dashboard' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <LayoutDashboard className={`w-4.5 h-4.5 ${activeMenu === 'dashboard' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Dashboard
            </button>
            
            <button
              onClick={() => setActiveMenu('youth')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-between ${
                activeMenu === 'youth' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Users className={`w-4.5 h-4.5 ${activeMenu === 'youth' ? 'text-[#091d64]' : 'text-slate-400'}`} />
                Youth Management
              </span>
              {pendingRegistrations.length > 0 && (
                <span className="bg-rose-500 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-full font-mono">
                  {pendingRegistrations.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveMenu('programs')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'programs' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <ClipboardList className={`w-4.5 h-4.5 ${activeMenu === 'programs' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Programs & Projects
            </button>

            <button
              onClick={() => { setActiveMenu('budget'); window.scrollTo(0,0); }}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'budget' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <Coins className={`w-4.5 h-4.5 ${activeMenu === 'budget' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Budget Management
            </button>

            <button
              onClick={() => setActiveMenu('documents')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'documents' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <Folder className={`w-4.5 h-4.5 ${activeMenu === 'documents' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Documents
            </button>

            <button
              onClick={() => setActiveMenu('reports')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'reports' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <BarChart3 className={`w-4.5 h-4.5 ${activeMenu === 'reports' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Reports
            </button>

            <button
              onClick={() => setActiveMenu('announcements')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'announcements' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <Megaphone className={`w-4.5 h-4.5 ${activeMenu === 'announcements' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Announcements
            </button>

            <button
              onClick={() => setActiveMenu('settings')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'settings'
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <SettingsIcon className={`w-4.5 h-4.5 ${activeMenu === 'settings' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Settings
            </button>
            <button
              onClick={() => { setActiveMenu('restrictions'); setIsMobileMenuOpen(false); }}
              className="w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 text-slate-600 max-w-md whitespace-normal break-words hover:bg-slate-50 hover:text-[#091d64]"
            >
              <ShieldAlert className="w-4 h-4 text-slate-400" />
              Restricted Users
            </button>

            <button
              onClick={() => setActiveMenu('audit')}
              className={`w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 ${
                activeMenu === 'audit' 
                  ? 'bg-[#eff6ff] text-[#091d64] shadow-xs' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#091d64]'
              }`}
            >
              <History className={`w-4.5 h-4.5 ${activeMenu === 'audit' ? 'text-[#091d64]' : 'text-slate-400'}`} />
              Audit Log
            </button>

            <div className="pt-4 border-t border-slate-50">
              <button
                onClick={onLogout}
                className="w-full text-left px-4 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center gap-3 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
              >
                <LogOut className="w-4 h-4 text-rose-500" />
                Log Out
              </button>
            </div>
          </nav>
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        
        {/* DESKTOP HEADER */}
        <header className="hidden lg:flex bg-white border-b border-slate-100 h-20 items-center justify-between px-8 flex-shrink-0 z-30">
          <div className="flex items-center gap-4">
            <div className="flex flex-col"><div className="flex items-center gap-3"><img src={barangayLogo} alt={`${currentBarangay?.name || 'Barangay'} Seal`} className="h-8 w-8 rounded-full object-cover" onError={(e) => { e.currentTarget.src = '/icon.png'; }} /><h1 className="font-sans font-extrabold text-[#091d64] text-2xl tracking-tight leading-none">
                  {activeMenu === 'dashboard' && `Barangay ${currentBarangay?.name || 'Barangay'} Dashboard`}
                  {activeMenu === 'youth' && 'Youth Management Registry'}
                  {activeMenu === 'programs' && 'Manage Programs'}
                  {activeMenu === 'budget' && 'Budget Monitoring'}
                  {activeMenu === 'documents' && 'Document Repository'}
                  {activeMenu === 'reports' && 'Reports Desk'}
                  {activeMenu === 'profile' && 'My Profile'}
                  {activeMenu === 'restrictions' && 'Restricted Users'}
                  {activeMenu === 'audit' && 'Audit Logs'}
                  {activeMenu === 'announcements' && 'Sangguniang Kabataan Announcements'}
                  {activeMenu === 'settings' && 'System Parameters Settings'}
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded bg-[#091d64] text-white">
                  Barangay Admin
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-sans tracking-wide font-semibold mt-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" /> Sangguniang Kabataan • Barangay {currentBarangay?.name || 'Barangay'}, Naga City
              </span>
            </div>
          </div>

          <div className="flex items-center gap-5">
            <NotificationMenu userRole="Barangay Admin"
              items={notifications}
              supplementalItems={[
                ...pendingRegistrations.map(profile => ({
                  id: `registration-${profile.id}`,
                  title: profile.is_demoted
                    ? `Re-verification required: ${formatOfficialName({ ...profile, full_name: profile.full_name || profile.name, role_id: 4 })}`
                    : `Registration request from ${formatOfficialName({ ...profile, full_name: profile.full_name || profile.name, role_id: 4 })}`,
                  message: profile.is_demoted
                    ? 'Former SK Chairperson (demoted) · Awaiting profile and ID re-verification.'
                    : `Requested role: ${profile.registeredRole || 'Youth Constituent'} · Registered ${profile.dateRegistered}`,
                  created_at: profile.dateRegistered ? new Date(profile.dateRegistered).toISOString() : new Date().toISOString(),
                  is_read: false,
                  actionLabel: 'Review',
                  onSelect: () => setInspectProfile(profile),
                })),
                {
                  id: 'budget-trend',
                  title: `Budget spending trend: ${budgetAnalytics.consumptionTrend}`,
                  message: budgetAnalytics.consumptionTrend === 'Accelerated' ? 'Spending is progressing faster than planned.' : budgetAnalytics.consumptionTrend === 'Under-utilizing' ? 'Spending is below the expected pace.' : 'Spending is progressing as expected.',
                  is_read: true,
                  countInBadge: false,
                },
                ...budgetAlerts.map(alert => ({
                  id: `budget-${alert.code}`,
                  title: `${alert.level} budget alert`,
                  message: alert.message,
                  is_read: false,
                })),
                ...overspentBudgetPrograms.map(row => ({
                  id: `overspending-${row.program}`,
                  title: `Overspending in ${row.program}`,
                  message: `\u20B1${Number(row.spent - row.allocated || 0).toLocaleString()} over the allocated budget.`,
                  is_read: false,
                })),
                ...(pendingRegistrations.length === 0 ? [{ id: 'no-pending-validations', title: 'No pending validations', message: 'There are no registration requests waiting for review.', is_read: true, countInBadge: false }] : []),
                ...(complianceIssues.length === 0 ? [{ id: 'compliance-clear', title: 'Compliance is up to date', message: 'No issues were detected by the compliance tracker.', is_read: true, countInBadge: false }] : []),
                ...(budgetAlerts.length === 0 ? [{ id: 'budget-clear', title: 'Budget checks completed', message: 'No budget irregularities were detected.', is_read: true, countInBadge: false }] : []),
                ...(overspentBudgetPrograms.length === 0 ? [{ id: 'overspending-clear', title: 'No overspending detected', message: 'All programs are within their allocated budgets.', is_read: true, countInBadge: false }] : []),
              ].map(item => ({ ...item, created_at: (item as any).created_at || new Date().toISOString() })) satisfies NotificationMenuItem[]}
              onNavigate={link => {
                const l = link.toLowerCase();
                if (l.includes('budget') || l.includes('expense')) setActiveMenu('budget');
                else if (l.includes('report')) setActiveMenu('reports');
                else if (l.includes('document') || l.includes('resolution')) setActiveMenu('documents');
                else if (l.includes('program') || l.includes('calendar') || l.includes('attendance')) setActiveMenu('programs');
                else if (l.includes('registration') || l.includes('approval') || l.includes('youth')) setActiveMenu('youth');
                else setActiveMenu('dashboard');
                }}
            />

            <UserMenu avatarUrl={currentUser?.avatar_url} 
              userName={formatOfficialName(currentUser?.full_name || (currentBarangay?.chairperson && currentBarangay.chairperson !== 'Unassigned' ? currentBarangay.chairperson : 'SK Chairperson'), currentUser?.sex, 2, 'SK Chairperson')}
              role="SK Chairperson"
              onLogout={onLogout}
              onNavigateProfile={() => setActiveMenu('profile')}
            />
          </div>
        </header>

        {/* WORKSPACE AREA */}
        <div className="flex-grow p-3.5 sm:p-6 lg:p-8 pb-24 sm:pb-8 overflow-y-auto bg-[#f8fafc]">
          
          {/* 1. DASHBOARD VIEW */}
          {activeMenu === 'profile' && (
            <ProfileSettings />
          )}
          {activeMenu === 'restrictions' && (
            <RestrictedUsersPanel />
          )}
          {activeMenu === 'dashboard' && (
            <div className="space-y-6 animate-in fade-in duration-200 text-left">
              
              {/* 1. TOP 4 METRIC CARDS (Matching Kagawad Layout) */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs flex justify-between items-center">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Youth Population</span>
                    <span className="text-2xl font-black text-slate-800 mt-1 block">{localProfiles.length}</span>
                    <span className="text-[10px] text-slate-500 font-medium block mt-1">Ages 15-30</span>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs flex justify-between items-center">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Active Programs</span>
                    <span className="text-2xl font-black text-slate-800 mt-1 block">{programs.filter(p => p.status === 'Ongoing' || p.status === 'Upcoming').length}</span>
                    <span className="text-[10px] text-slate-500 font-medium block mt-1">Ongoing Initiatives</span>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs flex justify-between items-center">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Budget</span>
                    <span className="text-2xl font-black text-slate-800 mt-1 block">{'\u20B1'}{Number(totalBudget || 0).toLocaleString()}</span>
                    <span className="text-[10px] text-slate-500 font-medium block mt-1">FY {budgetYear} Budget</span>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Coins className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs flex justify-between items-center">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Pending Approvals</span>
                    <span className="text-2xl font-black text-slate-800 mt-1 block">{localProfiles.filter(p => p.status === 'Pending').length}</span>
                    <span className="text-[10px] text-slate-500 font-medium block mt-1">For Your Review</span>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* 2. HERO BANNER */}
              <div className="bg-[#091d64] text-white p-6 rounded-2xl shadow-md flex flex-col md:flex-row justify-between md:items-center gap-4 relative overflow-hidden">
                <div className="absolute right-0 top-0 opacity-10">
                  <Building2 className="w-48 h-48 -mt-8 -mr-8" />
                </div>
                <div className="relative z-10">
                  <span className="bg-[#00b050] text-white text-[10px] font-black px-2 py-1 rounded mb-2 inline-block tracking-wider uppercase">Local Youth Development Council</span>
                  <h2 className="text-2xl font-black mb-1">Barangay {currentBarangay?.name || 'San Francisco'} Dashboard</h2>
                  <p className="text-sm text-blue-100 max-w-xl">Manage youth registrations, monitor program participation, and oversee barangay SK initiatives.</p>
                </div>
              </div>

              {/* 3. TWO COLUMN LAYOUT (Chart & Alerts) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* LEFT COLUMN: CHART */}
                <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-slate-100 shadow-xs">
                  <div className="flex justify-between items-center mb-6">
                    <div>
                      <h3 className="font-bold text-slate-800 text-sm">Program Participation & Budget Allocation</h3>
                      <p className="text-xs text-slate-400 mt-0.5">Real-time registration counts against maximum target participant limits.</p>
                    </div>
                  </div>
                  {_filterPrograms.length > 0 ? (
                    <div className="h-72 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                        <BarChart data={_filterPrograms.slice(0, 10).map(p => ({ name: p.title.substring(0, 15) + '...', registered: p.registeredCount || 0, capacity: Number(p.maxParticipants) || 0 }))} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                          <XAxis dataKey="name" interval={0} angle={0} textAnchor="middle" height={60} tickFormatter={(value) => { const name = String(value || ''); return name.length > 12 ? `${name.substring(0, 12)}...` : name; }} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                          <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ fontSize: '12px', borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                          <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                          <Bar dataKey="capacity" name="Target Capacity" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="registered" name="Registered Youth" fill="#091d64" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-72 flex items-center justify-center text-sm text-slate-500">
                      No programs available to chart.
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN: ALERTS & QUICK ACTIONS */}
                <div className="space-y-6">
                  
                  {/* Rule-Based Budget Alerts */}
                  <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs">
                    <div className="flex items-center gap-2 mb-4">
                      <ShieldCheck className="w-4 h-4 text-[#091d64]" />
                      <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">Compliance Alerts</h3>
                    </div>
                    <div className="max-h-64 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
                      {dashboardAlerts.length === 0 ? (
                        <div className="flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-100 rounded-lg">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <p className="text-[11px] font-bold text-emerald-800">No active budget or compliance issues.</p>
                        </div>
                      ) : (
                        dashboardAlerts.map((alert, i) => (
                          <div key={i} role="button" tabIndex={0} onClick={() => navigateFromAlert(alert.code)} onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              navigateFromAlert(alert.code);
                            }
                          }} className="flex items-start gap-2.5 p-3 rounded-lg bg-white border border-slate-100 hover:bg-slate-50 cursor-pointer transition-colors group">
                            <span className="text-sm mt-0.5">{alert.level === 'Critical' ? '🚨' : '⚠️'}</span>
                            <div>
                              <p className="text-[11px] font-bold text-slate-800 leading-snug">{alert.message}</p>
                              <p className="text-[10px] text-slate-400 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">Go to fix →</p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs">
                    <div className="flex items-center gap-2 mb-4">
                      <Sparkles className="w-4 h-4 text-[#091d64]" />
                      <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">System Insights</h3>
                    </div>
                    <div className="space-y-3">
                      {systemInsights.scheduleConflicts.length === 0 ? (
                        <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-100 rounded-lg">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <p className="text-[11px] font-bold text-emerald-800">Zero Schedule Overlaps</p>
                        </div>
                      ) : (
                        <div className="p-3 bg-amber-50 border border-amber-100 rounded-lg space-y-1">
                          <p className="text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4" />
                            {systemInsights.scheduleConflicts.length} Schedule Conflict{systemInsights.scheduleConflicts.length === 1 ? '' : 's'}
                          </p>
                          {systemInsights.scheduleConflicts.slice(0, 2).map((conflict, index) => (
                            <p key={`${index}-${conflict}`} className="text-[10px] text-slate-600">{conflict}</p>
                          ))}
                        </div>
                      )}
                      <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg">
                        <p className="text-[10px] font-bold text-blue-800 uppercase tracking-wide">Top Program Recommendation</p>
                        {systemInsights.topRecommendation ? (
                          <>
                            <p className="text-xs font-bold text-slate-800 mt-1">{systemInsights.topRecommendation.program.title}</p>
                            <p className="text-[10px] text-slate-600 mt-0.5">{systemInsights.topRecommendation.reason}</p>
                          </>
                        ) : (
                          <p className="text-[10px] text-slate-500 mt-1">No program recommendations right now.</p>
                        )}
                      </div>
                      {systemInsights.averageEngagementScore !== null && (
                        <p className="text-[10px] text-slate-500">
                          Average youth engagement: <span className="font-bold text-slate-700">{systemInsights.averageEngagementScore}/100</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Quick Actions */}

                </div>
              </div>
            </div>
          )}

          {/* 2. YOUTH MANAGEMENT */}
          {activeMenu === 'youth' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl shadow-xs border border-slate-100">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
                  <div>
                    <h3 className="font-extrabold text-[#091d64] text-lg">Katipunan ng Kabataan Registry Desk</h3>
                    <p className="text-xs text-slate-400 mt-1">Review and validate youth profile records matching DILG profiling requirements</p>
                  </div>
                  
                  <div className="flex gap-2">
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value as any)}
                      className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none cursor-pointer"
                    >
                      <option value="All">All Statuses</option>
                      <option value="Pending">Pending Validation</option>
                      <option value="Approved">Approved Profiles</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </div>
                </div>

                <div className="relative mb-6">
                  <input 
                    type="text" 
                    placeholder="Search registry by name, email or Purok..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                </div>

              {/* BENEFICIARY DISTRIBUTION AUDIT */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
                <div className="bg-white p-4 md:p-5 rounded-xl border border-amber-100 shadow-xs">
                  <div className="flex items-center gap-3 md:gap-2 mb-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    <h4 className="font-extrabold text-slate-800 text-sm">Underserved Youth</h4>
                    <span className="ml-auto text-[10px] font-extrabold bg-amber-50 text-amber-800 px-2 py-0.5 rounded-full">
                      {underservedYouth.length} Never Participated
                    </span>
                  </div>
                  <p className="text-xs md:text-[10px] text-slate-400 mb-3">Approved youth with zero program registrations. Prioritize these for outreach to ensure equitable distribution.</p>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {underservedYouth.slice(0, 8).map(y => (
                      <div key={y.id} className="flex justify-between items-center text-xs py-1.5 border-b border-slate-50">
                        <span className="font-bold text-slate-700 truncate">{formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 })}</span>
                        <span className="text-[10px] text-slate-400 font-mono flex-shrink-0 ml-2">{y.zone || 'Not Specified'}</span>
                      </div>
                    ))}
                    {underservedYouth.length === 0 && (
                      <p className="py-3 text-center text-[10px] text-emerald-600 font-bold">All approved youth have received at least one program.</p>
                    )}
                  </div>
                </div>

                <div className="bg-white p-4 md:p-5 rounded-xl border border-rose-100 shadow-xs">
                  <div className="flex items-center gap-3 md:gap-2 mb-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    <h4 className="font-extrabold text-slate-800 text-sm">Duplicate Assistance Flag</h4>
                    <span className="ml-auto text-[10px] font-extrabold bg-rose-50 text-rose-800 px-2 py-0.5 rounded-full">
                      {overBenefitedYouth.length} For Review
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mb-3">Youth participating in 3 or more financial assistance or benefits programs. Review to prevent duplicate resource allocation.</p>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {overBenefitedYouth.slice(0, 8).map(y => (
                      <div key={y.id} className="flex justify-between items-center text-xs py-1.5 border-b border-slate-50">
                        <span className="font-bold text-slate-700 truncate">{formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 })}</span>
                        <span className="text-[10px] font-extrabold text-rose-700 flex-shrink-0 ml-2">{y.assistanceProgramCount} assistance programs</span>
                      </div>
                    ))}
                    {overBenefitedYouth.length === 0 && (
                      <p className="py-3 text-center text-[10px] text-emerald-600 font-bold">No duplicate assistance patterns detected.</p>
                    )}
                  </div>
                </div>
              </div>

                {selectedPendingYouthIds.length > 0 && (
                  <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3">
                  <span className="mr-auto text-xs font-bold text-[#091d64]">
                    {selectedPendingYouthIds.length} youth selected
                  </span>
                  <button
                    type="button"
                    disabled={selectedPendingYouthIds.length === 0 || isBulkReviewingYouth}
                    onClick={() => void handleBulkYouthReview('approve')}
                    className="rounded-lg bg-emerald-700 px-3 py-2 text-[10px] font-extrabold text-white disabled:opacity-50"
                  >
                    {isBulkReviewingYouth ? 'Working...' : 'Approve Selected'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedPendingYouthIds.length === 0 || isBulkReviewingYouth}
                    onClick={() => void handleBulkYouthReview('reject')}
                    className="rounded-lg bg-rose-700 px-3 py-2 text-[10px] font-extrabold text-white disabled:opacity-50"
                  >
                    Reject Selected
                  </button>
                  </div>
                )}

                <div className="border border-slate-100 rounded-lg overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
                  <table className="w-full table-fixed text-left text-xs text-slate-600 min-w-[800px] md:min-w-0">
                    <colgroup>
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '15%' }} />
                      <col style={{ width: '11%' }} />
                      <col style={{ width: '18%' }} />
                      <col style={{ width: '19%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '17%' }} />
                    </colgroup>
                    <thead className="bg-slate-50 text-[10px] text-slate-500 font-extrabold uppercase border-b border-slate-100">
                      <tr>
                        <th className="px-2 py-3 text-center">
                          <label className="inline-flex items-center justify-center gap-1.5 normal-case">
                            <input
                              type="checkbox"
                              aria-label="Select all pending youth applications"
                              className="accent-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                              checked={allVisiblePendingYouthSelected}
                              disabled={selectableYouthProfiles.length === 0 || isBulkReviewingYouth}
                              onChange={(event) => {
                                const visibleIds = selectableYouthProfiles.map(profile => profile.userId!);
                                setSelectedYouthIds(previous => {
                                  const next = new Set(previous);
                                  if (event.target.checked) visibleIds.forEach(userId => next.add(userId));
                                  else visibleIds.forEach(userId => next.delete(userId));
                                  return next;
                                });
                              }}
                            />
                            <span>Select All</span>
                          </label>
                        </th>
                        <th className="px-2 py-3 break-words min-w-[140px] md:min-w-0">Youth Profile</th>
                        <th className="px-2 py-3 break-words">Age / Sex</th>
                        <th className="px-2 py-3 break-words">Residency Address</th>
                        <th className="px-2 py-3 break-words">Education & Scholarship</th>
                        <th className="px-2 py-3 text-center break-words">Status</th>
                        <th className="px-2 py-3 text-center break-words">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700">{!youthProfilesLoading && !youthProfilesError && sortedProfiles.map(p => (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="px-2 py-3 text-center align-top">
                            <input
                              type="checkbox"
                              aria-label={`Select ${formatOfficialName({ ...p, full_name: p.full_name || p.name, role_id: 4 })}`}
                              className="accent-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                              checked={Boolean(p.userId && selectedYouthIds.has(p.userId))}
                              disabled={!isPendingYouthReview(p) || !p.userId || isBulkReviewingYouth}
                              onChange={(event) => {
                                if (!p.userId) return;
                                setSelectedYouthIds(previous => {
                                  const next = new Set(previous);
                                  if (event.target.checked) next.add(p.userId!);
                                  else next.delete(p.userId!);
                                  return next;
                                });
                              }}
                            />
                          </td>
                          <td className="px-2 py-3 align-top font-extrabold text-slate-800">
                            <div className="flex items-start gap-2 min-w-0">
                              <ProfileAvatar name={p.name} src={p.profilePic} alt={p.name} className="w-7 h-7 shrink-0 rounded-full border border-slate-100" />
                              <div className="min-w-0">
                                <span className="block break-words font-bold">{formatOfficialName({ ...p, full_name: p.full_name || p.name, role_id: 4 })}</span>
                                {p.is_age_out && (
                                  <span className="mt-1 inline-block rounded bg-rose-100 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-rose-800">
                                    Age Out (Inactive)
                                  </span>
                                )}
                                {p.is_demoted && (
                                  <span className="mt-1 inline-block rounded bg-violet-100 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-violet-800">
                                    Former SK Chairperson · Demoted
                                  </span>
                                )}
                                <span className="mt-0.5 block break-all font-mono text-[9px] font-bold text-slate-400 max-md:whitespace-nowrap">{p.id}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-3 align-top font-bold break-words">
                            {Number(p.age) > 0 ? `${p.age} yrs` : 'Age unavailable'} / <span className="text-slate-500 font-semibold">{p.sex || 'Not specified'}</span>
                          </td>
                          <td className="px-2 py-3 align-top font-semibold text-slate-500 break-words">
                            {p.address} ({p.zone || 'Not Specified'})
                          </td>
                          <td className="px-2 py-3 align-top break-words">
                            <span className="block font-bold text-slate-700">{p.educationalLevel}</span>
                            {p.scholarStatus === 'Scholar' || p.scholarStatus === 'Yes' ? (
                              <span className="mt-1 inline-block rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                Scholar ({p.scholarshipSource || (p as any).scholarship_source || 'N/A'}{p.scholarshipSourceDetail ? `: ${p.scholarshipSourceDetail}` : ''})
                              </span>
                            ) : (
                              <span className="mt-1 inline-block rounded bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">Non-Scholar</span>
                            )}
                          </td>
                          <td className="px-2 py-3 text-center align-top">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                              isPendingYouthReview(p) ? 'bg-amber-100 text-amber-800' :
                              p.status === 'Approved' ? 'bg-green-100 text-green-800' :
                              'bg-red-100 text-red-800'
                            }`}>
                              {p.is_demoted && isPendingYouthReview(p)
                                ? 'Awaiting Re-verification'
                                : isPendingYouthReview(p)
                                  ? 'Pending'
                                  : p.status}
                            </span>
                          </td>
                          <td className="px-2 py-3 text-center align-top">
                            <div className="flex flex-wrap items-center justify-center gap-1.5">
                              <button
                                onClick={() => { setInspectProfile(null); setTimeout(() => setInspectProfile({...p}), 10); }}
                                className="px-2 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-extrabold rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-slate-500" />
                                Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => void openYouthHistory(p)}
                                className="px-2 py-1.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-[10px] font-extrabold rounded-lg flex items-center gap-1 transition-colors"
                              >
                                <History className="w-3.5 h-3.5" />
                                View History
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {youthProfilesLoading && (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-slate-500 font-bold text-xs whitespace-nowrap">
                            <span className="inline-flex items-center gap-2">
                              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#091d64]" />
                              Loading youth records...
                            </span>
                          </td>
                        </tr>
                      )}
                      {!youthProfilesLoading && youthProfilesError && (
                        <tr>
                          <td colSpan={7} className="px-6 py-8 text-center text-rose-600 font-semibold text-xs whitespace-nowrap">
                            <div className="flex flex-col items-center gap-3">
                              <span>Unable to load records. {youthProfilesError}</span>
                              <button
                                type="button"
                                onClick={onRetryYouthProfiles}
                                className="rounded-lg bg-[#091d64] px-3 py-1.5 text-white font-bold hover:bg-blue-900"
                              >
                                Retry
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                      {!youthProfilesLoading && !youthProfilesError && localProfiles.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-slate-400 font-bold text-xs whitespace-nowrap">
                            No records found.
                          </td>
                        </tr>
                      )}
                      {!youthProfilesLoading && !youthProfilesError && localProfiles.length > 0 && filteredProfiles.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-slate-400 font-bold text-xs whitespace-nowrap">
                            No matching applicant profiles found in registry.
                          </td>
                        </tr>
                      )}
                    </tbody>
                </table>
                </div>
              </div>
            </div>
          )}

          {/* 3. MANAGE PROGRAMS */}
          {activeMenu === 'programs' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                  <h3 className="text-xl font-extrabold text-[#091d64] break-words">Manage Programs</h3>
                  <p className="text-xs text-slate-400 mt-1">View, manage, and track all programs and initiatives.</p>
                </div>
                
                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 w-full md:w-auto justify-between md:justify-end">
                  <div className="bg-slate-100 p-0.5 rounded-lg flex flex-wrap items-center border border-slate-100 w-full md:w-auto">
                    <button 
                      onClick={() => setProgListFilter('List')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                        progListFilter === 'List' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <LayoutDashboard className="w-3.5 h-3.5" />
                      List View
                    </button>
                    <button 
                      onClick={() => setProgListFilter('Calendar')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                        progListFilter === 'Calendar' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Calendar View
                    </button>
                  </div>
                  
                  <button 
                    onClick={() => openProgramEditor()}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer w-full md:w-auto justify-center"
                  >
                    <Plus className="w-4 h-4" />
                    Create New Program
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter programs by status">
                {(['All', 'Active', 'Completed'] as const).map(status => (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={programStatusFilter === status}
                    onClick={() => setProgramStatusFilter(status)}
                    className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                      programStatusFilter === status
                        ? 'bg-[#091d64] text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              <div className="space-y-4">
                  {progListFilter === 'Calendar' ? (
                    <div className="bg-white rounded-xl border border-slate-100 shadow-2xs p-5">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h4 className="font-extrabold text-[#091d64]">AIP Localized Program Timeline</h4>
                          <p className="text-[11px] text-slate-400">Click a program to edit it. Changes are saved to the shared program record.</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))} className="px-2 py-1 border rounded text-xs font-bold">‹</button>
                          <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-black">
                            {formatPhilippineDate(calendarMonth, undefined, { month: 'long', year: 'numeric' })}
                          </span>
                          <button type="button" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))} className="px-2 py-1 border rounded text-xs font-bold">&gt;</button>
                        </div>
                      </div>
                      <div className="grid grid-cols-7 border-l border-t border-slate-200">
                        {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map(day => (
                          <div key={day} className="bg-[#091d64] text-white text-center text-[10px] font-black py-2 border-r border-b border-[#091d64]">{day}</div>
                        ))}
                        {calendarCells.map((day, index) => (
                          <div key={`${day?.toISOString() || 'empty'}-${index}`} className={`min-h-[112px] border-r border-b border-slate-200 p-1.5 ${day ? 'bg-white' : 'bg-slate-50'}`}>
                            {day && <span className="text-[10px] font-bold text-slate-500">{day.getDate()}</span>}
                            <div className="space-y-1 mt-1">
                              {day && programsForDay(day).map(program => (
                                <button
                                  type="button"
                                  key={program.id}
                                  onClick={() => openProgramEditor(program, 'view')}
                                  className={"w-full text-left rounded px-1.5 py-1 text-[9px] font-bold text-white truncate " + getProgramCalendarColor(program.id || program.title || '')}
                                  title={`${program.title} · ${getStandardCategory(program.category)}`}
                                >
                                  {program.title}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto w-full rounded-xl border border-slate-100 bg-white shadow-2xs">
                      <table className="w-full min-w-[900px] text-left text-xs text-slate-600">
                        <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-5 py-3">Title</th>
                            <th className="px-5 py-3">Category</th>
                            <th className="px-5 py-3">Date</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3 text-right">Budget</th>
                            <th className="px-5 py-3 text-center">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredPrograms.map(program => (
                            <tr
                              key={program.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => openProgramEditor(program, 'view')}
                              onKeyDown={event => {
                                if (event.target !== event.currentTarget) return;
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  openProgramEditor(program, 'view');
                                }
                              }}
                              className="cursor-pointer hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                            >
                              <td className="px-5 py-4 font-bold text-[#091d64]">
                                <div className="flex items-center gap-3">
                                  <img
                                    src={program.imageUrl || (program as any).image_url || '/images/placeholder.png'}
                                    alt=""
                                    loading="lazy"
                                    onError={(event) => {
                                      event.currentTarget.onerror = null;
                                      event.currentTarget.src = '/images/placeholder.png';
                                    }}
                                    className="h-10 w-10 shrink-0 rounded-lg bg-slate-100 object-cover"
                                  />
                                  <span>{program.title}</span>
                                </div>
                              </td>
                              <td className="px-5 py-4">{getStandardCategory(program.category)}</td>
                              <td className="px-5 py-4 whitespace-nowrap">
                                {program.startDate || 'Date not set'}{program.endDate && program.endDate !== program.startDate ? ` – ${program.endDate}` : ''}
                              </td>
                              <td className="px-5 py-4">
                                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-blue-700">{program.status}</span>
                              </td>
                              <td className="px-5 py-4 text-right font-mono font-semibold whitespace-nowrap">
                                {'\u20B1'}{(Number(program.budgetAllocation) || 0).toLocaleString()}
                              </td>
                              <td className="px-5 py-4">
                                <div className="flex justify-center gap-2">
                                  <button type="button" onClick={event => { event.stopPropagation(); openProgramEditor(program); }} className="rounded p-2 text-[#091d64] hover:bg-blue-50" aria-label={`Edit ${program.title}`} title="Edit program">
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={event => {
                                      event.stopPropagation();
                                      setConfirmMsg({
                                        title: 'Delete Program?',
                                        message: `Delete "${program.title}"?`,
                                        type: 'error',
                                        confirmLabel: 'Delete',
                                        onConfirm: () => {
                                          void (async () => {
                                            try {
                                              const deleted = await onDeleteProgram(program.id);
                                              setPopupMsg({
                                                title: deleted ? 'Program Deleted' : 'Delete Failed',
                                                text: deleted ? 'The program has been successfully removed.' : 'The program could not be deleted.',
                                                type: deleted ? 'success' : 'error',
                                              });
                                            } catch (error: any) {
                                              setPopupMsg({ title: 'Delete Failed', text: error.message || 'The program could not be deleted.', type: 'error' });
                                            }
                                          })();
                                        },
                                      });
                                    }}
                                    className="rounded p-2 text-rose-700 hover:bg-rose-50"
                                    aria-label={`Delete ${program.title}`}
                                    title="Delete program"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {filteredPrograms.length === 0 && (
                    <div className="bg-white p-12 text-center rounded-xl border border-slate-100 text-slate-400 font-bold text-xs">
                      {programs.length === 0
                        ? 'No programs created yet. Click "Create New Program" to publish one.'
                        : `No ${programStatusFilter.toLowerCase()} programs match this filter.`}
                    </div>
                  )}
                </div>

                {showCreateProgDrawer && (
                  <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" onClick={closeProgramEditor}>
                    <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl max-w-[95vw] md:max-w-2xl" onClick={event => event.stopPropagation()}>
                    <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                      <h4 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider">{editingProgram ? 'Edit Program' : 'Create New Program'}</h4>
                      <button 
                        type="button"
                        onClick={closeProgramEditor}
                        className="p-1 hover:bg-slate-50 text-slate-400 hover:text-slate-600 max-w-md whitespace-normal break-words rounded-lg cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <form onSubmit={handleCreateProgramSubmit} className="space-y-4">
                      {/* SECTION: Program Details */}
                      <div className="space-y-3">
                        <p className="text-[10px] font-bold text-[#091d64] uppercase tracking-widest border-b border-slate-100 pb-1">Program Details</p>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Program Title <span className="text-rose-500">*</span></label>
                          <input type="text" value={newProgForm.title} onChange={(e) => setNewProgForm({...newProgForm, title: e.target.value})} placeholder="e.g. Basketball League 2026" className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 font-semibold" required />
                          <p className="text-[10px] text-slate-400 mt-1">Short, descriptive name shown to youth constituents.</p>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Description</label>
                          <textarea value={newProgForm.description} onChange={(e) => setNewProgForm({...newProgForm, description: e.target.value})} placeholder="What is this program about? Who can join?" className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 resize-none" rows={3} />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Category <span className="text-rose-500">*</span></label>
                            <select value={newProgForm.category} onChange={(e) => setNewProgForm({ ...newProgForm, category: e.target.value as Program['category'] })} className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-semibold" required>
                              <option value="" disabled>Select a Category</option>
                              <option>Health & Nutrition</option>
                              <option>Education & Scholarship</option>
                              <option>Sports Development</option>
                              <option>Livelihood & Skills</option>
                              <option>Peace & Security</option>
                              <option>Environmental Protection</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">AIP Reference Code</label>
                            <input type="text" value={newProgForm.aipReference} onChange={(e) => setNewProgForm({ ...newProgForm, aipReference: e.target.value })} placeholder="e.g. AIP-2026-001" className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                          </div>
                        </div>
                      </div>

                      {/* SECTION: Schedule */}
                      <div className="space-y-3 pt-2">
                        <p className="text-[10px] font-bold text-[#091d64] uppercase tracking-widest border-b border-slate-100 pb-1">Schedule</p>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Start Date <span className="text-rose-500">*</span></label>
                            <input type="date" value={newProgForm.startDate} onChange={(e) => setNewProgForm({...newProgForm, startDate: e.target.value})} className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-semibold" required />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">End Date <span className="text-rose-500">*</span></label>
                            <input type="date" value={newProgForm.endDate} onChange={(e) => setNewProgForm({...newProgForm, endDate: e.target.value})} className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-semibold" required />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Venue / Location <span className="text-rose-500">*</span></label>
                          <input type="text" required value={newProgForm.location} onChange={(e) => setNewProgForm({ ...newProgForm, location: e.target.value })} placeholder="e.g. Barangay Hall Multi-Purpose Court" className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-semibold" />
                        </div>
                      </div>

                      {/* SECTION: Program Capacity */}
                      <div className="space-y-3 pt-2">
                        <p className="text-[10px] font-bold text-[#091d64] uppercase tracking-widest border-b border-slate-100 pb-1">Program Capacity</p>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Maximum Slots <span className="text-rose-500">*</span></label>
                          <input
                            type="number"
                            min="1"
                            required
                            value={newProgForm.maxParticipants || ''}
                            onChange={(e) => setNewProgForm({ ...newProgForm, maxParticipants: Number(e.target.value) || 0 })}
                            placeholder="e.g. 50"
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-semibold"
                          />
                          <p className="text-[10px] text-slate-400 mt-1.5">Maximum number of youth who can register for this program.</p>
                        </div>
                      </div>

                      <div className="mb-4">
  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Upload Pubmat / Event Poster</label>
  <input ref={programImageInputRef} type="file" accept="image/*" onChange={(e) => setPubmatFile(e.target.files?.[0] || null)} className="block w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-[#091d64] file:text-white hover:file:bg-blue-900 cursor-pointer" />
  {pubmatFile && pubmatPreviewUrl && (
    <div className="mt-2">
      <p className="text-[10px] font-bold uppercase text-emerald-600 mb-1">✅ Preview: {pubmatFile.name}</p>
      <img src={pubmatPreviewUrl} alt="Pubmat preview" className="max-h-48 rounded-lg border border-slate-200 object-contain cursor-pointer" onClick={() => setLightboxImg(pubmatPreviewUrl)} />
    </div>
  )}
</div>
                      {/* Sticky Footer */}
                      <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 sticky bottom-0 bg-white">
                        <button type="button" onClick={closeProgramEditor} className="h-10 px-6 text-xs border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 font-bold cursor-pointer transition-colors">Cancel</button>
                        <button type="submit" className="h-10 px-6 text-xs bg-[#091d64] hover:bg-[#061344] text-white rounded-lg font-bold cursor-pointer transition-colors shadow-sm">{editingProgram ? 'Save Changes' : 'Create Program'}</button>
                      </div>
                    </form>
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* 4. BUDGET MANAGEMENT */}
          {activeMenu === 'budget' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {totalBudgetNotice && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                  {totalBudgetNotice}
                </div>
              )}
              {showSetTotal && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4">
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setTotalFormError('');
                      const amount = Number.parseFloat(totalForm.amount.replace(/,/g, ''));
                      if (!Number.isFinite(amount) || amount <= 0) { setTotalFormError('Amount must be greater than zero.'); return; }
                      if (!currentBarangay?.id) { setTotalFormError('No Barangay selected.'); return; }
                      const currentFiscalYear = new Date().getFullYear();
                      setIsSavingTotal(true);
                      try {
                        const res = await kabisigApi.setSkTotalBudget(currentBarangay.id, {
                          allocated_budget: amount,
                          fiscal_year: currentFiscalYear,
                        });
                        if (!res.success) { setTotalFormError(res.message || 'Total budget save failed.'); return; }
                        const savedAmount = Number(res.data?.allocated_budget);
                        const savedFiscalYear = Number(res.data?.fiscal_year ?? currentFiscalYear);
                        if (!Number.isFinite(savedAmount) || savedAmount <= 0) {
                          setTotalFormError('The server did not return the saved total budget. Please refresh and verify before continuing.');
                          return;
                        }
                        onTotalBudgetSaved?.(savedAmount, savedFiscalYear);
                        setShowSetTotal(false);
                        setBudgetYear(String(savedFiscalYear));
                        setAvailableYears(prev => Array.from(new Set([...prev, savedFiscalYear])).sort((a,b)=>b-a));
                        setTotalForm({ amount: '', fiscalYear: String(new Date().getFullYear()) });
                        setSavedTotalBudget({ amount: savedAmount, fiscalYear: String(savedFiscalYear) });
                        setTotalBudgetNotice('Total SK budget saved: P' + Number(savedAmount || 0).toLocaleString());
                        window.setTimeout(() => setTotalBudgetNotice(''), 5000);

                        // Force refetch so display updates even if budgetYear didn't change
                        void kabisigApi.getBudgets(currentBarangay.id, savedFiscalYear).then(fresh => {
                          setBudgetAllocations(fresh);
                          setExpenseForm(prev => ({
                            ...prev,
                            budgetId: fresh.some((a: any) => a.id === prev.budgetId) ? prev.budgetId : (fresh[0]?.id || ''),
                          }));
                        }).catch(err => console.error('Refetch failed:', err));
                      } catch (err) {
                        setTotalFormError((err && err.message) ? err.message : 'Network error saving total budget.');
                      } finally {
                        setIsSavingTotal(false);
                      }
                    }}
                    className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-2xl max-w-[95vw] md:max-w-2xl lg:max-w-lg"
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-extrabold text-[#091d64]">Set total SK budget</h3>
                        <p className="mt-1 text-xs text-slate-500">Per DILG JMC No. 1 s. 2025 Item 4.3.2.2, the SK Chairperson prepares the SK Annual/Supplemental budget with assistance from the SK Treasurer. This is the ceiling the Treasurer allocates from.</p>
                      </div>
                      <button type="button" onClick={() => setShowSetTotal(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close total budget form"><X className="h-4 w-4" /></button>
                    </div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Fiscal year
                      <input
                        type="text"
                        value={new Date().getFullYear()}
                        readOnly
                        className="mt-1 w-full p-2.5 border border-slate-200 rounded-xl bg-slate-100 text-slate-700 font-medium cursor-not-allowed"
                      />
                    </label>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Total SK budget for the year
                      <input required type="text" inputMode="decimal" value={totalForm.amount} onChange={(event) => setTotalForm((previous) => ({ ...previous, amount: formatCurrencyInput(event.target.value) }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800" placeholder="0.00" />
                    </label>
                    {totalFormError && <p role="alert" className="text-xs font-semibold text-rose-700">{totalFormError}</p>}
                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                      <button type="button" disabled={isSavingTotal} onClick={() => setShowSetTotal(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 max-w-md whitespace-normal break-words disabled:opacity-50">Cancel</button>
                      <button type="submit" disabled={isSavingTotal} className="rounded-lg bg-[#091d64] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingTotal ? 'Saving...' : 'Save total budget'}</button>
                    </div>
                  </form>
                </div>
              )}
              {showSetBudget && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4">
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setBudgetFormError('');
                      if (!budgetForm.category.trim()) { setBudgetFormError('Category is required.'); return; }
                      const amount = Number(budgetForm.allocatedAmount.replace(/[^0-9.]/g, ''));
                      if (!amount || amount <= 0) { setBudgetFormError('Amount must be greater than zero.'); return; }
                      setIsSavingBudget(true);
                      try {
                        const res = await kabisigApi.allocateBudget({
                          fiscal_year: Number(budgetForm.fiscalYear),
                          category: budgetForm.category.trim(),
                          allocated_amount: amount,
                          description: budgetForm.description.trim() || undefined,
                        });
                        if (!res.success) { setBudgetFormError(res.message || 'Budget allocation failed.'); return; }
                        setShowSetBudget(false);
                        setBudgetForm({ category: '', allocatedAmount: '', description: '', fiscalYear: String(new Date().getFullYear()) });
                        
                      } catch (err) {
                        setBudgetFormError((err && err.message) ? err.message : 'Network error saving budget.');
                      } finally {
                        setIsSavingBudget(false);
                      }
                    }}
                    className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-2xl max-w-[95vw] md:max-w-2xl lg:max-w-lg"
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-extrabold text-[#091d64]">Set budget allocation</h3>
                        <p className="mt-1 text-xs text-slate-500">Per DILG JMC No. 1 s. 2025, the SK Chairperson prepares the barangay SK budget with the Treasurer's assistance.</p>
                      </div>
                      <button type="button" onClick={() => setShowSetBudget(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close budget form"><X className="h-4 w-4" /></button>
                    </div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Fiscal year
                      <input required type="number" min="2020" max="2050" readOnly value={budgetForm.fiscalYear} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-400 bg-slate-50 cursor-not-allowed" />
                    </label>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Program
                      <select required value={budgetForm.category} onChange={(event) => setBudgetForm((previous) => ({ ...previous, category: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800">
                        <option value="">Select a created program...</option>
                        {programs.filter(p => !currentBarangay?.id || p.barangayId === currentBarangay.id).map(p => <option key={p.id} value={p.title}>{p.title}</option>)}
                      </select>
                    </label>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Allocated amount
                      <input required type="text" inputMode="decimal" value={budgetForm.allocatedAmount} onChange={(event) => setBudgetForm((previous) => ({ ...previous, allocatedAmount: formatCurrencyInput(event.target.value) }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800" placeholder="0.00" />
                    </label>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Description <span className="text-slate-400 font-normal normal-case tracking-normal">(Optional)</span>
                      <input value={budgetForm.description} onChange={(event) => setBudgetForm((previous) => ({ ...previous, description: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800" placeholder="Notes for this allocation" />
                    </label>
                    {budgetFormError && <p role="alert" className="text-xs font-semibold text-rose-700">{budgetFormError}</p>}
                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                      <button type="button" disabled={isSavingBudget} onClick={() => setShowSetBudget(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 max-w-md whitespace-normal break-words disabled:opacity-50">Cancel</button>
                      <button type="submit" disabled={isSavingBudget} className="rounded-lg bg-[#091d64] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingBudget ? 'Saving...' : 'Save allocation'}</button>
                    </div>
                  </form>
                </div>
              )}
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <h3 className="text-xl font-extrabold text-[#091d64]">Budget Management</h3>
                  <p className="mt-1 text-xs text-slate-400">Live allocation and expenditure view for Barangay {currentBarangay?.name || 'Barangay'}.</p>
                  <div className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-2">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Fiscal year
                      <span className="px-3 py-1.5 bg-blue-50 text-[#091d64] font-bold text-xs rounded-lg border border-blue-100">FY {budgetYear}</span>
                    </label>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Program
                      <select value={budgetProgramFilter} onChange={event => setBudgetProgramFilter(event.target.value)} className="mt-1 block min-w-44 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                        <option>All Programs</option>
                        {budgetAllocations
                          .filter((budget: any) => {
                            const category = String(budget.category || '').trim().toLowerCase();
                            return category !== 'general youth development fund' && !['heha', 'aaaa'].includes(category);
                          })
                          .map((budget: any) => {
                            const programId = budget.program_id || budget.programId;
                            const program = programs.find(item => item.id === programId)
                              || programs.find(item => item.title.trim().toLowerCase() === String(budget.category || '').trim().toLowerCase());
                            const value = programId || program?.id || budget.category;
                            return <option key={budget.id} value={value}>{program?.title || budget.category}</option>;
                          })}
                      </select>
                    </label>
                    <button type="button" onClick={() => { setBudgetYear(String(new Date().getFullYear())); setBudgetProgramFilter('All Programs'); }} className="px-1 py-1.5 text-[10px] font-semibold text-slate-400 hover:text-[#091d64]">Reset</button>
                  </div>
                </div>
                <div className="flex w-full shrink-0 justify-end gap-2 sm:w-auto">
                  <button type="button" onClick={() => { setTotalFormError(''); setTotalForm(prev => ({ ...prev, fiscalYear: String(new Date().getFullYear()) })); setShowSetTotal(true); }} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-amber-400 px-3 py-2.5 text-center text-xs font-bold text-amber-950 hover:bg-amber-300">
                    <Coins className="h-4 w-4 shrink-0" /> <span>Set Total SK Budget</span>
                  </button>
                </div>
              </div>

              {!hasTotalBudget && (
                <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
                  No Total Budget Set. Please click 'Set Total SK Budget' before allocating funds.
                </div>
              )}

              {false && showRecordExpense && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4">
                  <form onSubmit={handleRecordExpense} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-2xl max-w-[95vw] md:max-w-2xl lg:max-w-lg">
                    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-extrabold text-[#091d64]">Record expense</h3>
                        <p className="mt-1 text-xs text-slate-500">Saved spending updates the budget totals and utilization.</p>
                      </div>
                      <button type="button" onClick={() => setShowRecordExpense(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close expense form"><X className="h-4 w-4" /></button>
                    </div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Expense title
                      <input required minLength={2} value={expenseForm.title} onChange={event => setExpenseForm(previous => ({ ...previous, title: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-800" placeholder="e.g. Program supplies" />
                    </label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Amount spent
                        <input required type="number" min="0.01" step="0.01" value={expenseForm.amount} onChange={event => setExpenseForm(previous => ({ ...previous, amount: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800" placeholder="0.00" />
                      </label>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Expense date
                        <input required type="date" value={expenseForm.expenseDate} onChange={event => setExpenseForm(previous => ({ ...previous, expenseDate: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800" />
                      </label>
                    </div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Select Program (Budget)
                      <select required value={expenseForm.budgetId} onChange={event => setExpenseForm(previous => ({ ...previous, budgetId: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800">
                        <option value="">Select a Program to charge this expense to...</option>
                        {budgetAllocations.map(allocation => <option key={allocation.id} value={allocation.id} disabled={Number(allocation.remaining_amount) <= 0}>{allocation.category} · {'\u20B1'}{Number(allocation.remaining_amount || 0).toLocaleString()} remaining</option>)}
                      </select>
                    </label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Tax treatment
                        <select value={expenseForm.taxType} onChange={event => setExpenseForm(previous => ({ ...previous, taxType: event.target.value as typeof expenseForm.taxType }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800">
                          <option value="Exempt">Tax exempt</option>
                          <option value="VAT">VAT</option>
                          <option value="Non-VAT">Non-VAT</option>
                        </select>
                      </label>
                    </div>
                    {budgetAllocations.length === 0 && <p className="text-xs font-semibold text-amber-700">No budget categories are available for FY {budgetYear}. Allocate a budget before recording an expense.</p>}
                    {expenseFormError && <p role="alert" className="text-xs font-semibold text-rose-700">{expenseFormError}</p>}
                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                      <button type="button" disabled={isSavingExpense} onClick={() => setShowRecordExpense(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 max-w-md whitespace-normal break-words disabled:opacity-50">Cancel</button>
                      <button type="submit" disabled={isSavingExpense || budgetAllocations.length === 0} className="rounded-lg bg-[#091d64] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingExpense ? 'Saving...' : 'Save expense'}</button>
                    </div>
                  </form>
                </div>
              )}

              <>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-2xs">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Total budget</span>
                        <p className="mt-3 text-2xl font-extrabold text-slate-800">{'\u20B1'}{Number(totalBudget || 0).toLocaleString()}</p>
                      </div>
                      {hasTotalBudget && (
                        <>
                          <div className="rounded-xl border border-blue-100 bg-blue-50/30 p-5 shadow-2xs">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-blue-600">Allocated to programs</span>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <p className="text-2xl font-extrabold text-blue-700">{'\u20B1'}{Number(allocatedToPrograms || 0).toLocaleString()}</p>
                              {allocatedToPrograms > totalBudget && <span className="text-xs text-rose-600">OVER-ALLOCATED</span>}
                            </div>
                          </div>
                          <div className="rounded-xl border border-rose-100 bg-rose-50/30 p-5 shadow-2xs">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-rose-600">Total spent</span>
                            <p className="mt-3 text-2xl font-extrabold text-rose-700">{'\u20B1'}{Number(totalSpent || 0).toLocaleString()}</p>
                            <span className="text-xs text-slate-500">{utilizationRate.toFixed(1)}% utilization</span>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-2xs">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{remainingBalance < 0 ? 'Over Budget (Deficit)' : 'Remaining Balance'}</span>
                            <p className={`mt-3 text-2xl font-extrabold ${remainingBalance < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{'\u20B1'}{Number(remainingBalance || 0).toLocaleString()}</p>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-2xs">
                      <h4 className="mb-4 text-sm font-extrabold text-slate-800">Utilization by program</h4>
                      {budgetUtilizationTable.length ? <div className="w-full overflow-x-auto block"><table className="w-full text-left text-xs min-w-[600px]"><thead className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400"><tr><th className="px-3 py-3 whitespace-nowrap">Program</th><th className="px-3 py-3 text-right whitespace-nowrap">Allocated</th><th className="px-3 py-3 text-right whitespace-nowrap">Actual</th><th className="px-3 py-3 text-right whitespace-nowrap">Remaining</th><th className="px-3 py-3 text-right whitespace-nowrap">Utilization</th></tr></thead><tbody className="divide-y divide-slate-50">{budgetUtilizationTable.map(row => {
                        const isOverAllocated = row.program === 'Over-Allocated';
                        const isExpanded = expandedBudgetProgramId === row.id;
                        return (
                          <React.Fragment key={row.id}>
                            <tr>
                              <td className={`px-3 py-3 font-bold whitespace-nowrap ${isOverAllocated ? 'text-rose-600' : 'text-slate-700'}`}>
                                <button type="button" onClick={() => setExpandedBudgetProgramId(isExpanded ? null : row.id)} className="text-left hover:underline" aria-expanded={isExpanded}>
                                  {isExpanded ? '▾' : '▸'} {row.program}
                                </button>
                              </td>
                              <td className={`px-3 py-3 text-right whitespace-nowrap ${isOverAllocated ? 'text-rose-600' : ''}`}>{'\u20B1'}{Number(row.allocated || 0).toLocaleString()}</td>
                              <td className="px-3 py-3 text-right whitespace-nowrap">{'\u20B1'}{Number(row.spent || 0).toLocaleString()}</td>
                              <td className={`px-3 py-3 text-right whitespace-nowrap ${isOverAllocated ? 'text-rose-600' : ''}`}>{'\u20B1'}{Number(row.remaining || 0).toLocaleString()}</td>
                              <td className={`px-3 py-3 text-right font-bold whitespace-nowrap ${row.rate > 100 || isOverAllocated ? 'text-rose-600' : 'text-slate-700'}`}>{isOverAllocated ? 'Over-Allocated' : `${row.rate.toFixed(1)}%`}</td>
                            </tr>
                            {isExpanded && (
                              <tr>
                                <td colSpan={5} className="bg-slate-50 px-4 py-3">
                                  <table className="w-full text-[11px]">
                                    <thead className="text-[9px] uppercase tracking-wide text-slate-500">
                                      <tr><th className="py-2 text-left">Quantity</th><th className="py-2 text-left">Item Name</th><th className="py-2 text-right">Unit Price</th><th className="py-2 text-right">Total</th></tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200">
                                      {row.expenses.map((expense: any) => {
                                        const total = Number(expense.gross_amount ?? expense.amount ?? 0);
                                        const quantity = Number(expense.quantity) > 0 ? Number(expense.quantity) : 1;
                                        const unitPrice = Number(expense.unit_price) > 0 ? Number(expense.unit_price) : total / quantity;
                                        return <tr key={expense.id}>
                                          <td className="py-2">{quantity}</td>
                                          <td className="py-2 font-semibold text-slate-700">{expense.item_name || expense.title || expense.supplier || expense.description || 'Expense'}</td>
                                          <td className="py-2 text-right">{'\u20B1'}{unitPrice.toLocaleString()}</td>
                                          <td className="py-2 text-right font-bold">{'\u20B1'}{total.toLocaleString()}</td>
                                        </tr>;
                                      })}
                                      {row.expenses.length === 0 && <tr><td colSpan={4} className="py-3 text-center text-slate-400">No expenses recorded for this program.</td></tr>}
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}</tbody></table></div> : <div className="py-10 text-center text-xs font-semibold text-slate-400">No programs available for this filter.</div>}
                    </div>
              </>
            </div>
          )}

          {/* 5. DOCUMENTS VIEW */}
              {activeMenu === 'budget' && (
                <div className='rounded-xl bg-white p-6 shadow-xs border border-slate-100'>
                  <h3 className='text-xl font-extrabold text-[#091d64]'>Council Property Inventory (sub-ledger of Budget Management)</h3>
                  <p className='mt-1 text-xs text-slate-400'>Assets recorded by the SK Treasurer. Read-only for Chairperson oversight.</p>
                  {previewImage && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                      <div className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center max-w-[95vw] md:max-w-2xl lg:max-w-4xl">
                        <button onClick={() => setPreviewImage(null)} className="absolute -top-12 right-0 p-2 bg-white/10 hover:bg-white/20 text-white rounded-full cursor-pointer">
                          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                        <img src={previewImage} alt="Asset Preview" className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain bg-white" />
                      </div>
                    </div>
                  )}
                  {inventory.length === 0 ? <p className='py-6 text-center text-xs text-slate-400'>No assets recorded yet.</p> : (
                    <div className='mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
                      {inventory.map((item: any) => (
                        <div key={item.id} className='rounded-xl border border-slate-200 bg-slate-50/60 p-4'>
                          {item.photo_url && <img src={item.photo_url} alt={item.item_name} className='w-full h-32 object-cover rounded-lg mb-3 cursor-pointer hover:opacity-80 transition-opacity' onClick={() => setPreviewImage(item.photo_url)} />}
                          <p className='text-sm font-bold text-slate-800'>{item.item_name}</p>
                          <p className='text-[11px] text-slate-500'>{item.category}</p>
                          <div className='mt-2 flex items-center justify-between text-[11px]'><span>Qty: {item.quantity ?? 1}</span><span className='px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold'>{item.condition}</span></div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

          {activeMenu === 'documents' && (
            <div className="space-y-6 animate-in fade-in duration-200 text-left">
              <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-6">
                
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
                  <div>
                    <h3 className="text-xl font-extrabold text-[#091d64] mt-1.5 flex items-center gap-2">
                      <Folder className="w-5 h-5 text-blue-600" />
                      Barangay Document Repository & Executive Approval Desk
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">
                      Collaborative governance archive maintained by SK Secretary, SK Treasurer, and Hon. SK Chairperson.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
              {/* HIDDEN PER MANUSCRIPT: Chairperson cannot upload documents <button 
                      style={{ display: 'none' }} onClick={() => setShowUploadDocModal(true)}
                      className="px-4 py-2 bg-[#091d64] hover:bg-[#122878] text-white font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-xs transition-all cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-amber-400" />
                      Upload Official Document
                    </button> */}
                  </div>
                </div>

                <div className="border border-slate-200/80 rounded-xl shadow-xs">
                  <div className="w-full overflow-x-auto block">
                  <table className="w-full text-left text-xs font-semibold text-slate-600 min-w-[800px]">
                    <thead className="bg-[#091d64] text-[10px] text-white font-extrabold uppercase tracking-widest">
                      <tr>
                        <th className="px-5 py-3.5 whitespace-nowrap">Code / Ref No.</th>
                        <th className="px-5 py-3.5 whitespace-nowrap">Document Title</th>
                        <th className="px-5 py-3.5 whitespace-nowrap">Category</th>
                        <th className="px-5 py-3.5 whitespace-nowrap">Author / Officer</th>
                        <th className="px-5 py-3.5 whitespace-nowrap">Date</th>
                        <th className="px-5 py-3.5 text-center whitespace-nowrap">Approval Status</th>
                        <th className="px-5 py-3.5 text-right whitespace-nowrap">Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700 bg-white">{localDocs.map(doc => (
                        <tr key={doc.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-5 py-4 font-mono font-bold text-[#091d64] whitespace-nowrap">
                            {doc.resolution_number || doc.resolutionNumber || '—'}
                          </td>
                          <td className="px-5 py-4 font-bold text-slate-900 truncate whitespace-nowrap" title="Document Title">
                            {doc.title}
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className="px-2.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-extrabold uppercase">
                              {doc.category}
                            </span>
                          </td>
                          <td className="px-5 py-4 font-bold text-slate-800 truncate whitespace-nowrap">
                            {doc.uploadedBy}
                          </td>
                          <td className="px-5 py-4 font-mono text-slate-600 max-w-md whitespace-normal break-words whitespace-nowrap">
                            {doc.uploadedDate}
                          </td>
                          <td className="px-5 py-4 text-center whitespace-nowrap">
                            <span className={`px-2.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                              doc.status === 'Approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                              doc.status === 'Rejected' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                              'bg-amber-50 text-amber-700 border-amber-200'
                            }`}>
                              {doc.status}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-right whitespace-nowrap">
                            {(doc.fileUrl || (doc as any).file_url) ? (
                              <a
                                href={doc.fileUrl || (doc as any).file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mr-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[10px] font-bold hover:bg-slate-50"
                                title="View Uploaded File"
                              >
                                <Eye className="w-3.5 h-3.5" /> View
                              </a>
                            ) : (
                              <span className="mr-1.5 text-[10px] font-semibold text-slate-400">No File Attached</span>
                            )}
                            {doc.status === 'Pending' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDocForApprove(doc);
                                  setApprovalDecision('Approved');
                                  setApprovalNotes('');
                                  setDocumentReviewError('');
                                  setShowApproveDocModal(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#091d64] text-white text-[10px] font-bold hover:bg-[#122878]"
                              >
                                <FileCheck className="w-3.5 h-3.5" /> Review
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {localDocs.length === 0 && (
                        <tr>
                          <td colSpan={7} className="text-center py-8 text-slate-400 font-bold whitespace-nowrap">
                            No documents found in repository.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                </div>

                {showApproveDocModal && selectedDocForApprove && (
                  <div className="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4">
                    <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl overflow-hidden max-w-[95vw] md:max-w-2xl lg:max-w-lg">
                      <div className="bg-[#091d64] text-white p-5">
                        <h3 className="font-bold text-base">Review Document</h3>
                        <p className="mt-1 text-xs text-blue-100">{selectedDocForApprove.title}</p>
                      </div>
                      <div className="p-5 space-y-4">
                        <section>
                          <h4 className="font-bold text-sm mt-4">Description &amp; Scope</h4>
                          <p className="text-sm text-slate-700">{selectedDocForApprove.description || 'No description provided.'}</p>
                        </section>
                        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Review decision">
                          <button
                            type="button"
                            onClick={() => setApprovalDecision('Approved')}
                            className={`rounded-lg border px-3 py-2 text-xs font-bold ${approvalDecision === 'Approved' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-600 border-slate-200'}`}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => setApprovalDecision('Rejected')}
                            className={`rounded-lg border px-3 py-2 text-xs font-bold ${approvalDecision === 'Rejected' ? 'bg-rose-700 text-white border-rose-700' : 'bg-white text-slate-600 border-slate-200'}`}
                          >
                            Reject
                          </button>
                        </div>
                        <div>
                          <label className="block mb-1 text-[10px] font-bold text-slate-500 uppercase">
                            {approvalDecision === 'Rejected' ? 'Rejection reason (required)' : 'Review notes (optional)'}
                          </label>
                          <textarea
                            value={approvalNotes}
                            onChange={(event) => setApprovalNotes(event.target.value)}
                            rows={3}
                            className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
                          />
                        </div>
                        {documentReviewError && <p role="alert" className="text-xs text-rose-700">{documentReviewError}</p>}
                        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                          <button type="button" disabled={isReviewingDocument} onClick={() => setShowApproveDocModal(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold disabled:opacity-50">Cancel</button>
                          <button type="button" disabled={isReviewingDocument} onClick={handleReviewDocument} className="rounded-lg bg-[#091d64] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                            {isReviewingDocument ? 'Saving...' : `Confirm ${approvalDecision}`}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            </div>
          )}

          {/* 6. REPORTS */}
          {activeMenu === 'reports' && (
            <div className="space-y-6 animate-in fade-in duration-200 text-left">
              <div className="bg-white p-6 rounded-xl border border-slate-100 space-y-6">
                <div className="border-b border-slate-100 pb-4 flex justify-between items-start">
                  <div>
                    <span className="px-2.5 py-0.5 bg-blue-50 text-[#091d64] font-black text-[10px] rounded uppercase tracking-wider">GOVERNANCE REPORTS - AYDP ALIGNED</span>
                    {/* Resolution tracking and community voting */}
                    {resolutions && resolutions.length > 0 && (
                      <div className="mb-4 min-h-[200px] rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-extrabold text-[#091d64]">Resolution Tracking & Community Votes</h3>
                            <p className="text-[11px] text-slate-400 mt-0.5">Support and oppose counts for community polls.</p>
                          </div>
                          <div className="flex shrink-0 gap-1 rounded-lg bg-slate-100 p-1">
                            <button
                              type="button"
                              onClick={() => setShowClosedPolls(false)}
                              aria-pressed={!showClosedPolls}
                              className={`rounded-md px-3 py-1.5 text-[10px] font-bold transition-colors ${!showClosedPolls ? 'bg-white text-[#091d64] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                              Open ({openPolls.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowClosedPolls(true)}
                              aria-pressed={showClosedPolls}
                              className={`rounded-md px-3 py-1.5 text-[10px] font-bold transition-colors ${showClosedPolls ? 'bg-white text-[#091d64] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                              Closed ({closedPolls.length})
                            </button>
                          </div>
                        </div>
                        <div className="grid max-h-[350px] grid-cols-1 gap-3 overflow-y-auto pr-2 md:grid-cols-2">
                          {(showClosedPolls ? closedPolls : openPolls).map((res: any) => (
                            <div key={res.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                                <div className="flex items-center justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[10px] font-mono font-bold text-slate-500">{res.resolutionNumber || 'POLL'}</p>
                                    <p className="mt-1 text-sm font-bold leading-snug text-slate-800">{res.title || 'Untitled'}</p>
                                  </div>
                                  <span className={res.status === 'Voting Open' ? 'shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-[9px] font-bold text-emerald-700' : 'shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[9px] font-bold text-slate-600'}>
                                    {res.status || 'Unknown'}
                                  </span>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">Support <span className="ml-1 tabular-nums">{Number(res.votesSupport) || 0}</span></span>
                                  <span className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700">Oppose <span className="ml-1 tabular-nums">{Number(res.votesOppose) || 0}</span></span>
                                </div>
                                {(res.end_date || res.validityPeriod) && <p className="mt-2 text-[10px] text-slate-400">{res.end_date ? `Closes ${formatPhilippineDate(res.end_date)}` : `Valid: ${res.validityPeriod}`}</p>}
                            </div>
                          ))}
                          {(showClosedPolls ? closedPolls : openPolls).length === 0 && (
                            <div className="col-span-full flex min-h-[120px] flex-col items-center justify-center py-4 text-center text-xs text-slate-400">
                              {showClosedPolls ? 'There are no closed polls.' : 'There are no open polls.'}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <h3 className="font-sans font-bold text-slate-900 text-lg mt-1">Reports & Analytics</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Reports for Barangay {currentBarangay?.name || 'Barangay'}.</p>
                  </div>
                  <button onClick={handleExportMasterPDF} className="px-4 py-2.5 bg-[#091d64] hover:bg-[#122878] text-white font-bold rounded-xl text-xs flex items-center gap-2 shrink-0"><Printer className="w-4 h-4" /> Export Master PDF</button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-5 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1"><div className="flex justify-between items-center text-slate-400"><span className="text-[10px] font-bold uppercase tracking-wider">Registered Youth</span><Users className="w-4 h-4 text-[#091d64]" /></div><h4 className="text-xl font-black text-[#091d64]">{Number(youthProfiles.length || 0).toLocaleString()}</h4><p className="text-[10px] text-slate-500">KK roster</p></div>
                  <div className="p-5 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1"><div className="flex justify-between items-center text-slate-400"><span className="text-[10px] font-bold uppercase tracking-wider">Active Programs</span><ClipboardList className="w-4 h-4 text-blue-600" /></div><h4 className="text-xl font-black text-blue-600">{programs.filter(p => p.status === 'Upcoming' || p.status === 'Ongoing').length}</h4><p className="text-[10px] text-slate-500">Upcoming & ongoing</p></div>
                  <div className="p-5 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1"><div className="flex justify-between items-center text-slate-400"><span className="text-[10px] font-bold uppercase tracking-wider">Total Allocated</span><Coins className="w-4 h-4 text-emerald-600" /></div><h4 className="text-xl font-black text-emerald-600">{'\u20B1'}{Number(allocatedToPrograms || 0).toLocaleString()}</h4><p className="text-[10px] text-slate-500">Program budget</p></div>
                  <div className="p-5 rounded-xl border border-slate-100 bg-slate-50/50 space-y-1"><div className="flex justify-between items-center text-slate-400"><span className="text-[10px] font-bold uppercase tracking-wider">Documents</span><Folder className="w-4 h-4 text-amber-600" /></div><h4 className="text-xl font-black text-amber-600">{documents.length}</h4><p className="text-[10px] text-slate-500">Repository records</p></div>
                </div>

                <div className="flex gap-2 border-b border-slate-100 pb-2 overflow-x-auto">
                  <button onClick={() => setReportSubTab('attendance')} className={reportSubTab === 'attendance' ? 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-[#091d64] text-white' : 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-slate-50 text-slate-600 hover:bg-slate-100'}>Attendance</button>
                  <button onClick={() => setReportSubTab('accomplishments')} className={reportSubTab === 'accomplishments' ? 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-[#091d64] text-white' : 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-slate-50 text-slate-600 hover:bg-slate-100'}>Accomplishments</button>
                  <button onClick={() => setReportSubTab('beneficiaries')} className={reportSubTab === 'beneficiaries' ? 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-[#091d64] text-white' : 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-slate-50 text-slate-600 hover:bg-slate-100'}>Beneficiaries</button>
                  <button onClick={() => setReportSubTab('demographics')} className={reportSubTab === 'demographics' ? 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-[#091d64] text-white' : 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-slate-50 text-slate-600 hover:bg-slate-100'}>Demographics</button>
                  <button onClick={() => setReportSubTab('financial')} className={reportSubTab === 'financial' ? 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-[#091d64] text-white' : 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-slate-50 text-slate-600 hover:bg-slate-100'}>Financial</button>
                  <button onClick={() => setReportSubTab('compliance')} className={reportSubTab === 'compliance' ? 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-[#091d64] text-white' : 'px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 bg-slate-50 text-slate-600 hover:bg-slate-100'}>Compliance</button>
                </div>
                {reportSubTab === 'compliance' && (
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold text-slate-800">Compliance documents</h4>
                    <div className="overflow-x-auto w-full rounded-xl border border-slate-100">
                      <table className="w-full min-w-[600px] text-left text-xs">
                        <thead className="bg-[#091d64] text-[10px] font-bold uppercase text-white">
                          <tr><th className="px-4 py-3">Document</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Status</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {documents.filter(document => /compliance|resolution|minutes|report|budget|voucher|liquidation/i.test(`${document.category} ${document.title}`)).map(document => (
                            <tr key={document.id}>
                              <td className="px-4 py-3 font-semibold text-slate-700">{document.title}</td>
                              <td className="px-4 py-3 text-slate-500">{document.category}</td>
                              <td className="px-4 py-3 text-slate-500">{document.status}</td>
                            </tr>
                          ))}
                          {documents.filter(document => /compliance|resolution|minutes|report|budget|voucher|liquidation/i.test(`${document.category} ${document.title}`)).length === 0 && (
                            <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-400">No compliance documents found.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                {reportSubTab === 'attendance' && (<div className="border border-slate-100 rounded-xl">
                  <div className="w-full overflow-x-auto block"><table className="w-full text-left text-xs min-w-[600px]"><thead className="bg-[#091d64] text-white text-[10px] font-bold uppercase"><tr><th className="px-4 py-3 whitespace-nowrap">Program</th><th className="px-4 py-3 text-right whitespace-nowrap">Registered</th><th className="px-4 py-3 text-right whitespace-nowrap">Slots</th><th className="px-4 py-3 text-right whitespace-nowrap">Fill Rate</th></tr></thead><tbody className="divide-y divide-slate-100">{programs.map(p => { const reg = p.registeredCount || 0; const max = p.maxParticipants || 1; return <tr key={p.id}><td className="px-4 py-3 font-bold whitespace-nowrap">{p.title}</td><td className="px-4 py-3 text-right font-mono whitespace-nowrap">{reg}</td><td className="px-4 py-3 text-right font-mono whitespace-nowrap">{p.maxParticipants || 0}</td><td className="px-4 py-3 text-right font-mono font-bold text-[#091d64] whitespace-nowrap">{((max > 0 ? (max > 0 ? (reg / max) * 100 : 0) : 0)).toFixed(0)}%</td></tr>; })}</tbody></table></div>
                </div>)}
                {reportSubTab === 'accomplishments' && (<div className="grid grid-cols-1 sm:grid-cols-3 gap-4"><div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-100 text-center"><span className="text-2xl font-black text-emerald-800 block">{Number(youthProfiles.length || 0).toLocaleString()}</span><span className="text-[10px] font-bold text-emerald-600 uppercase block mt-1">Total Registrations</span></div><div className="p-4 bg-blue-50/60 rounded-xl border border-blue-100 text-center"><span className="text-2xl font-black text-[#091d64] block">{programs.filter(p => p.status === 'Completed').length}</span><span className="text-[10px] font-bold text-blue-600 uppercase block mt-1">Completed Programs</span></div><div className="p-4 bg-amber-50/60 rounded-xl border border-amber-100 text-center"><span className="text-2xl font-black text-amber-800 block">{documents.length}</span><span className="text-[10px] font-bold text-amber-600 uppercase block mt-1">Documented Reports</span></div></div>)}
                {reportSubTab === 'beneficiaries' && (<div className="border border-slate-100 rounded-xl">
                  <div className="w-full overflow-x-auto block"><table className="w-full text-left text-xs min-w-[600px]"><thead className="bg-[#091d64] text-white text-[10px] font-bold uppercase"><tr><th className="px-4 py-3 whitespace-nowrap">Name</th><th className="px-4 py-3 whitespace-nowrap">Zone</th><th className="px-4 py-3 whitespace-nowrap">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{youthProfiles.slice(0, 50).map(y => <tr key={y.id}><td className="px-4 py-3 font-bold whitespace-nowrap">{formatOfficialName({ ...y, full_name: y.full_name || y.name, role_id: 4 })}</td><td className="px-4 py-3 text-slate-500 whitespace-nowrap">{y.zone || 'Not Specified'}</td><td className="px-4 py-3 whitespace-nowrap">{y.status}</td></tr>)}</tbody></table></div>
                </div>)}
                                {reportSubTab === 'demographics' && (
                  <div className="space-y-4">
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-100">
                      <h4 className="font-bold text-slate-800 text-sm">Katipunan ng Kabataan Demographics</h4>
                      <p className="text-xs text-slate-400 mt-0.5">Aggregated from {youthProfiles.length} registered youth in Barangay {currentBarangay?.name || 'Barangay'}.</p>
                    </div>
                    {(() => {
                      const byGender: Record<string, number> = {};
                      const byAge: Record<string, number> = { '15-17': 0, '18-24': 0, '25-30': 0, 'Age Out': 0, 'Not Specified': 0 };
                      const byEdu: Record<string, number> = {};
                      const byEmp: Record<string, number> = {};
                      youthProfiles.forEach(y => {
                        const g = y.sex || 'Unspecified';
                        byGender[g] = (byGender[g] || 0) + 1;
                        const a = Number(y.age);
                        if (y.is_age_out) byAge['Age Out']++;
                        else if (a >= 15 && a <= 17) byAge['15-17']++;
                        else if (a >= 18 && a <= 24) byAge['18-24']++;
                        else if (a >= 25 && a <= 30) byAge['25-30']++;
                        else byAge['Not Specified']++;
                        const e = y.educationalLevel || 'Not Specified';
                        byEdu[e] = (byEdu[e] || 0) + 1;
                        const em = y.employmentStatus || 'Not Specified';
                        byEmp[em] = (byEmp[em] || 0) + 1;
                      });
                      const total = youthProfiles.length || 1;
                      const colors = ['#091d64', '#2563eb', '#10b981', '#f59e0b', '#d32f2f', '#7c3aed'];
                      const panel = (title: string, data: Record<string, number>) => (
                        <div className="p-5 rounded-xl border border-slate-100 bg-white space-y-3">
                          <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">{title}</h5>
                          {Object.keys(data).length === 0 ? (
                            <p className="text-[11px] text-slate-400">No data yet.</p>
                          ) : (
                            <div className="space-y-2">
                              {Object.entries(data).sort((a, b) => b[1] - a[1]).map(([k, v], i) => {
                                const pct = (total > 0 ? (total > 0 ? (v / total) * 100 : 0) : 0);
                                return (
                                  <div key={k}>
                                    <div className="flex justify-between text-[11px] mb-1">
                                      <span className="text-slate-600 max-w-md whitespace-normal break-words font-semibold">{k}</span>
                                      <span className="font-mono font-bold text-[#091d64]">{v} ({pct.toFixed(0)}%)</span>
                                    </div>
                                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                      <div className="h-full rounded-full" style={{ width: pct + "%", backgroundColor: colors[i % colors.length] }} />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {panel('Gender Distribution', byGender)}
                          {panel('Age Bracket (RA 10742)', byAge)}
                          {panel('Educational Level', byEdu)}
                          {panel('Employment Status', byEmp)}
                        </div>
                      );
                    })()}
                  </div>
                )}
                {reportSubTab === 'financial' && (<div className="border border-slate-100 rounded-xl">
                  <div className="w-full overflow-x-auto block"><table className="w-full text-left text-xs min-w-[600px]"><thead className="bg-[#091d64] text-white text-[10px] font-bold uppercase"><tr><th className="px-4 py-3 whitespace-nowrap">Program</th><th className="px-4 py-3 text-right whitespace-nowrap">Allocated</th></tr></thead><tbody className="divide-y divide-slate-100">{programs.map(p => { const alloc = Number(p.budgetAllocation) || 0; return <tr key={p.id}><td className="px-4 py-3 font-bold whitespace-nowrap">{p.title}</td><td className="px-4 py-3 text-right font-mono whitespace-nowrap">{'\u20B1'}{Number(alloc || 0).toLocaleString()}</td></tr>; })}</tbody></table></div>
                </div>)}
              </div>
            </div>
          )}


          {/* 7. ANNOUNCEMENTS */}
          {activeMenu === 'announcements' && (
            <div className="space-y-6 text-left animate-in fade-in duration-200">
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(300px,.85fr)]">
              <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                <h4 className="mb-5 flex items-center gap-2 text-sm font-black text-slate-800"><Megaphone className="h-4 w-4 text-[#091d64]" />{editingAnnouncementId ? 'Edit Announcement' : 'Compose Announcement'}</h4>
                <form onSubmit={handlePublishAnnouncement} className="space-y-4 text-xs font-semibold">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Announcement Title *</label>
                    <input 
                      type="text" 
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="e.g. SK Youth Assembly Consultation Notice" 
                      className="w-full p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#091d64] bg-slate-50 focus:bg-white"
                      required
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">What</label>
                      <input value={annWhat} onChange={e => setAnnWhat(e.target.value)} placeholder="What is happening?" className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5" />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Where</label>
                      <input value={annWhere} onChange={e => setAnnWhere(e.target.value)} placeholder="Venue or location" className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5" />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">When</label>
                      <input value={annWhen} onChange={e => setAnnWhen(e.target.value)} placeholder="Date and time" className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Body Content *</label>
                    <textarea 
                      value={annContent}
                      onChange={(e) => setAnnContent(e.target.value)}
                      rows={5}
                      placeholder="Type announcement details..." 
                      className="w-full p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#091d64] bg-slate-50 focus:bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Hashtags *</label>
                    <input value={annHashtags} onChange={e => setAnnHashtags(e.target.value)} placeholder="#KABISIG #Kabataan" className="w-full p-2.5 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white" required />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Announcement Pubmat (JPG or PNG)</label>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className={`inline-flex cursor-pointer items-center rounded-md bg-blue-50 px-3 py-2 text-[10px] font-bold text-[#091d64] hover:bg-blue-100 ${annImageUploading || isSubmittingAnnouncement ? 'cursor-not-allowed opacity-50' : ''}`}>
                        Choose Files
                        <input
                          type="file"
                          multiple
                          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                          onChange={event => {
                            void handleAnnouncementImageSelected(event.currentTarget.files);
                            event.currentTarget.value = '';
                          }}
                          disabled={annImageUploading || isSubmittingAnnouncement}
                          className="sr-only"
                        />
                      </label>
                      <span
                        className="max-w-full break-all text-[10px] font-medium text-slate-500"
                        title={selectedAnnouncementFileNames.join(', ') || 'No file chosen'}
                      >
                        {selectedAnnouncementFileNames.length === 0
                          ? 'No file chosen'
                          : selectedAnnouncementFileNames.length === 1
                            ? selectedAnnouncementFileNames[0]
                            : `${selectedAnnouncementFileNames.length} files selected`}
                      </span>
                    </div>
                    {annImageUploading && (
                      <p role="status" className="mt-2 flex items-center gap-2 text-[10px] font-semibold text-blue-700">
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />
                        Uploading pubmat to Supabase Storage…
                      </p>
                    )}
                    {announcementImages.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-3">
                        {announcementImages.map((image, index) => (
                          <div key={`${image.path}-${index}`} className="relative">
                            <button type="button" onClick={() => setLightboxImg(image.preview)} className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-[#091d64]" aria-label="Preview announcement image">
                              <img src={image.preview} alt={image.file?.name || `Announcement image ${index + 1}`} className="h-24 w-24 rounded-lg border border-slate-200 object-cover" />
                            </button>
                            <button type="button" onClick={() => void removeAnnouncementImage(index)} disabled={isSubmittingAnnouncement} aria-label={`Remove image ${index + 1}`} className="absolute -right-2 -top-2 rounded-full bg-rose-600 p-1 text-white shadow hover:bg-rose-700 disabled:opacity-50">
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {!editingAnnouncementId && (
                    <div className="flex flex-col gap-1 mt-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={annPostToFb}
                          onChange={(e) => setAnnPostToFb(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-[#091d64] focus:ring-[#091d64]"
                        />
                        <span>Also publish to Facebook</span>
                        <span className="text-[10px] font-medium text-slate-400">(off by default)</span>
                      </label>
                      {!facebookIntegration && (
                      <p className="text-[10px] text-slate-500 italic ml-6">
                        Facebook integration is not yet set up for this barangay. Please configure it in Settings, then enable this checkbox to publish. This announcement will be saved only to KABISIG.
                      </p>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={isSubmittingAnnouncement || annImageUploading}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#091d64] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isSubmittingAnnouncement ? 'Saving...' : editingAnnouncementId ? 'Update Announcement' : 'Publish Announcement'}
                    </button>
                    {editingAnnouncementId && (
                      <button type="button" onClick={handleCancelAnnouncementEdit} disabled={isSubmittingAnnouncement} className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 max-w-md whitespace-normal break-words disabled:opacity-50">
                        Cancel edit
                      </button>
                    )}
                  </div>
                  {announcementSuccess && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{announcementSuccess}</p>}
                  {announcementError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{announcementError}</p>}
                </form>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  
                </div>
                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">Announcements</h5>
                    <button type="button" onClick={() => void refreshAnnouncements()} className="text-[10px] font-bold text-[#091d64] hover:underline">{isLoadingAnnouncements ? 'Refreshing...' : 'Refresh'}</button>
                  </div>
                  {announcementsList.length ? (
                    <div className="space-y-2">
                      {announcementsList.map((announcement: AnnouncementRecord) => (
                        <article key={announcement.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h6 className="text-sm font-black text-slate-900">{announcement.title}</h6>
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                <span className="rounded bg-blue-50 px-2 py-0.5 text-[9px] font-bold uppercase text-blue-700">{announcement.category}</span>
                                <span className={`rounded px-2 py-0.5 text-[9px] font-bold uppercase ${announcement.status === 'published' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-700'}`}>{announcement.status || 'published'}</span>
                              </div>
                            </div>
                            <div className="flex shrink-0 gap-1">
                              <button type="button" aria-label={`Edit ${announcement.title}`} onClick={() => handleEditAnnouncement(announcement)} className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 max-w-md whitespace-normal break-words hover:bg-blue-50 hover:text-blue-700">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" aria-label={`Delete ${announcement.title}`} onClick={() => void handleDeleteAnnouncement(announcement)} disabled={mutatingAnnouncementId === announcement.id} className="rounded-md border border-slate-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          {(announcement.imageUrls?.length || announcement.imageUrl) && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {(announcement.imageUrls?.length ? announcement.imageUrls : [announcement.imageUrl!]).map((imageUrl, index) => (
                                <button key={`${announcement.id}-image-${index}`} type="button" onClick={() => setLightboxImg(imageUrl)} aria-label={`Preview image ${index + 1} for ${announcement.title}`}>
                                  <img
                                    src={imageUrl}
                                    alt={`Pubmat ${index + 1} for ${announcement.title}`}
                                    className="h-24 w-24 cursor-pointer rounded-lg border border-slate-200 bg-white object-cover hover:opacity-90 transition-opacity"
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="mt-3 space-y-2 text-left text-[11px]">
                            <p className="max-w-md whitespace-normal break-words text-left text-slate-600"><span className="font-bold text-slate-700">What:</span> {announcement.what || '—'}</p>
                            <p className="max-w-md whitespace-normal break-words text-left text-slate-600"><span className="font-bold text-slate-700">Where:</span> {announcement.where || '—'}</p>
                            <p className="max-w-md whitespace-normal break-words text-left text-slate-600"><span className="font-bold text-slate-700">When:</span> {announcement.when || '—'}</p>
                            <div className="border-t border-slate-200 pt-2">
                              <p className="font-bold text-slate-700">Body Content</p>
                              <p className="mt-1 whitespace-pre-line font-medium text-slate-600 max-w-md whitespace-normal break-words">{announcement.content}</p>
                            </div>
                            {announcement.hashtags && <p className="border-t border-slate-200 pt-2 font-semibold text-blue-700">{announcement.hashtags}</p>}
                          </div>
                          <p className="mt-2 text-[10px] text-slate-400">{announcement.datePosted} · {announcement.author}</p>
                          {(facebookPosts[announcement.id]?.post_url || announcement.facebookPostUrl) && <a href={facebookPosts[announcement.id]?.post_url || announcement.facebookPostUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 hover:underline"><Facebook className="h-3 w-3" />View Facebook post</a>}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="py-5 text-center text-xs font-semibold text-slate-400">{isLoadingAnnouncements ? 'Loading announcements...' : 'No persisted announcements found.'}</p>
                  )}
                </div>
              </div>
              </div>
            </div>
          )}

          {activeMenu === 'settings' && (
            <section className="mx-auto max-w-3xl space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-blue-50 p-3 text-[#091d64]">
                    <Facebook className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-[#091d64]">Facebook Integration</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                      Connect the Facebook Page managed by Barangay {currentBarangay?.name || 'your Barangay'}.
                      Its access token is encrypted before it is stored and is never returned to the browser.
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  {facebookIntegrationLoading ? (
                    <p className="text-xs font-semibold text-slate-500">Loading Facebook connection…</p>
                  ) : facebookIntegration?.is_active ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Connected Page</p>
                        <p className="mt-1 text-sm font-extrabold text-slate-900">{facebookIntegration.page_name}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-slate-500">Page ID: {facebookIntegration.page_id}</p>
                      </div>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-extrabold text-emerald-800">Active</span>
                    </div>
                  ) : (
                    <p className="text-xs font-semibold text-slate-600 max-w-md whitespace-normal break-words">No Barangay Facebook Page is connected.</p>
                  )}
                </div>

                <div className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="facebook-page-id" className="mb-1 block text-xs font-bold text-slate-700">Page ID</label>
                    <input
                      id="facebook-page-id"
                      value={facebookPageId}
                      onChange={event => setFacebookPageId(event.target.value)}
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#091d64] focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                      placeholder="Enter Facebook Page ID"
                    />
                  </div>
                  <div>
                    <label htmlFor="facebook-page-token" className="mb-1 block text-xs font-bold text-slate-700">Page Access Token</label>
                    <input
                      id="facebook-page-token"
                      type="password"
                      value={facebookPageToken}
                      onChange={event => setFacebookPageToken(event.target.value)}
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#091d64] focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                      placeholder={facebookIntegration ? 'Enter token to verify or replace the saved token' : 'Enter Page Access Token'}
                    />
                    <p className="mt-1 text-[10px] text-slate-400">The saved token cannot be viewed again. Enter it to test or replace the connection.</p>
                  </div>
                </div>

                {facebookIntegrationError && (
                  <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {facebookIntegrationError}
                  </p>
                )}
                {facebookIntegrationNotice && (
                  <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                    {facebookIntegrationNotice}
                  </p>
                )}
                {facebookTestPageName && (
                  <p className="mt-2 text-xs font-bold text-emerald-700">Verified Page: {facebookTestPageName}</p>
                )}
                <p className="mt-4 text-[10px] leading-relaxed text-slate-400">
                  Existing system-wide Facebook environment credentials remain available as a temporary publishing fallback only when this Barangay has no integration record.
                </p>

                <div className="mt-5 flex flex-wrap justify-end gap-2">
                  {facebookIntegration?.is_active && (
                    <button
                      type="button"
                      onClick={() => void handleDisconnectFacebookIntegration()}
                      disabled={facebookIntegrationSaving || facebookIntegrationLoading}
                      className="rounded-xl border border-rose-200 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {facebookIntegrationSaving ? 'Working…' : 'Disconnect'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleTestFacebookIntegration()}
                    disabled={facebookIntegrationTesting || facebookIntegrationSaving || facebookIntegrationLoading}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {facebookIntegrationTesting ? 'Testing…' : 'Test Connection'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConnectFacebookIntegration()}
                    disabled={facebookIntegrationSaving || facebookIntegrationTesting || facebookIntegrationLoading}
                    className="rounded-xl bg-[#091d64] px-4 py-2 text-xs font-bold text-white hover:bg-blue-900 disabled:opacity-50"
                  >
                    {facebookIntegrationSaving ? 'Saving…' : facebookIntegration ? 'Update Connection' : 'Connect'}
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 8. AUDIT LOG */}
          {activeMenu === 'audit' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-xs space-y-4">
                <h3 className="text-lg font-extrabold text-[#091d64]">Barangay Official Activity & Audit Log</h3>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="relative min-w-0 flex-1">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">Search user or action</span>
                    <Search className="absolute left-3 top-9 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={auditSearchTerm}
                      onChange={event => setAuditSearchTerm(event.target.value)}
                      placeholder="Name or action"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                    />
                  </label>
                  <label className="sm:w-52">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">Filter by date</span>
                    <input
                      type="date"
                      value={auditDateFilter}
                      onChange={event => setAuditDateFilter(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#091d64]"
                    />
                  </label>
                  {(auditSearchTerm || auditDateFilter) && (
                    <button
                      type="button"
                      onClick={() => { setAuditSearchTerm(''); setAuditDateFilter(''); }}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <AuditLogAccordion logs={filteredAuditLogs} />
              </div>
            </div>
          )}

        </div>

        <footer className="h-12 border-t border-slate-100 bg-white flex items-center justify-center text-[11px] text-slate-400 font-sans tracking-wide">
          © 2026 SK Federation Naga City. All rights reserved.
        </footer>

      </div>

      {/* INSPECT PROFILE MODAL */}
      {inspectProfile && (
        <div key={`modal-${inspectProfile.userId || inspectProfile.id}-${inspectProfile.name || ''}`} className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-200">
            <div className="shrink-0 bg-[#091d64] text-white p-5 border-b-4 border-[#fbbf24] flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-lg">Katipunan ng Kabataan Profile Verification</h3>
                <p className="text-xs text-slate-300">Desk inspection for {formatOfficialName({ ...inspectProfile, full_name: inspectProfile.full_name || inspectProfile.name, role_id: 4 })}</p>
              </div>
              <button 
                onClick={() => { setInspectProfile(null); setShowRejectField(false); }}
                className="p-1 text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-6 space-y-6">
              {/* Digital QR Code for Attendance Scanning */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 bg-gradient-to-br from-blue-50 to-emerald-50 border-2 border-dashed border-[#091d64]/30 rounded-xl">
                <div className="bg-white p-3 rounded-lg shadow-md ring-1 ring-[#091d64]/10">
                  <QRCodeSVG 
                    value={
                      (inspectProfile as any).userId
                        ? JSON.stringify({ user_id: (inspectProfile as any).userId })
                        : /^(?:KAB-NAGA-|(?:KK|SK)-\d{4}-)/i.test(String((inspectProfile as any).qrCode || ''))
                          ? (inspectProfile as any).qrCode
                          : inspectProfile.id
                    }
                    size={130}
                    fgColor="#091d64"
                    level="M"
                  />
                </div>
                <div className="flex-1 text-center sm:text-left">
                  <span className="text-[10px] font-black text-[#091d64] uppercase tracking-widest block">Digital Youth ID QR Code</span>
                  <p className="text-xs text-slate-600 mt-1 font-semibold">Scan at program check-in events</p>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono">Serial: {(inspectProfile as any).userId || inspectProfile.id}</p>
                </div>
              </div>
              <div className="flex items-center gap-4 border-b pb-4">
                <ProfileAvatar name={inspectProfile.name} src={inspectProfile.profilePic} alt={inspectProfile.name} className="w-16 h-16 rounded-full border border-slate-100 shadow-2xs" />
                <div>
                  <h4 className="text-xl font-bold text-slate-800 leading-none">{formatOfficialName({ ...inspectProfile, full_name: inspectProfile.full_name || inspectProfile.name, role_id: 4 })}</h4>
                  <span className="text-xs text-slate-400 font-mono font-bold mt-1 inline-block">ID: {inspectProfile.id}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs font-bold text-slate-600 whitespace-normal break-words">
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Birthdate</span>
                  <span className="text-slate-800 block">{formatBirthdate(inspectProfile.birthdate) || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Age</span>
                  <span className="text-slate-800 block">{inspectProfile.age ?? 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Complete Address</span>
                  <span className="text-slate-800 block">{inspectProfile.address || 'Not provided'} · {(inspectProfile.zone && inspectProfile.zone.match(/^\d+$/)) ? 'Zone ' + inspectProfile.zone : (inspectProfile.zone || 'Not specified')}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Contact & email</span>
                  <span className="text-slate-800 block">{inspectProfile.mobile || 'Not provided'} · {inspectProfile.email || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Education</span>
                  <span className="text-slate-800 block break-words">{inspectProfile.educationalLevel || 'Not provided'} {inspectProfile.course ? ` · ${inspectProfile.course}` : ''} {inspectProfile.school ? ` · ${inspectProfile.school}` : ''}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Employment Status</span>
                  <span className="text-slate-800 block">{inspectProfile.employmentStatus || inspectProfile.employment || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Scholarship Status</span>
                  <span className="text-slate-800 block">{inspectProfile.scholarStatus || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Scholarship Source</span>
                  <span className="text-slate-800 block">
                    {inspectProfile.scholarshipSource || (inspectProfile as any).scholarship_source || (inspectProfile.scholarStatus === 'Scholar' || inspectProfile.scholarStatus === 'Yes' ? 'Not specified' : 'N/A')}
                    {inspectProfile.scholarshipSourceDetail ? ` (${inspectProfile.scholarshipSourceDetail})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Youth sector</span>
                  <span className="text-slate-800 block">
                    {getYouthSectorDisplay(
                      inspectProfile.youthSector ?? (inspectProfile as YouthProfile & { youth_sector?: string }).youth_sector,
                      inspectProfile.employmentStatus || inspectProfile.employment
                        || (inspectProfile as YouthProfile & { employment_status?: string }).employment_status
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Guardian</span>
                  <span className="text-slate-800 block">{inspectProfile.guardianName || 'Not provided'}{inspectProfile.guardianContact ? ` · ${inspectProfile.guardianContact}` : ''}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Registration Status</span>
                  <span className="text-slate-800 block">{inspectProfile.status || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Date Registered</span>
                  <span className="text-slate-800 block">{inspectProfile.dateRegistered || 'Date unavailable'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Civil Status</span>
                  <span className="text-slate-800 block">{inspectProfile.civilStatus || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5 text-[10px] uppercase tracking-wider">Special Category</span>
                  <span className="text-slate-800 block">
                    {[inspectProfile.isPwd ? 'PWD' : null, inspectProfile.isSoloParent ? 'Solo Parent' : null].filter(Boolean).join(' / ') || 'None'}
                  </span>
                </div>
                <div className="md:col-span-2">
                  <label className="flex items-center gap-2 text-slate-800 font-semibold">
                    <input type="checkbox" checked={inspectProfile.is_registered_voter === true} readOnly className="pointer-events-none h-4 w-4 border-2 border-slate-500 accent-[#091d64]" />
                    Registered Voter
                  </label>
                </div>
              </div>

              {/* Panel rec #12: ID verification preview */}
              <div className="p-4 border border-slate-200 rounded-lg space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Identity Verification</span>
                  {youthVerificationLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase tracking-wider">ID Type</span>
                    <span className="text-slate-800 font-bold block">{youthVerification?.id_type || 'Not provided'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase tracking-wider">ID Number</span>
                    <span className="text-slate-800 font-mono font-bold block">{youthVerification?.id_number || 'Not provided'}</span>
                  </div>
                </div>

                {!youthVerificationLoading && !youthVerification && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>Failed to load verification data. Please try again or check the backend logs.</span>
                  </div>
                )}
                {!youthVerificationLoading && youthVerification && !youthVerification.has_document && !youthVerification.id_document_path && !youthVerification.signed_url && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span><strong>No ID Uploaded.</strong> This youth has not submitted an ID. Approval is blocked until they upload one.</span>
                  </div>
                )}

                {!youthVerificationLoading && youthVerification && youthVerification.verification_status !== "not_submitted" && (
                  <>
                    <div className="grid grid-cols-2 gap-3 text-xs">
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
                      {youthVerification.verification_status === "submitted" && (youthVerification as any).is_demoted_chair && (
                        <div className="flex gap-2 mt-4 pt-4 border-t border-slate-100 col-span-2">
                          <button onClick={async () => {
                            const targetId = inspectProfile.userId || inspectProfile.id;
                            try {
                              await kabisigApi.updateVerificationStatus(targetId, "verified");
                              setPopupMsg({ title: 'ID Approved', text: 'ID Approved successfully!', type: 'success' });
                              setYouthVerification({ ...youthVerification, verification_status: "verified" });
                            } catch (e: any) { setPopupMsg({ title: 'Approval Failed', text: e.message || 'Could not approve ID.', type: 'error' }); }
                          }} className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer">Approve ID</button>
                          <button onClick={async () => {
                            const targetId = inspectProfile.userId || inspectProfile.id;
                            try {
                              await kabisigApi.updateVerificationStatus(targetId, "rejected");
                              setPopupMsg({ title: 'ID Rejected', text: 'ID Rejected.', type: 'success' });
                              setYouthVerification({ ...youthVerification, verification_status: "rejected" });
                            } catch (e: any) { setPopupMsg({ title: 'Rejection Failed', text: e.message || 'Could not reject ID.', type: 'error' }); }
                          }} className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer">Reject ID</button>
                        </div>
                      )}
                    </div>

                    {youthVerification.signed_url && (
                      <div className="space-y-2">
                        <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 pt-2">Front Side</p>
                          <img src={`${youthVerification.signed_url}&v=${youthVerification.id_document_path}`} alt="ID Front" className="w-full max-h-64 object-contain bg-white" />
                        </div>
                        {youthVerification.back_signed_url && (
                          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 pt-2">Back Side</p>
                            <img src={youthVerification.back_signed_url} alt="ID Back" className="w-full max-h-64 object-contain bg-white" />
                          </div>
                        )}
                      </div>
                    )}

                    {youthVerification.verification_notes && (
                      <p className="text-[11px] text-slate-600 max-w-md whitespace-normal break-words italic border-l-2 border-amber-300 pl-2">
                        Review note: {youthVerification.verification_notes}
                      </p>
                    )}
                  </>
                )}
              </div>

              {showRejectField && isPendingYouthReview(inspectProfile) && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs space-y-2">
                  <label className="block font-bold text-slate-700">Reason for Application Rejection</label>
                  <textarea 
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Enter reason..."
                    className="w-full px-3 py-2 border border-slate-200 bg-white rounded-lg focus:outline-none"
                    rows={2}
                  />
                  <div className="flex justify-end gap-2">
                    <button 
                      onClick={() => setShowRejectField(false)}
                      className="px-3 py-1 bg-white border border-slate-200 text-slate-600 max-w-md whitespace-normal break-words rounded-md font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={() => {
                        if (!rejectionReason) {
                          setPopupMsg({ title: 'Reason Required', text: 'Please enter a rejection reason.', type: 'error' });
                          return;
                        }
                        onRejectYouth(inspectProfile.userId || inspectProfile.id, rejectionReason);
                        setInspectProfile(null);
                        setShowRejectField(false);
                      }}
                      className="px-3 py-1 bg-red-600 text-white rounded-md font-bold cursor-pointer"
                    >
                      Confirm Rejection
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 p-5 bg-slate-50 border-t flex justify-between items-center">
              {!showRejectField && isPendingYouthReview(inspectProfile) && (
                <button
                  onClick={() => setShowRejectField(true)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-lg text-xs cursor-pointer"
                >
                  Reject Profile
                </button>
              )}
              <div />
              <div className="flex gap-2">
                <button
                  onClick={() => { setInspectProfile(null); setShowRejectField(false); }}
                  className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 max-w-md whitespace-normal break-words font-bold rounded-lg text-xs cursor-pointer"
                >
                  Close
                </button>
                {isPendingYouthReview(inspectProfile) && !showRejectField && youthVerification?.verification_status !== 'verified' && (
                  <button
                    onClick={() => {
                      onApproveYouth(inspectProfile.userId || inspectProfile.id);
                      setInspectProfile(null);
                    }}
                    className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg text-xs shadow-md flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-600"
                  disabled={Boolean(youthVerification && youthVerification.verification_status === 'not_submitted')}
                  >
                    <Check className="w-4 h-4" />
                    Approve Application
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {historyYouth && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4" onClick={() => setHistoryYouth(null)}>
          <section className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()}>
            <header className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white p-5">
              <div>
                <h3 className="text-lg font-extrabold text-[#091d64]">Youth Engagement History</h3>
                <p className="mt-1 text-xs text-slate-500">{formatOfficialName({ ...historyYouth, full_name: historyYouth.full_name || historyYouth.name, role_id: 4 })}</p>
              </div>
              <button type="button" onClick={() => setHistoryYouth(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close youth history">
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="space-y-5 p-5">
              {youthHistoryLoading && <p className="py-6 text-center text-sm font-semibold text-slate-500">Loading engagement history…</p>}
              {youthHistoryError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs font-semibold text-rose-700">{youthHistoryError}</p>}
              {youthHistory && (
                <>
                  <section>
                    <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-700">Program Registrations</h4>
                    <div className="divide-y rounded-lg border border-slate-200">
                      {youthHistory.registrations.map((item: any) => {
                        const program = Array.isArray(item.program) ? item.program[0] : item.program;
                        return <div key={item.id} className="flex flex-wrap justify-between gap-2 p-3 text-xs">
                          <span className="font-bold text-slate-800">{program?.title || 'Program'}</span>
                          <span className="text-slate-500">{item.status} · {item.registered_at ? formatPhilippineDateTime(item.registered_at) : 'Date unavailable'}</span>
                        </div>;
                      })}
                      {youthHistory.registrations.length === 0 && <p className="p-3 text-xs text-slate-400">No program registrations.</p>}
                    </div>
                  </section>
                  <section>
                    <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-700">Attendance</h4>
                    <div className="divide-y rounded-lg border border-slate-200">
                      {youthHistory.attendance.map((item: any) => (
                        <div key={item.id} className="flex flex-wrap justify-between gap-2 p-3 text-xs">
                          <span className="font-bold text-slate-800">{item.program_title || 'Program'}</span>
                          <span className={item.status === 'Present' ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
                            {item.status}{item.checked_in_at ? ` · ${formatPhilippineDateTime(item.checked_in_at)}` : ''}
                          </span>
                        </div>
                      ))}
                      {youthHistory.attendance.length === 0 && <p className="p-3 text-xs text-slate-400">No attendance records.</p>}
                    </div>
                  </section>
                  <section>
                    <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-700">Feedback Submitted</h4>
                    <div className="space-y-2">
                      {youthHistory.feedback.map((item: any) => (
                        <article key={item.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                          <div className="flex flex-wrap justify-between gap-2">
                            <strong className="text-slate-800">{item.subject || item.category || 'Feedback'}</strong>
                            <span className="text-slate-500">{item.created_at ? formatPhilippineDateTime(item.created_at) : 'Date unavailable'}</span>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-slate-600">{item.message}</p>
                          <p className="mt-2 text-[10px] font-semibold text-slate-500">Status: {item.status} · Sentiment: {item.sentiment || 'Not classified'}</p>
                        </article>
                      ))}
                      {youthHistory.feedback.length === 0 && <p className="rounded-lg border border-slate-200 p-3 text-xs text-slate-400">No feedback records.</p>}
                    </div>
                  </section>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* UPLOAD DOCUMENT MODAL */}
      {showUploadDocModal && inspectProfile && (
        <div key={`modal-${inspectProfile.userId || inspectProfile.id}-${inspectProfile.name || ''}`} className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-200 text-left">
            <div className="bg-[#091d64] text-white p-5 border-b-4 border-[#fbbf24] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Upload className="w-5 h-5 text-amber-400" />
                <h3 className="font-extrabold text-base">Upload Official Governance Document</h3>
              </div>
              <button 
                onClick={() => setShowUploadDocModal(false)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form 
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newDocForm.title.trim()) return;
                if (!selectedUploadFile) {
                  setDocumentUploadError('Select a document file to upload.');
                  return;
                }
                setIsUploadingDocument(true);
                setDocumentUploadError('');
                try {
                  const documentType = newDocForm.category === 'Resolutions'
                    ? 'Resolutions'
                    : newDocForm.category === 'Minutes'
                      ? 'Minutes'
                      : newDocForm.category === 'Vouchers' || newDocForm.category === 'Liquidation'
                        ? 'Vouchers'
                        : 'Reports';
                  const result = await kabisigApi.uploadDocument({
                    title: newDocForm.title.trim(),
                    document_type: documentType,
                    file: selectedUploadFile,
                  });
                  if (!result.success || !result.data?.id) throw new Error(result.message || 'Document upload failed.');

                  const saved = result.data;
                  const uploaded: DocumentRecord = {
                    id: saved.id,
                    title: saved.title,
                    category: newDocForm.category,
                    uploadedBy: formatOfficialName({
                      ...currentUser,
                      full_name: currentUser?.full_name || `SK Chairperson (${currentBarangay?.name || 'Barangay'})`,
                      sex: currentUser?.sex || currentUser?.resident_profile?.sex,
                      role_id: currentUser?.role_id ?? 2,
                      official_role: currentUser?.official_role || 'SK Chairperson',
                    }),
                    uploadedDate: saved.created_at ? formatPhilippineDate(saved.created_at) : formatPhilippineDate(new Date()),
                    fileSize: `${(selectedUploadFile.size / (1024 * 1024)).toFixed(2)} MB`,
                    status: 'Pending',
                    resolutionNumber: newDocForm.resolutionNumber || `DOC-${saved.id.slice(0, 8)}`,
                    description: newDocForm.description,
                    designatedApprover: 'Hon. SK Chairperson',
                    barangayId: saved.tenant_id,
                    fileUrl: saved.file_url,
                  };
                  setLocalDocs(previous => [uploaded, ...previous]);
                  onAddDocument(uploaded);
                  setShowUploadDocModal(false);
                  setSelectedUploadFile(null);
                  setNewDocForm({ title: '', category: 'Resolutions', resolutionNumber: '', description: '', fileSize: '1.4 MB', designatedApprover: 'Hon. SK Chairperson' });
                } catch (error: any) {
                  setDocumentUploadError(error.message || 'Document upload failed.');
                } finally {
                  setIsUploadingDocument(false);
                }
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Document Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Executive Order No. 04 - SK Youth Council"
                  value={newDocForm.title}
                  onChange={(e) => setNewDocForm({ ...newDocForm, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#091d64]/20 focus:border-[#091d64]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Document File *</label>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                  required
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    if (file && file.size > 3 * 1024 * 1024) {
                      setDocumentUploadError('Maximum file size is 3MB. Please compress your file.');
                      setSelectedUploadFile(null);
                      return;
                    }
                    if (file && !['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png'].includes(file.type)) {
                      setDocumentUploadError('Only PDF, Word, JPG, and PNG files are allowed.');
                      setSelectedUploadFile(null);
                      return;
                    }
                    setSelectedUploadFile(file);
                    setDocumentUploadError('');
                  }}
                  className="block w-full text-xs"
                />
              </div>
              {documentUploadError && <p role="alert" className="text-xs text-rose-700">{documentUploadError}</p>}
              {documentUploadError && <p role="alert" className="text-xs text-rose-700">{documentUploadError}</p>}
              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isUploadingDocument}
                  onClick={() => setShowUploadDocModal(false)}
                  className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 max-w-md whitespace-normal break-words font-bold rounded-xl text-xs cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingDocument}
                  className="px-5 py-2 bg-[#091d64] hover:bg-[#122878] text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4 text-amber-400" />
                  {isUploadingDocument ? 'Uploading...' : 'Upload for Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* MOBILE BOTTOM NAVIGATION — Chairperson */}
      {/* Facebook Setup Guide FAB — appears only on Settings tab */}
      {activeMenu === 'settings' && (
        <button
          onClick={() => setShowFacebookGuide(true)}
          className="fixed bottom-24 right-4 z-40 bg-blue-500 hover:bg-blue-600 text-white rounded-full p-4 shadow-2xl cursor-pointer transition-all hover:scale-105"
          title="Facebook Setup Guide"
          aria-label="Open Facebook Setup Guide"
        >
          <HelpCircle className="w-6 h-6" />
        </button>
      )}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-2 py-1.5 flex justify-around items-center z-40 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        {([
          { id: 'dashboard',    label: 'Home',       Icon: LayoutDashboard },
          { id: 'youth',        label: 'Youth',      Icon: Users },
          { id: 'programs',     label: 'Programs',   Icon: ClipboardList },
          { id: 'restrictions', label: 'Restrict',   Icon: ShieldAlert },
          { id: 'profile',      label: 'Profile',    Icon: User },
        ] as const).map(({ id, label, Icon }) => {
          const isActive = activeMenu === id;
          return (
            <button
              key={id}
              onClick={() => { setActiveMenu(id); if (typeof setIsMobileMenuOpen === 'function') setIsMobileMenuOpen(false); }}
              className={`flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all cursor-pointer ${
                isActive ? 'text-[#091d64] font-extrabold bg-blue-50/80' : 'text-slate-400 font-medium hover:text-slate-600'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-[#091d64] scale-110' : 'text-slate-400'} transition-transform`} />
              <span className="text-[10px] mt-0.5 tracking-tight font-sans truncate max-w-[44px]">{label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center py-1 px-1 rounded-xl text-slate-400 font-medium hover:text-slate-600 cursor-pointer"
        >
          <Menu className="w-5 h-5 text-slate-400" />
          <span className="text-[10px] mt-0.5 tracking-tight font-sans">More</span>
        </button>
      </div>

      {showFacebookGuide && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[95vw] md:max-w-2xl mx-4 my-8 max-h-[90vh] overflow-y-auto p-6">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-black text-[#091d64]">Facebook Integration Guide</h3>
                <p className="text-xs text-slate-400 mt-0.5">6 steps to connect your SK Facebook Page to KABISIG</p>
              </div>
              <button onClick={() => setShowFacebookGuide(false)} className="p-1.5 hover:bg-slate-100 rounded-lg cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-4 text-xs text-slate-700">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <strong className="text-[#091d64] block mb-1">Prerequisites</strong>
                <p>You must be the Admin of the SK Facebook Page. A free Facebook Developer account is required.</p>
              </div>
              <div>
                <h4 className="font-bold text-[#091d64] mb-1">1. Create a Facebook Developer App</h4>
                <p>Go to <a href="https://developers.facebook.com/apps" target="_blank" className="text-blue-600 underline">developers.facebook.com/apps</a>, click Create App, choose Business type, name it KABISIG [Barangay].</p>
              </div>
              <div>
                <h4 className="font-bold text-[#091d64] mb-1">2. Add Facebook Login for Business</h4>
                <p>On the App Dashboard, go to Add Product, select Facebook Login for Business, complete the setup.</p>
              </div>
              <div>
                <h4 className="font-bold text-[#091d64] mb-1">3. Open Graph API Explorer</h4>
                <p>Visit <a href="https://developers.facebook.com/tools/explorer" target="_blank" className="text-blue-600 underline">Graph API Explorer</a>, select your App, click Generate Access Token.</p>
              </div>
              <div>
                <h4 className="font-bold text-[#091d64] mb-1">4. Grant Required Permissions</h4>
                <p>Add scopes: pages_manage_posts, pages_read_engagement, pages_show_list. Approve the request.</p>
              </div>
              <div>
                <h4 className="font-bold text-[#091d64] mb-1">5. Get Page Token and Page ID</h4>
                <p>Run GET /me/accounts in Graph API Explorer, find your SK Page, and copy both the Page Access Token and Page ID.</p>
              </div>
              <div>
                <h4 className="font-bold text-[#091d64] mb-1">6. Paste into KABISIG</h4>
                <p>Paste the Page ID and Page Access Token into the fields on this Settings page, then click Connect Facebook Page. Tokens expire after 60 days.</p>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg mt-4">
                <strong className="text-amber-800 block mb-1">Security Note</strong>
                <p className="text-amber-700">Your Page Access Token is stored securely in our encrypted database and is only visible to the Super Admin and your Barangay Chairperson.</p>
              </div>
            </div>
            <button onClick={() => setShowFacebookGuide(false)} className="w-full mt-6 py-3 bg-[#091d64] hover:bg-[#0a2578] text-white font-bold rounded-lg text-xs cursor-pointer">
              Got It
            </button>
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
      <PopupDialog notice={confirmMsg} onClose={() => setConfirmMsg(null)} />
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
