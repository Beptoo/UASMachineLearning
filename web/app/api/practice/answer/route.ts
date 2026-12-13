import { asChoice, asInt, currentUser, readJson, route } from '@/lib/http';
import { answerPractice } from '@/lib/practice';

export const dynamic = 'force-dynamic';
export const POST = route(async (request) => {
  const body = await readJson(request);
  return answerPractice((await currentUser(true))!, asInt(body.question_id, 'ID soal tidak valid.'),
    asChoice(body.choice), body.without_prediction === true);
});
