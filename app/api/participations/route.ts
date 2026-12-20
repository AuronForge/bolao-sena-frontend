import { env } from 'cloudflare:workers';
import { handleParticipationRequest } from '../../../server/participations.js';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  return handleParticipationRequest(request, env.DB);
}
