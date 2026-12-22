// Supabase Edge Function: google-slides. See handler.js for what it does.
import { handle } from './handler.js';

Deno.serve((req: Request) => handle(req));
