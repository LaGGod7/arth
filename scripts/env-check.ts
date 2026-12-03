import "dotenv/config";

import { checkEnv } from "../src/lib/env-check";

const problems = checkEnv(process.env);
for (const p of problems) console.log(`${p.level === "error" ? "ERROR" : "warn "}  ${p.name}: ${p.message}`);
const errors = problems.filter((p) => p.level === "error").length;
console.log(errors ? `\n${errors} problem(s) to fix before deploying.` : "\nEnvironment looks ready.");
process.exit(errors ? 1 : 0);
