import { currentUser, route } from '@/lib/http';
import { getPractice } from '@/lib/practice';

export const dynamic = 'force-dynamic';
export const GET = route(async () => getPractice((await currentUser(true))!));
