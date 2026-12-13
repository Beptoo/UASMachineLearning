import { currentUser, route } from '@/lib/http';
import { createQuiz, getQuiz } from '@/lib/quiz';

export const dynamic = 'force-dynamic';
export const GET = route(async () => getQuiz(await currentUser(false)));
export const POST = route(async () => createQuiz((await currentUser(true))!));
