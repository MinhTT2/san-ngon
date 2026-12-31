import { Client } from '@neondatabase/serverless';

export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;

// One listener per active server instance; no row, identifier or event details leave Postgres.
const clients=new Set<(close:boolean)=>void>();
let connection:Client|undefined;
async function listen() {
  if(connection) return;
  const client=new Client({connectionString:process.env.NEON_DATABASE_URL,connectionTimeoutMillis:8000});
  connection=client;
  const failed=()=>{
    if(connection!==client)return;
    connection=undefined;
    for(const send of clients)send(true);
    void client.end().catch(()=>console.error('[neon] listener close failed'));
  };
  client.on('error',failed);
  client.on('end',failed);
  client.on('notification',()=>{for(const send of clients)send(false)});
  try{await client.connect();await client.query('LISTEN sg_refresh');for(const send of clients)send(false);}
  catch{console.error('[neon] listener unavailable');failed();}
}
export async function GET(req:Request) {
  let close:()=>void=()=>{};
  const stream=new ReadableStream({
    start(controller){
      const encoder=new TextEncoder();
      const send=(end:boolean)=>end?close():controller.enqueue(encoder.encode('data: refresh\n\n'));
      const timer=setTimeout(()=>close(),52000);
      const heartbeat=setInterval(()=>controller.enqueue(encoder.encode(': ping\n\n')),15000);
      close=()=>{
        if(!clients.delete(send))return;
        clearTimeout(timer);clearInterval(heartbeat);
        req.signal.removeEventListener('abort',close);
        if(controller.desiredSize!==null)controller.close();
        if(!clients.size&&connection){const old=connection;connection=undefined;void old.end().catch(()=>console.error('[neon] listener close failed'));}
      };
      clients.add(send);
      req.signal.addEventListener('abort',close,{once:true});
      controller.enqueue(encoder.encode('retry: 3000\n\n'));
      void listen();
    },
    cancel(){close()},
  });
  return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'}});
}
