import {registerHooks} from "node:module";
registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.endsWith("/workers/worker.mjs")&&["pg","redis"].includes(specifier))
    return next(specifier,{...context,parentURL:import.meta.url});
  return next(specifier,context);
}});
await import("../../workers/worker.mjs");

