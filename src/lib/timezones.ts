export type TimezoneOption = {
  value: string;
  label: string;
  group: string;
};

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  {
    value: "Asia/Kolkata",
    label: "India Standard Time (Asia/Kolkata)",
    group: "India & South Asia",
  },
  { value: "Asia/Karachi", label: "Karachi (Asia/Karachi)", group: "India & South Asia" },
  { value: "Asia/Dhaka", label: "Dhaka (Asia/Dhaka)", group: "India & South Asia" },
  { value: "Asia/Kathmandu", label: "Kathmandu (Asia/Kathmandu)", group: "India & South Asia" },
  { value: "Asia/Colombo", label: "Colombo (Asia/Colombo)", group: "India & South Asia" },
  { value: "Asia/Tokyo", label: "Tokyo (Asia/Tokyo)", group: "Asia Pacific" },
  { value: "Asia/Seoul", label: "Seoul (Asia/Seoul)", group: "Asia Pacific" },
  { value: "Asia/Hong_Kong", label: "Hong Kong (Asia/Hong_Kong)", group: "Asia Pacific" },
  { value: "Asia/Singapore", label: "Singapore (Asia/Singapore)", group: "Asia Pacific" },
  { value: "Asia/Bangkok", label: "Bangkok (Asia/Bangkok)", group: "Asia Pacific" },
  { value: "Asia/Jakarta", label: "Jakarta (Asia/Jakarta)", group: "Asia Pacific" },
  { value: "Asia/Manila", label: "Manila (Asia/Manila)", group: "Asia Pacific" },
  { value: "Asia/Shanghai", label: "Shanghai (Asia/Shanghai)", group: "Asia Pacific" },
  { value: "Asia/Dubai", label: "Dubai (Asia/Dubai)", group: "Middle East" },
  { value: "Asia/Riyadh", label: "Riyadh (Asia/Riyadh)", group: "Middle East" },
  { value: "Asia/Jerusalem", label: "Jerusalem (Asia/Jerusalem)", group: "Middle East" },
  { value: "Asia/Tehran", label: "Tehran (Asia/Tehran)", group: "Middle East" },
  { value: "Europe/Istanbul", label: "Istanbul (Europe/Istanbul)", group: "Europe" },
  { value: "Europe/London", label: "London (Europe/London)", group: "Europe" },
  { value: "Europe/Paris", label: "Paris (Europe/Paris)", group: "Europe" },
  { value: "Europe/Berlin", label: "Berlin (Europe/Berlin)", group: "Europe" },
  { value: "Europe/Madrid", label: "Madrid (Europe/Madrid)", group: "Europe" },
  { value: "Europe/Rome", label: "Rome (Europe/Rome)", group: "Europe" },
  { value: "Europe/Amsterdam", label: "Amsterdam (Europe/Amsterdam)", group: "Europe" },
  { value: "Europe/Zurich", label: "Zurich (Europe/Zurich)", group: "Europe" },
  { value: "Europe/Stockholm", label: "Stockholm (Europe/Stockholm)", group: "Europe" },
  { value: "Europe/Warsaw", label: "Warsaw (Europe/Warsaw)", group: "Europe" },
  { value: "Africa/Cairo", label: "Cairo (Africa/Cairo)", group: "Africa" },
  { value: "Africa/Lagos", label: "Lagos (Africa/Lagos)", group: "Africa" },
  { value: "Africa/Johannesburg", label: "Johannesburg (Africa/Johannesburg)", group: "Africa" },
  { value: "Africa/Nairobi", label: "Nairobi (Africa/Nairobi)", group: "Africa" },
  { value: "America/Toronto", label: "Toronto (America/Toronto)", group: "Americas" },
  { value: "America/Vancouver", label: "Vancouver (America/Vancouver)", group: "Americas" },
  { value: "America/New_York", label: "New York (America/New_York)", group: "Americas" },
  { value: "America/Chicago", label: "Chicago (America/Chicago)", group: "Americas" },
  { value: "America/Denver", label: "Denver (America/Denver)", group: "Americas" },
  { value: "America/Los_Angeles", label: "Los Angeles (America/Los_Angeles)", group: "Americas" },
  { value: "America/Mexico_City", label: "Mexico City (America/Mexico_City)", group: "Americas" },
  { value: "America/Bogota", label: "Bogota (America/Bogota)", group: "Americas" },
  { value: "America/Sao_Paulo", label: "Sao Paulo (America/Sao_Paulo)", group: "Americas" },
  { value: "America/Buenos_Aires", label: "Buenos Aires (America/Buenos_Aires)", group: "Americas" },
  { value: "Australia/Sydney", label: "Sydney (Australia/Sydney)", group: "Oceania" },
  { value: "Australia/Melbourne", label: "Melbourne (Australia/Melbourne)", group: "Oceania" },
  { value: "Australia/Brisbane", label: "Brisbane (Australia/Brisbane)", group: "Oceania" },
  { value: "Australia/Perth", label: "Perth (Australia/Perth)", group: "Oceania" },
  { value: "Pacific/Auckland", label: "Auckland (Pacific/Auckland)", group: "Oceania" },
  { value: "UTC", label: "UTC", group: "UTC" },
];

export const TIMEZONE_VALUES = TIMEZONE_OPTIONS.map((option) => option.value);

export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function isSupportedTimeZone(value: string): boolean {
  return TIMEZONE_VALUES.includes(value) || isValidTimeZone(value);
}

export function timezoneOptionGroups(
  extra: Array<{ value: string; label: string }> = [],
): Array<{ group: string; options: Array<{ value: string; label: string }> }> {
  const groups: Array<{ group: string; options: Array<{ value: string; label: string }> }> = [];
  for (const option of TIMEZONE_OPTIONS) {
    const last = groups[groups.length - 1];
    if (last && last.group === option.group) {
      last.options.push({ value: option.value, label: option.label });
    } else {
      groups.push({
        group: option.group,
        options: [{ value: option.value, label: option.label }],
      });
    }
  }
  const extraOptions = extra.filter(
    (option) => !TIMEZONE_VALUES.includes(option.value),
  );
  if (extraOptions.length > 0) {
    groups.push({ group: "Detected", options: extraOptions });
  }
  return groups;
}
