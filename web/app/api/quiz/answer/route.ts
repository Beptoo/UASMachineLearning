import { asChoice, asInt, currentUser, readJson, route } from '@/lib/http';
import { answerQuiz } from '@/lib/quiz';

export const dynamic = 'force-dynamic';
export const POST = route(async (request) => {
  const body = await readJson(request);
  return answerQuiz((await currentUser(true))!, asInt(body.question_id, 'ID soal tidak valid.'),
    asChoice(body.choice), body.without_prediction === true);
});
