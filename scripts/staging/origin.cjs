"use strict";
// Only checked, explicitly enumerated hosts are accepted. Never accept a URL
// supplied by a PR, a workflow caller or a deployment artifact.
const origins=Object.freeze({
 sites:"https://cwl-planer-staging.aurallilac1.chatgpt.site",
 github:"https://cwl-planer-test.github.io"
});
function stagingOrigin(env=process.env){
 const host=env.CWL_STAGING_HOST||"sites";
 if(!Object.hasOwn(origins,host))throw Error("Unbekanntes Staging-Hosting");
 const origin=origins[host];
 if(env.CWL_STAGING_ORIGIN&&env.CWL_STAGING_ORIGIN!==origin)throw Error("Falsche Origin");
 return origin;
}
module.exports={stagingOrigin,origins};
