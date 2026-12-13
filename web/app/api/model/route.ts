import { route } from '@/lib/http';
import { MODEL_INFO } from '@/lib/model-info';

export const GET = route(async () => MODEL_INFO);
