import { session } from '@/lib/neon/session';
import { anonymousToken } from '@/lib/neon/data';
export async function GET() {
  const {user,token} = await session();
  return Response.json({ user, token: token || await anonymousToken() }, {
    headers:{'Cache-Control':'private, no-store',Vary:'Cookie'},
  });
}
