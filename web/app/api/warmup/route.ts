import { ping } from '@/lib/hf';
import { route } from '@/lib/http';

// Called when a quiz/practice page opens, and once a day by Vercel Cron (vercel.json),
// so the Hugging Face Space starts waking up before a prediction is needed.
export const dynamic = 'force-dynamic';
export const GET = route(async () => ping());
