import { currentUser, readJson, route } from '@/lib/http';
import { setField } from '@/lib/practice';

export const dynamic = 'force-dynamic';
export const POST = route(async (request) => {
  const body = await readJson(request);
  return setField((await currentUser(true))!, body.field ?? null);
});
