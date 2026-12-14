// Private host profiles. A profile is immutable, independently of the browser
// origin, and portable recipes remain strictly separate from host selections.
import { createHash, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join, isAbsolute } from "node:path";
import {
  mkdir,
  lstat,
  opendir,
  link,
  unlink,
  writeFile,
} from "node:fs/promises";
import { loadBytes } from "../providers/files.mjs";
import { planRecipe } from "../providers/recipes.mjs";
import { parseUniqueJSON } from "../providers/candidates/01-data/json.mjs";
import { exact, need } from "../providers/candidates/01-data/composer.mjs";
import { readRecipe } from "./model.mjs";
import { readQuestion } from "./questions.mjs";
import { collectionRequirements } from "../providers/composition/index.mjs";

const limit = 65536;
const filename = (id) => {
  need(
    typeof id === "string" &&
      /^[a-z][a-z0-9_]{0,31}$/.test(id) &&
      !["constructor", "prototype"].includes(id),
    "invalid_id",
  );
  return id + ".json";
};

export async function privateDirectory(kind = "queries") {
  need(["queries", "query-history"].includes(kind), "storage");
  const home = homedir();
  need(isAbsolute(home) && typeof process.getuid === "function", "storage");
  let dir = home;
  for (const part of [".hugr-mcp", kind]) {
    dir = join(dir, part);
    try {
      await mkdir(dir, { mode: 0o700 });
    } catch (err) {
      if (err.code !== "EEXIST") throw Error("storage");
    }
    const stat = await lstat(dir);
    need(
      stat.isDirectory() &&
        stat.uid === process.getuid() &&
        !(stat.mode & 0o077),
      "storage",
    );
  }
  return dir;
}

export function fingerprint({ recipe, host }) {
  return createHash("sha256")
    .update(JSON.stringify({ recipe, host }))
    .digest("hex");
}

function validate(profile, at) {
  exact(profile, ["recipe", "host"]);
  const { recipe, host } = profile;
  if (recipe?.kind === "composition") {
    need(host === null, "invalid_host");
    readQuestion(JSON.stringify(recipe), { privateArgs: true });
    collectionRequirements({ plan: recipe.plan });
    return profile;
  }
  readRecipe(JSON.stringify(recipe));
  if (host !== null) {
    need(
      host?.asOf === "now" && !host.synthetic && host.before && host.after,
      "invalid_host",
    );
    need(planRecipe(recipe, host, at).online, "invalid_host");
  }
  return profile;
}

async function read(dir, id) {
  const bytes = await loadBytes(join(dir, filename(id)), limit, true);
  const entry = parseUniqueJSON(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
  exact(entry, ["version", "savedAt", "profile"]);
  need(
    entry.version === 1 &&
      Number.isSafeInteger(entry.savedAt) &&
      entry.savedAt >= 0 &&
      entry.profile?.recipe?.id === id,
    "storage",
  );
  // Old fixed windows may be reopened for editing. Snapshot execution always
  // validates against the current clock again before collecting any data.
  return validate(entry.profile, entry.savedAt);
}

export async function loadProfile(id) {
  return read(await privateDirectory(), id);
}

export async function listProfiles() {
  const dir = await privateDirectory();
  const profiles = [];
  let files = 0;
  for await (const entry of await opendir(dir)) {
    need(++files <= 128, "storage");
    if (!entry.name.endsWith(".json")) continue;
    const { recipe, host } = await read(dir, entry.name.slice(0, -5));
    profiles.push({ recipe, live: host !== null });
  }
  return profiles.sort((a, b) => a.recipe.id.localeCompare(b.recipe.id));
}

export async function saveProfile(input) {
  const savedAt = Math.floor(Date.now() / 1000);
  const profile = validate(input, savedAt);
  const data = JSON.stringify({ version: 1, savedAt, profile });
  need(Buffer.byteLength(data) <= limit, "too_large");
  const name = filename(profile.recipe.id);
  const dir = await privateDirectory();
  need((await listProfiles()).length < 50, "full");
  // Publish a fully written file without ever overwriting another profile.
  const temp = join(dir, "." + randomUUID());
  try {
    await writeFile(temp, data, { mode: 0o600, flag: "wx" });
    await link(temp, join(dir, name));
  } catch (err) {
    throw Error(err.code === "EEXIST" ? "duplicate" : "storage");
  } finally {
    await unlink(temp).catch((err) => {
      if (err.code !== "ENOENT") throw Error("storage");
    });
  }
}

export async function removeProfile(id) {
  const dir = await privateDirectory();
  await read(dir, id);
  await unlink(join(dir, filename(id)));
}
