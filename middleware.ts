import { isAllowedWriteRequest } from '@/lib/request-origin';
import { NextResponse, type NextRequest } from 'next/server';

// Session and ban checks run on the server and again in sg_auth.uid() under RLS.
export function middleware(request: NextRequest) {
  if (!isAllowedWriteRequest(request)) {
    return NextResponse.json({ error: 'Yêu cầu không hợp lệ. Hãy thao tác từ website Sân Ngon.' }, { status: 403 });
  }
  return NextResponse.next();
}
export const config = { matcher: ['/api/:path*', '/auth/:path*', '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)'] };
