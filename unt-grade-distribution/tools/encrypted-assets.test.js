import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { GradeData } from "@unt-grades/api";
import { findInstructorEntries, searchManifestEntries } from "../src/lib/manifest.ts";

const publicDirectory = path.resolve("public");
const encryptedDirectory = path.join(publicDirectory, "encrypted");
const blobsDirectory = path.join(encryptedDirectory, "blobs");

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

function assertMetadata(metadata, metadataFile) {
  assert.equal(
    typeof metadata,
    "object",
    `${metadataFile} must contain a JSON object`,
  );
  assert.notEqual(metadata, null, `${metadataFile} must contain a JSON object`);
  assert.equal(
    typeof metadata.iv,
    "string",
    `${metadataFile} must contain an iv string`,
  );
  assert.equal(Buffer.from(metadata.iv, "base64").length, 12, `${metadataFile} IV size`);
  assert.equal(
    typeof metadata.salt,
    "string",
    `${metadataFile} must contain a salt string`,
  );
  assert.equal(Buffer.from(metadata.salt, "base64").length, 16, `${metadataFile} salt size`);
  assert.equal(
    Number.isInteger(metadata.iterations),
    true,
    `${metadataFile} must contain integer iterations`,
  );
  assert.ok(
    metadata.iterations > 0 && metadata.iterations <= 1_000_000,
    `${metadataFile} PBKDF2 iterations exceed the supported range`,
  );
}

function normalizedInstructorToken(token) {
  if (typeof token !== "string") return null;
  const commaIndex = token.indexOf(",");
  if (commaIndex <= 0 || commaIndex === token.length - 1) return null;

  const lastName = token.slice(0, commaIndex).normalize("NFKC").trim().replace(/\s+/g, " ");
  const firstName = token.slice(commaIndex + 1).normalize("NFKC").trim().replace(/\s+/g, " ");
  if (!lastName || !firstName) return null;
  return `${lastName},${firstName}`.toLowerCase();
}

test("encrypted manifest and static assets stay in sync", async () => {
  const manifestPath = path.join(encryptedDirectory, "manifest.json");
  const manifest = await readJson(manifestPath);

  assert.equal(Array.isArray(manifest), true, "manifest must be an array");
  assert.ok(manifest.length > 0, "manifest must contain at least one entry");

  const ids = manifest.map((entry, index) => {
    assert.equal(
      typeof entry?.id,
      "string",
      `manifest entry ${index} must contain an id string`,
    );
    assert.match(entry.id, /^[a-f0-9]{32}\.bin$/, `invalid manifest id: ${entry.id}`);
    return entry.id;
  });
  const uniqueIds = new Set(ids);
  assert.equal(uniqueIds.size, ids.length, "manifest ids must be unique");

  const expectedFiles = new Set();
  for (const id of ids) {
    const metadataFile = id.replace(/\.bin$/, ".meta.json");
    expectedFiles.add(id);
    expectedFiles.add(metadataFile);
    const metadata = await readFile(path.join(blobsDirectory, metadataFile));
    assert.ok(metadata.length <= 4096, `${metadataFile} exceeds the reader limit`);
    assertMetadata(JSON.parse(metadata.toString("utf8")), metadataFile);
    const blob = await readFile(path.join(blobsDirectory, id));
    assert.ok(blob.length > 16 && blob.length <= 1024 * 1024, `${id} ciphertext size`);
  }

  const actualFiles = new Set(await readdir(blobsDirectory));
  assert.deepEqual(
    [...actualFiles].sort(),
    [...expectedFiles].sort(),
    "blob directory must contain exactly one blob and metadata file per manifest entry",
  );
});

test("current instructor fan-out remains exact and bounded", async () => {
  const manifest = await readJson(path.join(encryptedDirectory, "manifest.json"));
  const heEntries = findInstructorEntries(manifest, "Yanyan", "He");

  assert.equal(heEntries.length, 2, "He,Yanyan must select exactly two current course entries");
  assert.ok(
    heEntries.every((entry) => entry.tokens.slice(2).includes("He,Yanyan")),
    "every selected He,Yanyan entry must carry its exact full instructor token",
  );
  assert.equal(heEntries.length * 2, 4, "He,Yanyan must require only two blob/meta pairs");

  const entriesByInstructor = new Map();
  for (const entry of manifest) {
    const namesInEntry = new Set(
      entry.tokens.slice(2).map(normalizedInstructorToken).filter(Boolean),
    );
    for (const name of namesInEntry) {
      const entries = entriesByInstructor.get(name) || new Set();
      entries.add(entry.id);
      entriesByInstructor.set(name, entries);
    }
  }

  const worstCaseAssetRequests = Math.max(
    ...Array.from(entriesByInstructor.values(), (entries) => entries.size * 2),
  );
  assert.ok(worstCaseAssetRequests < 100, `worst current instructor fan-out is ${worstCaseAssetRequests} asset requests`);
});

test("MCP and browser searches agree on ranking and paths in the deployed manifest", async () => {
  const manifest = await readJson(path.join(encryptedDirectory, "manifest.json"));
  const data = new GradeData(encryptedDirectory);
  for (const query of ["CSCE", "csce 10", "ｍａｔｈ", "english", "SCIENCE", "He", " yanyan he ", "he , ya", "O'", "éa", "zzzzzz"]) {
    const browser = searchManifestEntries(manifest, query);
    assert.deepEqual(JSON.parse(await data.search(query)), {
      courses: browser.courses.map(({ prefix, number, title }) => ({
        prefix, number, title, path: `/course/${encodeURIComponent(prefix)}/${encodeURIComponent(number)}`,
      })),
      instructors: browser.instructors.map(({ id, firstName, lastName }) => ({
        firstName, lastName, path: `/instructor/${id}`,
      })),
    }, query);
  }
});
