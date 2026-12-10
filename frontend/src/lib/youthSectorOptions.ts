export const YOUTH_SECTOR_OPTIONS = [
  { value: 'In-School Youth', label: 'In-School Youth' },
  { value: 'Out-of-School Youth', label: 'Out-of-School Youth (OSY)' },
  { value: 'Working Youth', label: 'Working Youth' },
  { value: 'Youth with Special Needs / PWD', label: 'Youth with Special Needs / PWD' },
  { value: 'Solo Parent Youth', label: 'Solo Parent Youth' },
  { value: 'Indigenous Youth', label: 'Indigenous Youth' },
] as const;

export function getYouthSectorDisplay(youthSector: unknown, employmentStatus: unknown): string {
  const sector = String(youthSector ?? '').trim();
  if (sector && sector.toLowerCase() !== 'not provided') return sector;

  switch (String(employmentStatus ?? '').trim().toLowerCase()) {
    case 'student':
      return 'In-School Youth';
    case 'employed':
    case 'working student':
      return 'Working Youth';
    case 'unemployed':
    case 'self-employed':
      return 'Out-of-School Youth';
    default:
      return 'Not Specified';
  }
}
