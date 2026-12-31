import { z } from "zod";

// Run before creating any browser schemas. Even Zod's capability probe
// for generated validators triggers a CSP event under script-src 'self'.
z.config({ jitless: true });
