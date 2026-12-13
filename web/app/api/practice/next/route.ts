import { currentUser, route } from '@/lib/http';
import { nextPractice } from '@/lib/practice';

export const dynamic = 'force-dynamic';
export const POST = route(async () => nextPractice((await currentUser(true))!));
