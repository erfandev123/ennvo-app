export interface ApplySubmissionInput {
  name?: unknown;
  email?: unknown;
  applicationType?: unknown;
  skillTrack?: unknown;
  experienceLevel?: unknown;
  skills?: unknown;
  portfolioUrl?: unknown;
  availability?: unknown;
  message?: unknown;
}

export interface NormalizedApplySubmission {
  name: string;
  email: string;
  applicationType: 'work' | 'partnership';
  skillTrack: string;
  experienceLevel: string;
  skills: string;
  portfolioUrl: string;
  availability: string;
  message: string;
}

export type ApplyValidationResult =
  | { ok: true; data: NormalizedApplySubmission }
  | { ok: false; error: string };

export const ALLOWED_SKILL_TRACKS = [
  'Engineering & Web Dev',
  'UI/UX & Product Design',
  'Creators & Reels Partners',
  'Trust, Safety & Moderation',
  'Growth & Brand Partnerships',
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateApplySubmission(input: ApplySubmissionInput | null | undefined): ApplyValidationResult {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid application payload.' };
  }

  const name = String(input.name ?? '').trim().slice(0, 100);
  const email = String(input.email ?? '').trim().toLowerCase().slice(0, 140);
  const rawType = String(input.applicationType ?? 'work').trim().toLowerCase();
  const applicationType: 'work' | 'partnership' = rawType === 'partnership' ? 'partnership' : 'work';
  const skillTrack = String(input.skillTrack ?? '').trim().slice(0, 80);
  const experienceLevel = String(input.experienceLevel ?? 'Intermediate (1–3 yrs)').trim().slice(0, 60);
  const skills = String(input.skills ?? '').trim().slice(0, 240);
  const portfolioUrl = String(input.portfolioUrl ?? '').trim().slice(0, 300);
  const availability = String(input.availability ?? 'Flexible').trim().slice(0, 60);
  const message = String(input.message ?? '').trim().slice(0, 2500);

  if (name.length < 2) {
    return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!skillTrack) {
    return { ok: false, error: 'Please choose your primary skill track.' };
  }
  if (skills.length < 2) {
    return { ok: false, error: 'Please list at least one key skill or area of focus.' };
  }
  if (portfolioUrl && !isSafeHttpUrl(portfolioUrl)) {
    return { ok: false, error: 'Portfolio link must start with http:// or https://.' };
  }
  if (message.length < 20) {
    return { ok: false, error: 'Please tell us a bit more about your skills or proposal (at least 20 characters).' };
  }

  return {
    ok: true,
    data: {
      name,
      email,
      applicationType,
      skillTrack,
      experienceLevel,
      skills,
      portfolioUrl,
      availability,
      message,
    },
  };
}

export function generateApplicationId(now: Date = new Date()): string {
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return `APP-${datePart}-${suffix}`;
}
