import type { GradeCounts } from "./grades";
import {
  compactCourseCode, findInstructorEntries, instructorKey, normalizeText, searchManifestEntries,
  type ManifestEntry, type SearchResult,
} from "./manifest";
import type { SpotSummary } from "./spot";

export type EncryptedSection = {
  sectionNumber: string;
  instructor: { firstName: string; lastName: string };
  year: string | null;
  term: string | null;
  grades: GradeCounts;
  spot?: SpotSummary;
};

export type EncryptedCourse = {
  prefix: string;
  number: string;
  title: string;
  sections: EncryptedSection[];
};

export function sectionHasGrades(section: EncryptedSection) {
  const { A, B, C, D, F, P, NP, W, I } = section.grades;
  return A + B + C + D + F + P + NP + W + I > 0;
}

const COURSE_DATA_KEY_ERROR = "Course data key is missing or invalid for this deployment";

class RetryableDataError extends Error {}

function transientResponseError(response: Response) {
  if (response.status !== 429 && response.status < 500) return null;

  const retryAfter = response.headers.get("Retry-After")?.trim();
  let retrySeconds: number | null = null;
  if (retryAfter) {
    const seconds = /^\d+$/.test(retryAfter)
      ? Number(retryAfter)
      : (Date.parse(retryAfter) - Date.now()) / 1000;
    if (Number.isFinite(seconds) && seconds > 0) retrySeconds = Math.ceil(seconds);
  }

  const reason = response.status === 429
    ? "Too many course data requests."
    : "Course data is temporarily unavailable.";
  const retry = retrySeconds === null
    ? "Please try again later."
    : `Please try again in ${retrySeconds} ${retrySeconds === 1 ? "second" : "seconds"}.`;
  return new RetryableDataError(`${reason} ${retry}`);
}

type ManifestRequest = () => Promise<Response>;

function getClientDataKey() {
  const configured = process.env.NEXT_PUBLIC_DATA_KEY?.trim();
  if (configured) return configured;

  throw new Error(COURSE_DATA_KEY_ERROR);
}

function b64ToArrayBuffer(b64: string) {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function createManifestLoader(request: ManifestRequest = () => fetch("/encrypted/manifest.json")) {
  let manifestPromise: Promise<ManifestEntry[]> | null = null;

  return function loadManifest(): Promise<ManifestEntry[]> {
    if (!manifestPromise) {
      manifestPromise = Promise.resolve()
        .then(request)
        .then(async (response) => {
          const transientError = transientResponseError(response);
          if (transientError) throw transientError;
          if (!response.ok) throw new Error("Failed to load manifest");

          const manifest = await response.json();
          if (!Array.isArray(manifest)) throw new Error("Manifest must be an array");
          return manifest as ManifestEntry[];
        });

      void manifestPromise.catch(() => {
        manifestPromise = null;
      });
    }

    return manifestPromise;
  };
}

export const fetchManifest = createManifestLoader();

async function deriveKeyFromPassphrase(passphrase: string, salt: ArrayBuffer, iterations: number) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), { name: 'PBKDF2' }, false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  return key;
}

export async function decryptBlob(blobId: string, passphrase?: string) {
  const [blobRes, metaRes] = await Promise.all([
    fetch(`/encrypted/blobs/${blobId}`),
    fetch(`/encrypted/blobs/${blobId.replace(/\.bin$/, '.meta.json')}`),
  ]);
  const transientError = transientResponseError(blobRes) ?? transientResponseError(metaRes);
  if (transientError) throw transientError;
  if (!blobRes.ok || !metaRes.ok) throw new Error('Failed to fetch blob or metadata');

  const meta = await metaRes.json();
  const iv = b64ToArrayBuffer(meta.iv);
  const salt = b64ToArrayBuffer(meta.salt);
  const iterations = meta.iterations || 200000;

  const effectivePassphrase = passphrase ?? getClientDataKey();
  const key = await deriveKeyFromPassphrase(effectivePassphrase, salt, iterations);

  const cipherBuffer = await blobRes.arrayBuffer();

  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(iv) }, key, cipherBuffer);
  const text = new TextDecoder().decode(plainBuf);
  return JSON.parse(text);
}

export async function searchManifest(q: string): Promise<SearchResult> {
  if (normalizeText(q).length < 2) return { courses: [], instructors: [] };
  return searchManifestEntries(await fetchManifest(), q);
}

export async function loadCourseByCode(prefix: string, number: string, passphrase?: string): Promise<EncryptedCourse | null> {
  const manifest = await fetchManifest();
  const requestedCode = compactCourseCode(`${prefix} ${number}`);
  const entry = manifest.find((item) => compactCourseCode(`${item.preview.prefix} ${item.preview.number}`) === requestedCode);
  if (!entry) return null;

  try {
    const course = (await decryptBlob(entry.id, passphrase)) as EncryptedCourse;
    const sections = course.sections.filter(sectionHasGrades);
    if (sections.length === 0) return null;

    return { ...course, sections };
  } catch (error) {
    if (isCourseDataKeyError(error)) {
      throw new Error(COURSE_DATA_KEY_ERROR);
    }
    throw error;
  }
}

function isCourseDataKeyError(error: unknown) {
  if (error instanceof Error && error.message === COURSE_DATA_KEY_ERROR) return true;
  return error instanceof DOMException && error.name === "OperationError";
}

export async function loadInstructorSections(firstName: string, lastName: string, passphrase?: string) {
  const targetKey = instructorKey(firstName, lastName);
  if (!targetKey) return [];

  const manifest = await fetchManifest();
  const matchingEntries = findInstructorEntries(manifest, firstName, lastName);
  const courses = await Promise.all(
    matchingEntries.map(async (entry) => {
      try {
        return (await decryptBlob(entry.id, passphrase)) as EncryptedCourse;
      } catch (error) {
        if (error instanceof RetryableDataError) throw error;
        if (isCourseDataKeyError(error)) throw new Error(COURSE_DATA_KEY_ERROR);
        return null;
      }
    })
  );

  const sections: Array<EncryptedSection & { course: { prefix: string; number: string; title: string } }> = [];

  for (const course of courses) {
    if (!course) continue;

    for (const section of course.sections) {
      if (instructorKey(section.instructor.firstName, section.instructor.lastName) === targetKey && sectionHasGrades(section)) {
        sections.push({
          ...section,
          course: { prefix: course.prefix, number: course.number, title: course.title },
        });
      }
    }
  }

  return sections;
}
