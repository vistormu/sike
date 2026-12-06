// server entry for `bun run start`; the cli runs the same thing as `sike serve`.
import { parseEnv } from "./env";
import { serve } from "./serve";

serve(parseEnv(process.env));
