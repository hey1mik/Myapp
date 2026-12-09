// `npm run dev:sample`: dev server that shows the example data in data/sample (run `npm run sample` first).
import { spawn } from "node:child_process";

const args = process.argv.slice(2).filter((a) => /^[\w-]+$/.test(a)).join(" ");
const child = spawn(`npx next dev ${args}`, {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, HISTORY_DIR: "data/sample" },
});
child.on("exit", (code) => process.exit(code ?? 0));
