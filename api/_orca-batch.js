import { Sandbox } from '@vercel/sandbox';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const status=error=>Number(error?.statusCode||error?.status||error?.response?.status||0);
const duplicate=error=>/sandbox.*already exists|already exists.*sandbox/i.test(String(error?.message||''));
const missing=error=>status(error)===404||/not found|does not exist/i.test(String(error?.message||''));
export async function getBatchSandbox(options,name){
  try{return await Sandbox.getOrCreate({...options,name});}
  catch(error){
    if(!duplicate(error))throw error;
    const lookup={name,teamId:options.teamId,projectId:options.projectId,token:options.token};
    // Concurrent workers can observe a missing name just before the winner creates it.
    // Retry the lookup, never delete the winning sandbox or upload another STL.
    for(let attempt=0;attempt<10;attempt++){
      await wait(Math.min(2000,250*Math.pow(1.6,attempt))+Math.random()*150);
      try{return await Sandbox.get(lookup);}
      catch(lookupError){if(!missing(lookupError)&&!duplicate(lookupError)&&status(lookupError)!==429&&status(lookupError)<500)throw lookupError;if(attempt===9)throw lookupError;}
    }
    throw error;
  }
}
