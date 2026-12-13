import { currentUser, route } from '@/lib/http';
import { stats } from '@/lib/stats';

export const dynamic = 'force-dynamic';
export const GET = route(async () => stats(await currentUser(false)));
