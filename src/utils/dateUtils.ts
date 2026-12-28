/**
 * Date utility functions for converting between ISO strings and local timezone formats
 */

/**
 * Convert ISO date string (UTC) to local timezone "YYYY/MM/DD HH:MM" for DateTimeField
 * This displays the date and time in the user's local timezone
 *
 * @param isoDate - ISO 8601 date string (e.g., "2024-01-24T12:00:00.000Z")
 * @returns Local date string in "YYYY/MM/DD HH:MM" format, or empty string if invalid
 */
export function formatDateForInput(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  try {
    const date = new Date(isoDate);
    if (isNaN(date.getTime())) return '';
    // Get local date and time components (not UTC)
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}/${month}/${day} ${hours}:${minutes}`;
  } catch {
    return '';
  }
}

/**
 * Convert local timezone date string to UTC ISO string for API
 * Supports multiple formats: "yyyy-MM-dd", "yyyy/MM/dd", "yyyy/MM/dd HH:mm"
 *
 * @param dateStr - Local date string
 * @returns UTC ISO string, null if empty, or undefined if not provided
 */
export function formatDateForApi(dateStr: string | null | undefined): string | null | undefined {
  if (dateStr === '' || dateStr === null || dateStr === undefined) {
    return dateStr === '' ? null : dateStr;
  }
  try {
    let date: Date;

    // Format: "yyyy-MM-dd" (from input[type="date"])
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      date = new Date(dateStr + 'T00:00:00');
    }
    // Format: "yyyy/MM/dd HH:mm" (from date-time picker)
    else if (/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/.test(dateStr)) {
      // Convert "2024/03/07 00:00" -> "2024-03-07T00:00:00"
      const normalized = dateStr.replace(/\//g, '-').replace(' ', 'T') + ':00';
      date = new Date(normalized);
    }
    // Format: "yyyy/MM/dd"
    else if (/^\d{4}\/\d{2}\/\d{2}$/.test(dateStr)) {
      const normalized = dateStr.replace(/\//g, '-');
      date = new Date(normalized + 'T00:00:00');
    } else {
      date = new Date(dateStr);
    }

    if (isNaN(date.getTime())) {
      return null;
    }

    // Convert to UTC ISO string
    return date.toISOString();
  } catch {
    return null;
  }
}

/**
 * Format a date string or ISO string to YYYY-MM-DD
 * Returns null for null/undefined/empty/invalid values
 */
export function formatDateISO(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  try {
    const d = new Date(value);
    if (isNaN(d.getTime())) return null;
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return null;
  }
}

/**
 * Compare two date strings for equality, ignoring seconds
 * Compares local timezone date and time (YYYY/MM/DD HH:MM)
 *
 * @param date1 - First date (ISO or local format)
 * @param date2 - Second date (ISO or local format)
 * @returns true if dates are different, false if same (treats null/undefined/"" as equal)
 */
export function isDateDifferent(
  date1: string | null | undefined,
  date2: string | null | undefined
): boolean {
  // Helper to extract local date-time string (YYYY/MM/DD HH:MM)
  const extractLocalDateTime = (d: string | null | undefined): string => {
    if (!d) return '';
    try {
      const date = new Date(d);
      if (isNaN(date.getTime())) return '';
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      return `${year}/${month}/${day} ${hours}:${minutes}`;
    } catch {
      return '';
    }
  };

  const dt1 = extractLocalDateTime(date1);
  const dt2 = extractLocalDateTime(date2);
  return dt1 !== dt2;
}
