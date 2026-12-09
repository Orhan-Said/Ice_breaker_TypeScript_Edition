import { z } from "zod";
import { ProviderError } from "../errors.js";
import type { Position, Profile, ProfileProvider, School } from "../types.js";

export interface ReverseContactOptions {
  apiKey: string;
  /** Defaults to https://api.reversecontact.com/v2. */
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const loose = <T extends z.ZodType>(schema: T) => schema.nullish().catch(undefined);

const DatePart = z.union([
  z.string(),
  z.number(),
  z.object({ year: z.number().nullish(), month: z.number().nullish() }).loose(),
]);

const StartEnd = z
  .object({ start: DatePart.nullish(), end: DatePart.nullish() })
  .loose()
  .nullish()
  .catch(undefined);

const PersonData = z
  .object({
    linkedinUrl: loose(z.string()),
    firstName: loose(z.string()),
    lastName: loose(z.string()),
    headline: loose(z.string()),
    summary: loose(z.string()),
    photoUrl: loose(z.string()),
    location: loose(z.object({ rawLocation: z.string().nullish() }).loose()),
    experience: loose(
      z.array(
        z
          .object({
            title: z.string().nullish(),
            companyName: z.string().nullish(),
            startEndDate: StartEnd,
          })
          .loose()
      )
    ),
    education: loose(
      z.array(
        z
          .object({
            schoolName: z.string().nullish(),
            degreeName: z.string().nullish(),
            fieldOfStudy: z.string().nullish(),
          })
          .loose()
      )
    ),
    // The docs type `skills` as a string but show an array; accept both.
    skills: loose(z.union([z.array(z.union([z.string(), z.object({ name: z.string() })])), z.string()])),
  })
  .loose();

const FetchPersonResponse = z
  .object({ success: z.boolean().optional(), data: PersonData.nullish() })
  .loose();

function formatDatePart(part: z.infer<typeof DatePart> | null | undefined): string | undefined {
  if (part === null || part === undefined) return undefined;
  if (typeof part === "string" || typeof part === "number") return String(part);
  return part.year ? String(part.year) : undefined;
}

function formatPeriod(range: z.infer<typeof StartEnd>): string | undefined {
  if (!range) return undefined;
  const start = formatDatePart(range.start);
  const end = formatDatePart(range.end) ?? "now";
  return start ? `${start} to ${end}` : undefined;
}

function toSkills(skills: z.infer<typeof PersonData>["skills"]): string[] {
  if (!skills) return [];
  if (typeof skills === "string") {
    return skills.split(",").map((s) => s.trim()).filter(Boolean);
  }
  return skills.map((s) => (typeof s === "string" ? s : s.name)).filter(Boolean);
}

export function toProfile(data: z.infer<typeof PersonData>, requestedUrl: string): Profile {
  const fullName = [data.firstName, data.lastName].filter(Boolean).join(" ").trim();
  const experience: Position[] = (data.experience ?? [])
    .filter((e) => e.title || e.companyName)
    .slice(0, 6)
    .map((e) => ({
      title: e.title ?? "",
      company: e.companyName ?? "",
      period: formatPeriod(e.startEndDate),
    }));
  const education: School[] = (data.education ?? [])
    .filter((e) => e.schoolName)
    .slice(0, 4)
    .map((e) => ({
      school: e.schoolName as string,
      degree: e.degreeName ?? undefined,
      field: e.fieldOfStudy ?? undefined,
    }));
  return {
    fullName: fullName || "Unknown name",
    profileUrl: data.linkedinUrl ?? requestedUrl,
    headline: data.headline ?? undefined,
    summary: data.summary ?? undefined,
    location: data.location?.rawLocation ?? undefined,
    pictureUrl: data.photoUrl ?? undefined,
    experience,
    education,
    skills: toSkills(data.skills).slice(0, 15),
  };
}

/**
 * Reverse Contact person fetch: `POST /v2/fetch/persons` with
 * `Authorization: Bearer <key>` and a JSON body `{"url": "<profile url>"}`.
 * Docs: https://docs.reversecontact.com/endpoints/fetch-profile
 * Scrapin.io, which the original README named, is now part of Reverse Contact
 * (https://www.scrapin.io/pricing). A 404 means no profile and costs no credit.
 */
export function createReverseContactProfiles(options: ReverseContactOptions): ProfileProvider {
  const baseUrl = (options.baseUrl ?? "https://api.reversecontact.com/v2").replace(/\/+$/, "");
  const doFetch = options.fetch ?? fetch;
  return {
    name: "reversecontact",
    async getProfile(profileUrl: string): Promise<Profile | null> {
      let response: Response;
      try {
        response = await doFetch(`${baseUrl}/fetch/persons`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ url: profileUrl }),
          signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
        });
      } catch (cause) {
        throw new ProviderError("reversecontact", "request failed", undefined, { cause });
      }
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new ProviderError("reversecontact", `HTTP ${response.status}`, response.status);
      }
      const parsed = FetchPersonResponse.safeParse(await response.json());
      if (!parsed.success) throw new ProviderError("reversecontact", "unexpected response shape");
      if (!parsed.data.data) return null;
      return toProfile(parsed.data.data, profileUrl);
    },
  };
}
