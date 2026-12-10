// Standalone public page; no login/session.
import {mountObsidianPublic} from "./grind-obsidian-view.mjs";
const endpoint="https://yjldnvfwposfwmzmcsow.supabase.co"+"/rest/v1/rpc/cwl_grind_public_read";
const publishableKey="sb_publishable_ej03YPfIYRjQZuASAWi1yg_I0VLmayy";
mountObsidianPublic({root:document.getElementById("grind-root"),read:async(id,signal)=>{
 const response=await fetch(endpoint,{method:"POST",headers:{apikey:publishableKey,"Content-Type":"application/json"},body:JSON.stringify({p_public:id}),cache:"no-store",signal,credentials:"omit",referrerPolicy:"no-referrer"});
 if(!response.ok)throw Error("read_unavailable");return response.json();
}});
