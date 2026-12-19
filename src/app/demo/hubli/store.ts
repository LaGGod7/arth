import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cookies } from "next/headers";
import { hostedCase } from "./hosted";
import { advance, draft, type Case } from "./workflow";

const directory = join(process.cwd(), "tmp");
const path = join(directory, "hubli-demo.json");
export const cookieName = "arth-hubli-officer";

export async function demoSettings() {
  const pin = process.env.HUBLI_DEMO_PIN;
  const session = process.env.HUBLI_DEMO_SESSION;
  if (process.env.NODE_ENV !== "development" || !pin || !session) {
    return { ...await hostedCase(), local: false };
  }
  return { pin, session, file: loadCase(), save, local: true };
}

export async function isOfficer(session: string) {
  return (await cookies()).get(cookieName)?.value === session;
}

function save(file: Case) {
  if (process.env.NODE_ENV !== "development") throw new Error("Local demo only");
  mkdirSync(directory, { recursive: true });
  writeFileSync(path + ".tmp", JSON.stringify(file));
  renameSync(path + ".tmp", path);
  return true;
}

// One case on one local Next dev server. Keep read/check/write synchronous.
function loadCase(): Case {
  if (!existsSync(path)) save(draft());
  return JSON.parse(readFileSync(path, "utf8"));
}

export function updateCase(demo: Awaited<ReturnType<typeof demoSettings>>, version: string, action: string, value: string, officer: boolean) {
  const file = demo.local ? loadCase() : demo.file;
  if (version !== file.reference + "-" + file.history.length) return false;
  const next = advance(file, action, value, officer);
  if (!next) return false;
  return demo.save(next);
}
