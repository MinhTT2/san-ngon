import { db } from './session';
import { randomUUID } from 'node:crypto';

const image = /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/;
const venue = /^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/;
const document = /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|jpeg|png|pdf)$/;

export function files(actor?:string) {
  return { from(bucket:string) {
    const valid = (path:string) => actor && path.startsWith(actor+'/') &&
      (bucket==='venue-photos' ? venue.test(path) : bucket==='venue-documents' ? document.test(path) :
        ['avatars','tournament-photos','payment-receipts'].includes(bucket) && image.test(path));
    const failure = {error:{message:'Không thể xử lý tệp.'}};
    return {
      async upload(path:string, file:File, options?:{contentType:string;upsert:boolean}) {
        if (options?.upsert || !valid(path) || !file.size || file.size > (bucket==='venue-documents'?10:5)*1024*1024) return failure;
        const data=Buffer.from(await file.arrayBuffer());
        const type = data.subarray(0,3).toString('hex')==='ffd8ff'?'image/jpeg':
          data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':
          data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP'?'image/webp':
          bucket==='venue-documents' && data.toString('ascii',0,5)==='%PDF-'?'application/pdf':'';
        if (!type || type!==file.type) return failure;
        const sql=db(),id=randomUUID();
        try {
          await sql.transaction([
            sql`select set_config('sg.storage_actor',${actor},true)`,sql`set local role sg_authenticated`,
            sql`insert into storage.objects(id,bucket_id,name,owner,owner_id,metadata,created_at,updated_at)
                values(${id},${bucket},${path},${actor},${actor},${JSON.stringify({size:data.length,mimetype:type})}::jsonb,now(),now())`,
            sql`reset role`,sql`insert into sg_private.files values(${id},decode(${data.toString('base64')},'base64'))`,
          ]);
          return {error:null};
        } catch { console.error('[neon] storage insert failed'); return failure; }
      },
      async remove(paths:string[]) {
        if (!paths.length || paths.length>20 || !paths.every(valid)) return failure;
        const sql=db();
        try {
          await sql.transaction([sql`select set_config('sg.storage_actor',${actor},true)`,sql`set local role sg_authenticated`,
            sql`delete from storage.objects where bucket_id=${bucket} and name=any(${paths}::text[])`]);
          return {error:null};
        } catch { console.error('[neon] storage remove failed'); return failure; }
      },
    };
  }};
}

export async function serveFile(bucket:string,path:string,actor?:string) {
  const sql=db();
  const isPublic=['venue-photos','tournament-photos','avatars'].includes(bucket);
  if (!isPublic && (!actor || !['payment-receipts','venue-documents'].includes(bucket))) return new Response(null,{status:404});
  const [file]=await sql`select f.content,o.metadata->>'mimetype' as mime from storage.objects o
    join storage.buckets b on b.id=o.bucket_id join sg_private.files f on o.id=f.object_id
    where o.bucket_id=${bucket} and o.name=${path} and o.archived_at is null and not o.is_delete_marker
      and ((b.public and ${isPublic}::boolean) or (not b.public and exists (
       select from public.profiles p where p.id=${actor??null}::uuid and (p.banned_until is null or p.banned_until<=now())
       and (p.role='admin' or split_part(o.name,'/',1)=p.id::text))))`;
  if (!file || !['image/png','image/jpeg','image/webp','application/pdf'].includes(file.mime)) return new Response(null,{status:404});
  return new Response(new Uint8Array(file.content),{headers:{'Content-Type':file.mime,'X-Content-Type-Options':'nosniff',
    'Cache-Control':isPublic?'public, max-age=3600':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox"}});
}
