import { currentUser, route } from '@/lib/http';
import { predictQuiz } from '@/lib/quiz';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
export const POST = route(async () => predictQuiz((await currentUser(true))!));
