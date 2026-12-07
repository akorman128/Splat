export const MAX_PROFILE_BATCH = 10;

export const MAX_MEETING_NOTES_LENGTH = 10_000;

export const COMPANY_PAGE_SIZE = 50;

export const PROFILE_STATUS_COLUMNS =
  "source, source_meeting_id, profiled_at, source_updated_at, met_at";

export type ProfileStatus = {
  source: string;
  source_meeting_id: string;
  profiled_at: string | null;
  source_updated_at: string | null;
  met_at: string | null;
};

export const COMPANY_COLUMNS =
  "source, source_meeting_id, company, people, blurb, industries, notes, title, met_at";

export type CompanyRow = {
  source: string;
  source_meeting_id: string;
  company: string;
  people: string[];
  blurb: string | null;
  industries: string[];
  notes: string;
  title: string | null;
  met_at: string;
  meeting_id: string | null;
};

export type CompanyPage = { rows: CompanyRow[]; nextOffset: number | null };
