import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { createServer as tcpServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "grades-load-"));
const rounds = 5;
const clients = 16;
const cold = 32;
const courseCount = rounds * cold + 1;
const env = {
  HOME: process.env.HOME, PATH: process.env.PATH, NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_DATA_KEY: "load-test-local", HOSTNAME: "127.0.0.1",
};
const readJson = path => JSON.parse(readFileSync(path, "utf8"));

function prepare(source, label) {
  const cwd = join(scratch, label);
  mkdirSync(cwd);
  for (const file of ["package.json", "package-lock.json", "src", "next.config.ts", "tsconfig.json", "postcss.config.mjs", "tools", "rust"]) {
    if (existsSync(join(source, file))) cpSync(join(source, file), join(cwd, file), {
      recursive: true, filter: path => path !== join(source, "rust/target"),
    });
  }
  const npm = (...args) => execFileSync("npm", args, { cwd, env, stdio: ["ignore", 2, 2] });
  npm("ci", "--no-fund", "--no-audit");
  const data = join(cwd, "public/encrypted");
  const fixture = join(scratch, "encrypted");
  if (!existsSync(fixture)) {
    mkdirSync(join(cwd, "prisma/data"), { recursive: true });
    const rows = ["COURSE NAME,SECTION NUMBER,TEACHER NAME,YEAR,TERM,A,B,C,D,F,P,NP,W,I"];
    for (let i = 0; i < courseCount; i++) {
      const course = `LOAD ${7000 + i} - Local fixture ${i}`;
      rows.push(`${course},001,"Fixture,Ada",2026,Spring,3,1,0,0,0,0,0,0,0`,
        `${course},002,"Fixture,Lee",2025,Fall,0,2,2,0,0,0,0,0,0`);
    }
    writeFileSync(join(cwd, "prisma/data/grades.csv"), rows.join("\n"));
    env.MASTER_PASSPHRASE = env.NEXT_PUBLIC_DATA_KEY;
    npm("run", "encrypt");
    delete env.MASTER_PASSPHRASE;
    const catalog = readJson(join(app, "public/encrypted/manifest.json"));
    cpSync(join(app, "public/encrypted/blobs"), join(data, "blobs"), { recursive: true });
    const manifest = join(data, "manifest.json");
    writeFileSync(manifest, JSON.stringify([...catalog, ...readJson(manifest)]));
    renameSync(data, fixture);
  }
  cpSync(fixture, data, { recursive: true });
  appendFileSync(join(cwd, "next.config.ts"), '\nnextConfig.output = "standalone";\n');
  npm("run", "build");
  const runtime = join(scratch, label + "-runtime");
  renameSync(join(cwd, ".next/standalone"), runtime);
  return runtime;
}

let serviceError;
let charges = 0;
let inserts = 0;
let decision = [1, 10, 0];
const row = {
  search_kind: "instructor", source: "site", raw_query: null, normalized_query: null,
  course_prefix: null, course_number: null, course_title: null, result_count_courses: 0, result_count_instructors: 1,
};

function localServices() {
  execFileSync("openssl", ["req", "-x509", "-nodes", "-newkey", "rsa:2048", "-days", "1",
    "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1",
    "-keyout", "key.pem", "-out", "cert.pem"], { cwd: scratch, stdio: "ignore" });
  const key = readFileSync(join(scratch, "key.pem"));
  const cert = readFileSync(join(scratch, "cert.pem"));
  async function handle(req, res) {
    let text = "";
    for await (const chunk of req) text += chunk;
    assert.equal(req.method, "POST");
    assert.equal(req.headers.authorization, "Bearer local");
    if (req.url === "/redis") {
      assert.equal(JSON.parse(text)[0], "EVAL");
      charges++;
      res.end(JSON.stringify({ result: decision }));
    } else {
      assert.equal(req.url, "/rest/v1/search_events");
      assert.deepEqual(JSON.parse(text), row);
      inserts++;
      res.writeHead(201).end();
    }
  }

  return createServer({ key, cert }, (req, res) => {
    handle(req, res).catch(error => {
      serviceError ??= error;
      res.writeHead(500).end();
    });
  });
}

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function launch(cwd, base, label, limits) {
  const socket = tcpServer();
  const port = await listen(socket);
  await new Promise(resolve => socket.close(resolve));
  const child = spawn(process.execPath, ["server.js"], {
    cwd, stdio: ["ignore", 2, 2], env: {
      ...env, PORT: String(port), NODE_EXTRA_CA_CERTS: join(scratch, "cert.pem"),
      ...limits, RATE_LIMIT_TRUSTED_IP_HEADER: "x-client-ip", RATE_LIMIT_REDIS_REST_URL: base + "/redis",
      RATE_LIMIT_REDIS_REST_TOKEN: "local", SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: "local",
    },
  });
  servers.push(child);
  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw Error("Standalone build stopped");
    if ((await fetch(url + "/robots.txt").catch(() => null))?.ok) return { url, label, pid: child.pid };
    await delay(100);
  }
  throw Error("Standalone build did not start");
}

const headers = { "x-client-ip": "192.0.2.1", "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
const post = body => ({ method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });

async function rpc(url, id, name, args) {
  const response = await fetch(url + "/api/mcp", post({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }));
  assert.equal(response.status, 200);
  const text = await response.text();
  const message = JSON.parse(text.split("\n").find(line => line.startsWith("data: ")).slice(6));
  assert.equal(message.id, id);
  assert.equal(message.error, undefined);
  assert.ok(!message.result.isError, message.result.content[0].text);
  assert.deepEqual(JSON.parse(message.result.content[0].text), message.result.structuredContent);
  return message.result.structuredContent;
}

async function run({ url, label }, name, count, work, round) {
  const samples = [];
  const errors = [];
  const before = { charges, inserts };
  let next = 0;
  const start = performance.now();
  await Promise.all(Array.from({ length: clients }, async () => {
    while (next < count) {
      const i = next++;
      const begin = performance.now();
      try {
        await work(url, i);
        samples.push(performance.now() - begin);
      } catch (error) {
        errors.push(error);
      }
    }
  }));
  const elapsed = performance.now() - start;
  samples.sort((a, b) => a - b);
  const percentile = p => samples[Math.ceil(p * samples.length) - 1];
  console.log(JSON.stringify({
    label, name, round, clients, ok: samples.length, errors: errors.length, charges: charges - before.charges,
    writes: inserts - before.inserts, rps: samples.length * 1000 / elapsed,
    p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
  }));
  if (serviceError) throw serviceError;
  if (errors.length) throw errors[0];
  assert.equal(charges - before.charges, count);
  assert.equal(inserts - before.inserts, name === "log" ? count : 0);
}

async function grades(url, i, number) {
  const result = await rpc(url, i, "get_course_grades", { prefix: "LOAD", number: String(number), offset: i % 2, limit: 1 });
  assert.equal(result.number, String(number));
  assert.equal(result.totalGrades, 8);
  assert.equal(result.gpa, 3.13);
  assert.equal(result.sections[0].sectionNumber, i % 2 ? "002" : "001");
  assert.equal(result.nextOffset, i % 2 ? null : 1);
}

async function checkDefaultLimits(runtime, base) {
  const before = charges;
  const { url } = await launch(runtime, base, "memory", { RATE_LIMIT_MANIFEST_PER_MINUTE: "3" });
  const responses = await Promise.all(Array.from({ length: clients }, (_, i) =>
    fetch(url + "/encrypted/manifest.json?v=" + i, { headers, method: "HEAD" })));
  assert.equal(responses.filter(response => response.status === 200).length, 3);
  for (const response of responses.filter(response => response.status !== 200)) {
    assert.equal(response.status, 429);
    assert.ok(Number(response.headers.get("retry-after")) > 0);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  assert.equal(charges, before, "default limits must ignore configured Redis credentials");
}

async function checkColdBurst(runtime) {
  const { GradeData } = createRequire(join(runtime, "server.js"))("@unt-grades/api");
  const data = new GradeData(join(runtime, "public/encrypted"));
  const read = async number => {
    const page = JSON.parse(await data.getCourse("LOAD", String(number), 0, 1, env.NEXT_PUBLIC_DATA_KEY));
    assert.equal(page.number, String(number));
    assert.equal(page.totalGrades, 8);
  };
  await Promise.all(Array.from({ length: 1024 }, () => read(7000)));
  await Promise.all(Array.from({ length: 512 }, (_, i) => read(7001 + i % (courseCount - 1))));
  console.error("Cold bursts passed for 1,024 readers of one course and 512 readers across 160 courses.");
}

const servers = [];
const services = localServices();
try {
  const sources = process.argv[2] ? [["before", resolve(process.argv[2])], ["after", app]] : [["current", app]];
  const builds = sources.map(([label, source]) => [label, prepare(source, label)]);
  const base = `https://127.0.0.1:${await listen(services)}`;
  const targets = [];
  const manifest = readJson(join(scratch, "encrypted/manifest.json"));
  const blob = manifest.find(entry => entry.preview.prefix === "LOAD").id;
  const expected = readFileSync(join(scratch, "encrypted/blobs", blob));
  for (const [label, cwd] of builds) {
    const target = await launch(cwd, base, label, { RATE_LIMIT_STORE: "redis" });
    targets.push(target);
    console.error(label, "server PID", target.pid);
    const data = await fetch(target.url + "/encrypted/manifest.json", { headers });
    assert.equal(data.status, 200);
    assert.equal(data.headers.get("x-ratelimit-remaining"), "10");
    assert.deepEqual(await data.json(), manifest);
    decision = [0, 0, 1500];
    const denied = await fetch(target.url + "/api/search-log", post({}));
    assert.equal(denied.status, 429);
    assert.equal(denied.headers.get("retry-after"), "2");
    assert.match(denied.headers.get("cache-control"), /no-store/);
    decision = [1, 10, 0];
    await run(target, "warmup", 32, (url, i) => grades(url, i, 7000), 0);
  }
  for (let round = 1; round <= rounds; round++) {
    for (const target of targets) {
      await run(target, "cold", cold, (url, i) => grades(url, i, 7001 + (round - 1) * cold + i), round);
      await run(target, "warm", 128, (url, i) => grades(url, i, 7000), round);
      await run(target, "search", 160, async (url, i) => {
        const number = String(7000 + i);
        const result = await rpc(url, i, "search_grades", { query: "LOAD" + number });
        assert.equal(result.courses[0].path, "/course/LOAD/" + number);
      }, round);
      await run(target, "instructor", 160, async (url, i) => {
        const result = await rpc(url, i, "get_instructor_courses", { firstName: "Ada", lastName: "Fixture", offset: i, limit: 1 });
        assert.equal(result.totalCourses, courseCount);
        assert.equal(result.courses[0].number, String(7000 + i));
      }, round);
      await run(target, "log", 160, async url => {
        const res = await fetch(url + "/api/search-log", post({ searchKind: "instructor", rawQuery: "Ada Fixture", resultCountInstructors: 1 }));
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), { ok: true });
      }, round);
      await run(target, "blob", 160, async url => {
        const res = await fetch(url + "/encrypted/blobs/" + blob, { headers });
        assert.equal(res.status, 200);
        assert.deepEqual(Buffer.from(await res.arrayBuffer()), expected);
      }, round);
    }
  }
  await checkDefaultLimits(builds.at(-1)[1], base);
  await checkColdBurst(builds.at(-1)[1]);
} finally {
  await Promise.all(servers.map(async server => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }));
  services.close();
  rmSync(scratch, { recursive: true, force: true });
}
