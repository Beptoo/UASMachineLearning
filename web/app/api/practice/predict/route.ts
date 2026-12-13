import { currentUser, route } from '@/lib/http';
import { predictPractice } from '@/lib/practice';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
export const POST = route(async () => predictPractice((await currentUser(true))!));
