import { decode, storageKey, type blank } from '@shared/decisions'
import type { Persisted } from '@shared/schema'

type Driver={kind:'browser'|'tab'|'memory'; read:()=>Promise<string|null>;write:(raw:string)=>Promise<void>;backup:(raw:string)=>Promise<void>}
async function openDriver():Promise<Driver>{
  const memory:Driver={kind:'memory',read:async()=>null,write:async()=>{},backup:async()=>{}}
  if(window.self!==window.top)return memory
  // Isolated browser-private storage, no database, cookies or server. Embedded previews never request storage.
  try{
    const root=await navigator.storage.getDirectory()
    const file=storageKey+'.json'
    const put=async(name:string,value:string)=>{
      const handle=await root.getFileHandle(name,{create:true})
      const stream=await handle.createWritable()
      try{await stream.write(value);await stream.close()}catch(e){await stream.abort().catch(()=>{});throw e}
    }
    return {kind:'browser',read:async()=>{
      try{return (await (await root.getFileHandle(file)).getFile()).text()}
      catch(e){if(e instanceof DOMException&&e.name==='NotFoundError')return null;throw e}
    },write:(s)=>put(file,s),backup:(s)=>put(storageKey+'-recovery-'+Date.now()+'.json',s)}
  }catch{
    // A file: page can retain navigation state on reload even when origin storage is unavailable.
    try{
      const read=async()=>window.history.state?.[storageKey]??null
      const set=(k:string,s:string)=>window.history.replaceState({...window.history.state,[k]:s},'')
      window.history.replaceState(window.history.state,'')
      return {kind:'tab',read,write:async s=>set(storageKey,s),backup:async s=>set(storageKey+'-recovery-'+Date.now(),s)}
    }catch{return memory}
  }
}
export async function openStore(){
  let driver=await openDriver()
  let raw:string|null=null,failed=false
  try{raw=await driver.read()}catch{failed=true}
  let queue=Promise.resolve()
  return {...decode(raw),kind:driver.kind,failed,save(data:Persisted,recover=false){
    const next=JSON.stringify(data)
    queue=queue.catch(()=>{}).then(async()=>{
      if(driver.kind==='memory')return
      if(failed)throw Error('Cannot read the saved copy. No updates were written.')
      if(raw!==await driver.read())throw Error('Another tab changed this demo. Export your work and reopen before editing.')
      if(recover&&raw!==null)await driver.backup(raw)
      await driver.write(next);raw=next
    })
    return queue
  }}
}
export type Store=Awaited<ReturnType<typeof openStore>>
