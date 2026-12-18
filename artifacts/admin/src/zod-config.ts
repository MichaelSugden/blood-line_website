import { z } from "zod/v4";

// Zod's fast path compiles validators with new Function, which the admin CSP (script-src 'self') refuses.
z.config({ jitless: true });
