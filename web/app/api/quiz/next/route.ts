import { currentUser, route } from '@/lib/http';
import { nextQuiz } from '@/lib/quiz';

export const dynamic = 'force-dynamic';
export const POST = route(async () => nextQuiz((await currentUser(true))!));
