// For an existing Next.js package. Inspect names only, without loading project code.
import { hash } from "node:crypto";
import { opendirSync, readdirSync } from "node:fs";

class Refusal extends Error {
  constructor(code, reason) {
    super(reason);
    this.code = code;
  }
}

function refuse(code, reason) {
  throw new Refusal(code, reason);
}

function list(path) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    return refuse("UNREADABLE", `Could not list ${path === "." ? "the package root" : path}.`);
  }
}

// Match any letter case, since some disks treat Reports and reports as one folder.
function has(entries, path, kind = "directory") {
  const name = path.split("/").at(-1);
  const matches = entries.filter((entry) => entry.name.toLowerCase() === name);
  if (matches.length === 0) return false;
  if (matches.some((entry) => entry.isSymbolicLink())) refuse("LINK", `${path} is a link.`);
  const right = kind === "file" ? matches[0].isFile() : matches[0].isDirectory();
  if (matches.length > 1 || matches[0].name !== name || !right) {
    refuse("NAME_CONFLICT", `${path} has different letter case or is not a ${kind}.`);
  }
  return true;
}

// Groups, slots and dynamic folders can serve a path that their names do not show.
function checkSegments(entries, path, allowParam = false) {
  if (entries.some((entry) => entry.isSymbolicLink())) refuse("LINK", `${path} contains a link.`);
  const known = (entry) => entry.isFile() || (entry.isDirectory() &&
    (/^[\w.-]+$/.test(entry.name) || (allowParam && /^\[[\w-]+\]$/.test(entry.name))));
  if (!entries.every(known)) {
    refuse("UNCERTAIN_ROUTE", `${path} contains a group, slot, dynamic or unusual folder that could collide.`);
  }
}

// A group consumes no URL segment. Stop at the first ordinary folder, except for
// one reports page directly inside a top-level group. Return whether it exists.
// Never use a name supplied by the app in a diagnostic.
function checkAppRoutes(routes, app) {
  const group = entry => entry.isDirectory() && /^\([\w-]+\)$/.test(entry.name);
  checkSegments(routes.filter(entry => !group(entry)), app);
  let groups = 0;
  let entries = 0;
  let groupedPage = false;
  function limit() {
    refuse("UNCERTAIN_ROUTE", "Route groups exceed the inspection limit (3 levels, 16 groups, 256 entries).");
  }
  function uncertain() {
    refuse("UNCERTAIN_ROUTE", "A route group could affect /reports or /api/reports.");
  }
  // Every folder scanned here shares one entry budget.
  function scan(path, inspect) {
    let dir;
    try {
      dir = opendirSync(path);
      for (let entry; (entry = dir.readSync()) !== null;) {
        if (++entries > 256) limit();
        if (entry.isSymbolicLink()) refuse("LINK", "A route group contains a link.");
        inspect(entry);
      }
    } catch (error) {
      if (error instanceof Refusal) throw error;
      refuse("UNREADABLE", "Could not inspect a route group.");
    } finally {
      dir?.closeSync();
    }
  }
  // Finish the scan before refusing extras, so a link is always reported as a link.
  function checkReportsPage(path) {
    let pages = 0;
    let extras = 0;
    scan(path, entry => {
      if (entry.isFile() && /^page\.[jt]sx?$/.test(entry.name)) pages++;
      else extras++;
    });
    if (pages !== 1 || extras) uncertain();
  }
  function visit(path, depth) {
    if (depth > 3 || ++groups > 16) limit();
    scan(path, entry => {
      if (entry.isFile()) return;
      if (group(entry)) {
        visit(`${path}/${entry.name}`, depth + 1);
      } else if (depth === 1 && !groupedPage && entry.isDirectory() && entry.name === "reports") {
        checkReportsPage(`${path}/reports`);
        groupedPage = true;
      // A literal name like feed.xml is its own URL segment, as it is directly under app.
      } else if (!entry.isDirectory() || !/^[\w.-]+$/.test(entry.name) || /^(reports|api)(\.|$)/i.test(entry.name)) {
        uncertain();
      }
    });
  }
  for (const entry of routes) {
    if (group(entry)) visit(`${app}/${entry.name}`, 1);
  }
  if (groupedPage && routes.some(({ name }) => name.toLowerCase() === "reports")) uncertain();
  return groupedPage;
}

function layout() {
  const root = list(".");
  if (!has(root, "package.json", "file")) {
    refuse("NOT_PACKAGE_ROOT", "No package.json here. Run this from the package that contains Next.js.");
  }
  const src = has(root, "src") ? list("src") : [];
  if (has(root, "pages") || has(src, "src/pages")) {
    refuse("PAGES_ROUTER", "A pages folder may serve the same paths.");
  }
  const rootApp = has(root, "app");
  const srcApp = has(src, "src/app");
  if (rootApp && srcApp) refuse("APP_AMBIGUOUS", "Both app and src/app exist.");
  if (!rootApp && !srcApp) refuse("APP_MISSING", "Neither app nor src/app exists.");

  const base = srcApp ? "src/" : "";
  const app = `${base}app`;
  const routes = list(app);
  const groupedPage = checkAppRoutes(routes, app);

  const api = has(routes, `${app}/api`) ? list(`${app}/api`) : [];
  if (has(api, `${app}/api/reports`)) {
    refuse("OCCUPIED", `${app}/api/reports already exists. Keep its route and database.`);
  }

  // A group under the literal api folder can also expose a saved report.
  if (api.some(entry => !entry.isFile() && entry.name.startsWith("("))) {
    refuse("UNCERTAIN_ROUTE", "A route group under api could affect /api/reports.");
  }

  let mount = "reports";
  const directPage = has(routes, `${app}/reports`);
  if (directPage) {
    const reports = list(`${app}/reports`);
    if (reports.some(({ name }) => /^(\[{1,2}\.\.\.|route\.)/i.test(name))) {
      refuse("OCCUPIED", `${app}/reports may already have a report route. Keep its route and database.`);
    }
    checkSegments(reports, `${app}/reports`, true);
    const pages = reports.filter(entry => entry.isFile() && /^page\.[jt]sx?$/i.test(entry.name));
    if (pages.length !== 1 || !/^page\.[jt]sx?$/.test(pages[0].name) ||
        reports.some(entry => entry.name.toLowerCase() === "requests")) {
      refuse("REPORTS_UNCERTAIN", `${app}/reports needs one direct page and no existing requests path.`);
    }
  }
  if (directPage || groupedPage) {
    checkSegments(api, `${app}/api`);
    mount = "api/reports";
  }

  const assets = has(root, "public") ? list("public") : [];
  const files = mount === "reports" ? assets : has(assets, "public/api") ? list("public/api") : [];
  if (files.some(({ name }) => name.toLowerCase() === "reports")) {
    refuse("OCCUPIED", `public/${mount} already exists.`);
  }

  if (routes.some(({ name }) => /^NovemberReport(\.|$)/i.test(name))) {
    refuse("OCCUPIED", `${app} already has a NovemberReport entry.`);
  }
  const lib = has(base ? src : root, `${base}lib`) ? list(`${base}lib`) : [];
  if (lib.some(({ name }) => /^(order-report|report-access)(\.|$)/i.test(name))) {
    refuse("OCCUPIED", `${base}lib already has an order-report or report-access entry.`);
  }

  const worker = has(root, "postgres-worker");
  if (worker) {
    const server = "postgres-worker/server";
    const workerFiles = list("postgres-worker");
    if (!has(workerFiles, server) || !has(list(server), `${server}/route.mjs`, "file") ||
        !has(workerFiles, "postgres-worker/check-job-input.mjs", "file")) {
      refuse("WORKER_UNCERTAIN", "Review the existing worker. Expected server/route.mjs and check-job-input.mjs.");
    }
  }

  const moved = mount === "api/reports";
  const toLib = "../".repeat(mount.split("/").length + 2);
  const toRoot = base ? `../${toLib}` : toLib;
  const imports = [
    `import { authorizedReportOwner, pool, reportOrigin } from "${toLib}lib/report-access";`,
    `import { handleReportRequest } from "${toRoot}postgres-worker/server/route.mjs";`,
  ];
  if (moved) imports.push(`import { reportPath } from "${toLib}lib/order-report";`);
  return {
    worker, imports, app,
    code: moved ? "PLAN_API_REPORTS" : "PLAN_REPORTS",
    route: `${app}/${mount}/[[...path]]/route.ts`,
    panel: `${app}/NovemberReport.tsx`,
    client: `${base}lib/order-report.ts`,
    access: `${base}lib/report-access.ts`,
    reportPath: `/${mount}`,
  };
}

const movedCall = "return handleReportRequest(request, owner, pool, reportPath);";
const configReview = "Check basePath, trailingSlash, pageExtensions, redirects, rewrites and middleware or proxy.";

function plan() {
  const { worker, imports, code, route, panel, client, access, reportPath } = layout();
  const moved = reportPath === "/api/reports";
  return [
    code,
    "Names only. Nothing written. Check configuration and existing clients before copying.",
    "",
    `Worker  postgres-worker/ (${worker ? "found, review and keep it" : "missing, add it first"})`,
    `Route   ${route}`,
    `Panel   ${panel}`,
    `Client  ${client}`,
    `Access  ${access}`,
    "",
    "Final route imports (keep the session, permission and origin checks)",
    ...imports.map(line => `  ${line}`),
    ...(moved ? [
      "Inside the handler, after the access checks",
      `  ${movedCall}`,
      'Set reportPath in the client to "/api/reports". Stop if the client lacks that export.',
    ] : ['Keep the default client path "/reports".']),
    "",
    configReview,
    "Keep the original path and database for saved reports.",
    "",
  ].join("\n");
}

function refusal(error) {
  return error instanceof Refusal
    ? { code: `REFUSED_${error.code}`, message: error.message }
    : { code: "REFUSED_UNEXPECTED", message: "The layout could not be checked." };
}

function refusalMessage(error) {
  const { code, message } = refusal(error);
  return `${code}\n${message}`;
}

// Return data for the CLI's JSON record. A known layout is still not approval to set up.
function describeNextReport(changedDirectory) {
  const base = {
    schemaVersion: 1,
    stop: true,
    setupAuthorized: false,
    recovery: "Keep any original worker, database and report path. " +
      "After a lost reply, confirm the saved request there and do not submit again.",
  };
  try {
    if (changedDirectory) refuse("WORKSPACE", "npm changed directories. Use the app package root with workspaces disabled.");
    const { worker, imports, app, code, ...paths } = layout();
    const moved = paths.reportPath === "/api/reports";
    return {
      ...base, ok: true, code,
      layout: app,
      workerStatus: worker ? "existing" : "missing",
      nextStep: worker ? "REVIEW_EXISTING_WORKER" : "REVIEW_BEFORE_SETUP",
      ...paths,
      routeImports: imports,
      passReportPath: moved,
      review: [
        "The report app and worker must use the same PostgreSQL primary and access checks.",
        configReview,
        ...(moved ? ["Stop if the client does not export reportPath."] : []),
      ],
    };
  } catch (error) {
    return {
      ...base, ok: false, ...refusal(error),
      layout: null, workerStatus: "unknown", nextStep: "REVIEW_BY_HAND",
    };
  }
}

// Review the three sources and the substitutions together when a template changes.
const templateDigests = {
  "route.ts": "3219cf8c1f0778b8e56a0ab632c91b9bc0aa61616774eb54e357fb3bd5d53644",
  "client.ts": "2edf1c777148be3164e1e9cc031bb5818e7f1579da78f3e652ab5c993b2bacfa",
  "NovemberReport.tsx": "d483d528a37d65c9204572b574d0ecc1d2ab3742d024516e21235ce0f000a2e3",
};

function checkedTemplates(templates) {
  const drift = () => refuse("TEMPLATE_DRIFT", "Expected the original Next.js route, client and panel templates.");
  if (!templates || ![Object.prototype, null].includes(Object.getPrototypeOf(templates)) ||
      Reflect.ownKeys(templates).length !== Object.keys(templateDigests).length) drift();
  const copy = {};
  for (const [name, digest] of Object.entries(templateDigests)) {
    const text = Object.getOwnPropertyDescriptor(templates, name)?.value;
    if (typeof text !== "string" || hash("sha256", text) !== digest) drift();
    copy[name] = text;
  }
  return copy;
}

// Fit inactive copies only. The app supplies its own session and permission checks.
export function fitNextReport(templates) {
  try {
    const { worker, imports, app, code, ...paths } = layout();
    if (worker) refuse("WORKER_EXISTS", "Keep the existing postgres-worker and its saved requests.");
    const fitted = checkedTemplates(templates);
    const route = fitted["route.ts"];
    const header = [`// ${paths.route}`, ...imports].join("\n");
    fitted["route.ts"] = header + route.slice(route.indexOf("\n\n"));
    if (paths.reportPath === "/api/reports") {
      fitted["route.ts"] = fitted["route.ts"].replace("return handleReportRequest(request, owner, pool);", movedCall);
      fitted["client.ts"] = fitted["client.ts"].replace(' = "/reports";', ' = "/api/reports";');
    }
    return { ok: true, templates: fitted, ...paths };
  } catch (error) {
    return { ok: false, message: refusalMessage(error) };
  }
}

export function runNextReportPlan(args = [], { changedDirectory = false } = {}) {
  if (args.length === 1 && args[0] === "--json") {
    const result = describeNextReport(changedDirectory);
    process.stdout.write(JSON.stringify(result) + "\n");
    return result.ok ? 0 : 2;
  }
  try {
    if (args.length) refuse("USAGE", "Run this from the app package root with no arguments or just --json.");
    process.stdout.write(plan());
    return 0;
  } catch (error) {
    process.stderr.write(`${refusalMessage(error)}\nNo plan was made. Review the layout by hand. Nothing was written.\n`);
    return 2;
  }
}

if (import.meta.main) process.exitCode = runNextReportPlan(process.argv.slice(2));
