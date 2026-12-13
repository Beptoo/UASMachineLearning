import { currentUser, forgetUser, route } from '@/lib/http';
import { deleteAll } from '@/lib/stats';

export const dynamic = 'force-dynamic';
export const DELETE = route(async () => {
  const uid = await currentUser(false);
  if (uid) await deleteAll(uid);
  await forgetUser();
  return { deleted: true };
});
