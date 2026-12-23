import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
for (const file of [
  "server.mjs",
  ...["lib", "public", "scripts", "tests", "deploy"].flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => /\.(mjs|js)$/.test(f))
      .map((f) => dir + "/" + f),
  ),
]) {
  const r = spawnSync(process.execPath, ["--check", file], {
    stdio: "inherit",
  });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
console.log("All JavaScript syntax checks passed");
