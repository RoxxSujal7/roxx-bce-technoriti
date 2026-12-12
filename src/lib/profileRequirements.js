export const YEAR_OF_STUDY_OPTIONS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

export const TSHIRT_SIZE_OPTIONS = [
  { value: 'XS', label: 'XS (Extra Small)' },
  { value: 'S', label: 'S (Small)' },
  { value: 'M', label: 'M (Medium)' },
  { value: 'L', label: 'L (Large)' },
  { value: 'XL', label: 'XL (Extra Large)' },
  { value: 'XXL', label: 'XXL (Double XL)' },
];

export const TSHIRT_SIZE_VALUES = TSHIRT_SIZE_OPTIONS.map((o) => o.value);

export const PROFILE_REQUIRED_FIELDS = [
  {
    key: 'full_name',
    inputId: 'dash-full-name',
    label: 'Full Name',
    check: (v) => String(v || '').trim().length >= 2,
  },
  {
    key: 'roll_number',
    inputId: 'dash-roll-number',
    label: 'College Registration Number',
    check: (v) => String(v || '').trim().length >= 2,
  },
  {
    key: 'phone',
    inputId: 'dash-phone',
    label: 'Phone (10 digits)',
    check: (v) => /^\d{10}$/.test(String(v || '').replace(/\D/g, '')),
  },
  {
    key: 'branch',
    inputId: 'dash-branch',
    label: 'Branch',
    check: (v) => String(v || '').trim().length >= 2,
  },
  {
    key: 'year_of_study',
    inputId: 'dash-year-of-study',
    label: 'Year of Study',
    check: (v) => YEAR_OF_STUDY_OPTIONS.includes(String(v || '').trim()),
  },
  {
    key: 'tshirt_size',
    inputId: 'dash-tshirt-size',
    label: 'Your T-Shirt Size',
    check: (v) => TSHIRT_SIZE_VALUES.includes(String(v || '').trim().toUpperCase()),
  },
  {
    key: 'college',
    inputId: 'dash-college',
    label: 'College',
    check: (v) => String(v || '').trim().length >= 2,
  },
];

export function getMissingProfileFields(source) {
  const data = source || {};
  return PROFILE_REQUIRED_FIELDS.filter((field) => !field.check(data[field.key]));
}

export function isProfileComplete(profile) {
  return Boolean(profile) && getMissingProfileFields(profile).length === 0;
}
