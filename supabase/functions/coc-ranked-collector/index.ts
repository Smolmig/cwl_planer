import {verifyIndependentCron} from "../coc-stats-collector/collector-cron-auth.mjs";
import {collectRanked} from "./collect.mjs";

Deno.serve(async request => {
  if (request.method !== "POST") return Response.json({status:"method_not_allowed"},{status:405});
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!await verifyIndependentCron(request,{url,key})) return Response.json({status:"unauthorized"},{status:401});
  const gameKey = Deno.env.get("COC_API_KEY");
  if (!gameKey) return Response.json({status:"configuration_unavailable"},{status:503});
  const rpc = async (name:string, body:unknown) => {
    const result = await fetch(url+"/rest/v1/rpc/"+name,{
      method:"POST", headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify(body), signal:AbortSignal.timeout(5500)
    });
    if (!result.ok) throw new Error("ranked_storage_unavailable");
    return result.json();
  };
  const read = async (path:string) => {
    try {
      const r = await fetch("https://cocproxy.royaleapi.dev/v1"+path,{
        headers:{Authorization:"Bearer "+gameKey,Accept:"application/json"},
        redirect:"error",signal:AbortSignal.timeout(5000)
      });
      return {status:r.status,body:r.ok ? await r.json() : null};
    } catch { return {status:0,body:null}; }
  };
  try { return Response.json(await collectRanked({rpc,read})); }
  catch { return Response.json({status:"collection_unavailable"},{status:503}); }
});
