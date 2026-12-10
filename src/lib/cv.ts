import { cvRawParsed } from './data.ts';

export type Experience = {
  company: string;
  position: string;
  url?: string;
  start_date: string;
  end_date?: string;
  summary?: string;
};
export type Education = {
  institution: string;
  location?: string;
  url?: string;
  studyType: string;
  start_date: string;
  end_date?: string;
  area?: string;
};
export type Award = { title: string; date: string | number; awarder?: string; url?: string };
export type Certificate = {
  name: string;
  date: string | number;
  issuer?: string;
  url?: string;
};
export type ProjectItem = {
  name: string;
  summary?: string;
  highlights?: string[];
  start_date?: string;
  url?: string;
};
export type Course = { course: string; type: string; semester: string; url?: string };
export type CommunityItem = { label: string; details?: string };

type Raw = {
  cv: {
    name: string;
    email: string;
    matrix: string;
    summary: string;
    sections: {
      Experience: Experience[];
      Education: Education[];
      Languages: { name: string; summary: string }[];
      Awards: Award[];
      Certificates: Certificate[];
      Projects: ProjectItem[];
      Teaching: Course[];
      Community: CommunityItem[];
      Research: { bullet: string }[];
    };
  };
};

const raw = cvRawParsed as Raw;
export const cv = raw.cv;
export const sections = raw.cv.sections;

/**
 * The Experience entry with no end date — the job currently held. The home
 * page links its `url` as the office page rather than repeating the address,
 * which is already in `cv.yml`.
 */
export const currentPosition = raw.cv.sections.Experience.find((job) => !job.end_date);

/** "2020-12-01" → "Dec 2020"; a bare "2020" stays "2020". */
export function formatDate(value?: string | number): string {
  if (value == null) return '';
  const text = String(value);
  if (/^\d{4}$/.test(text)) return text;
  const match = /^(\d{4})-(\d{2})/.exec(text);
  if (!match) return text;
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(
    new Date(`${match[1]}-${match[2]}-01T00:00:00Z`),
  );
  return `${month} ${match[1]}`;
}

export const dateRange = (start?: string | number, end?: string | number) =>
  `${formatDate(start)} — ${end ? formatDate(end) : 'present'}`;

/**
 * `Education[].area` holds raw HTML like `<b>Thesis:</b> 'Some Title'`.
 * Pull the title out so the template does not need `set:html`.
 */
export function thesisOf(area?: string): string | undefined {
  if (!area) return undefined;
  const match = /['‘’"“](.+)['‘’"“]/.exec(area);
  return match
    ? match[1]
    : area
        .replace(/<[^>]+>/g, '')
        .replace(/^\s*Thesis:\s*/, '')
        .trim() || undefined;
}

/**
 * `Community[].details` mixes plain text and markdown links, separated by `;`.
 * Parsed into structured parts rather than pulling in a markdown renderer for
 * three strings.
 */
export type DetailPart = { text: string; url?: string };
export function parseDetails(details?: string): DetailPart[] {
  if (!details) return [];
  return details
    .split(';')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(chunk);
      return link ? { text: link[1], url: link[2] } : { text: chunk };
    });
}

/** Teaching assistantships are numerous and secondary; group them separately. */
export function splitExperience(items: Experience[]) {
  const isTA = (job: Experience) => job.position === 'Teaching Assistant';
  return { main: items.filter((job) => !isTA(job)), assistantships: items.filter(isTA) };
}

/**
 * A semester string → a sortable number, newest largest.
 *
 * Winter semesters are written `WS 26/27`, summer ones `SS 2026`, so a plain
 * four-digit match finds no year in a winter one and sorts every `WS` entry
 * below every `SS` entry. Both spellings are keyed on the year the semester
 * *starts*, which puts `WS 26/27` (October 2026) above `SS 2026` (April 2026)
 * and interleaves the two halves of each academic year.
 */
export function semesterKey(semester: string): number {
  const match = /(\d{4}|\d{2})/.exec(semester);
  if (!match) return 0;
  const year = match[1].length === 2 ? 2000 + Number(match[1]) : Number(match[1]);
  return year * 10 + (semester.startsWith('WS') ? 1 : 0);
}

/**
 * The semesterKey of the semester running on `date`, using KIT's terms:
 * summer April–September, winter October–March.
 */
export function runningSemesterKey(date: Date): number {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  if (month >= 10) return year * 10 + 1;
  if (month >= 4) return year * 10;
  return (year - 1) * 10 + 1;
}
