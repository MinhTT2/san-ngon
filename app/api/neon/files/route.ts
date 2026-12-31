import { session } from '@/lib/neon/session';
import { files, serveFile } from '@/lib/neon/files';
export async function GET(req: Request) {
  const p=new URL(req.url).searchParams;
  return serveFile(p.get('bucket')||'',p.get('path')||'');
}
export async function POST(req:Request) {
  const {user}=await session();
  if(!user) return new Response(null,{status:401});
  const form=await req.formData();
  const storage=files(user.id).from(String(form.get('bucket')));
  const file=form.get('file');
  const result=file instanceof File ? await storage.upload(String(form.get('path')),file) :
    await storage.remove(form.getAll('path').map(String));
  return Response.json(result,{status:result.error?400:200});
}
