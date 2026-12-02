const clinicIndustries = new Set(['clinic', 'hospital', 'healthcare', 'polyclinic', 'pharmacy']);

export function isClinicIndustry(industry: string | undefined): boolean {
  return clinicIndustries.has(industry?.trim().toLowerCase() ?? '');
}
