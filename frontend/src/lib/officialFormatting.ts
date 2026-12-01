export interface OfficialNameSource {
  full_name?: string | null;
  name?: string | null;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  suffix?: string | null;
  sex?: string | null;
  gender_title?: string | null;
  role_id?: number | string | null;
  official_role?: string | null;
  position?: string | null;
}

const warnedMissingSexRoles = new Set<string>();

export function formatOfficialName(user: OfficialNameSource | null | undefined): string;
export function formatOfficialName(
  name: string | null | undefined,
  sex?: string | null,
  roleId?: number | string | null,
  position?: string | null
): string;
export function formatOfficialName(
  nameOrUser: string | null | undefined | OfficialNameSource,
  sex?: string | null,
  roleId?: number | string | null,
  position?: string | null
): string {
  const user = typeof nameOrUser === 'object' && nameOrUser !== null ? nameOrUser : null;
  if (nameOrUser == null) return 'Unassigned';
  const discreteName = user
    ? [user.first_name, user.middle_name, user.last_name, user.suffix]
      .map(value => String(value || '').trim())
      .filter(Boolean)
      .join(' ')
    : '';
  const rawName = String(discreteName || user?.full_name || user?.name || nameOrUser || '').trim();
  if (!rawName) return user ? 'Unnamed Official' : 'Unassigned';

  const normalizedName = rawName.toLowerCase();
  if (normalizedName.includes('pending')) return 'Pending Invitation';
  if (['sk chairperson', 'hon. sk chairperson', 'hon. sk kagawad'].includes(normalizedName)) {
    return 'Pending Invitation';
  }

  const cleanName = rawName.replace(/^(?:(?:Hon\.|Mr\.\/Ms\.|Mr\.|Ms\.|Mrs\.)\s*)+/i, '').trim();
  const biologicalSex = String(user?.sex ?? sex ?? '').trim().toLowerCase();
  const officialPosition = String(user?.official_role || user?.position || position || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  const effectiveRoleId = user?.role_id ?? roleId;
  const numericRoleId = Number(effectiveRoleId);

  if (
    numericRoleId === 1
    || numericRoleId === 2
    || (numericRoleId === 3 && officialPosition === 'sk kagawad')
  ) {
    return `Hon. ${cleanName}`;
  }

  const isAppointedOfficial = numericRoleId === 3
    && ['sk secretary', 'sk treasurer'].includes(officialPosition);
  if (isAppointedOfficial || numericRoleId === 4) {
    if (!biologicalSex) {
      const warningRole = isAppointedOfficial ? officialPosition : 'youth constituent';
      if (!warnedMissingSexRoles.has(warningRole)) {
        console.warn(`Missing resident_profile.sex for ${warningRole}; defaulting display title to Mr.`);
        warnedMissingSexRoles.add(warningRole);
      }
    }
    return `${biologicalSex === 'female' ? 'Ms.' : 'Mr.'} ${cleanName}`;
  }

  return cleanName;
}

export const formatDisplayName = formatOfficialName;

export function getFormattedName(user: OfficialNameSource): string {
  return formatOfficialName(user);
}
