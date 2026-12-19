import { randomBytes, randomInt } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const pin = String(randomInt(10000000, 100000000));
console.log("Applicant   http://127.0.0.1:3100/demo/hubli");
console.log("Officer     http://127.0.0.1:3100/demo/hubli/officer");
console.log("Officer PIN for this run:", pin);

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [next, "dev", "--webpack", "-H", "127.0.0.1", "-p", "3100"], {
  stdio: "inherit",
  env: {
    ...process.env,
    HUBLI_DEMO_PIN: pin,
    HUBLI_DEMO_SESSION: randomBytes(32).toString("hex"),
    AUTH_SECRET: randomBytes(32).toString("hex"),
    // Auth.js imports Prisma even for a local preview. Never use the live database here.
    DATABASE_URL: "postgresql://127.0.0.1:1/arth_demo",
  },
});
child.on("exit", code => { process.exitCode = code ?? 1; });
