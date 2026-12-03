import "../../../cwl-planning-core.js";
import {createMemberRuleCommitHandler} from "./member-rule-commit-handler.mjs";
// Default disabled; activate only after isolated JWT/SQL/browser acceptance.
export default createMemberRuleCommitHandler({core:globalThis.CWLPlanningCore,settings:()=>({
 enabled:Deno.env.get("CWL_MEMBER_RULE_MERGE_ENABLED")==="true",
 url:Deno.env.get("SUPABASE_URL"),anonKey:Deno.env.get("SUPABASE_ANON_KEY"),
 serviceKey:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),gameKey:Deno.env.get("COC_API_KEY")
})});
