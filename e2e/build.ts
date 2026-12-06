import { execFileSync } from "node:child_process";

// the e2e server serves ./dist and the cli runs from ./build.
export default function build() {
  execFileSync("bun", ["run", "build"], { stdio: "ignore" });
}
