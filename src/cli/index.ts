import { version } from "../../package.json";

if (Bun.argv.length === 3 && Bun.argv[2] === "--version") {
  console.log(version);
} else {
  console.error("usage: sike --version");
  process.exitCode = 1;
}
