export async function notifyAllBestEffort(tasks:Array<()=>Promise<unknown>>):Promise<boolean[]>{return Promise.all(tasks.map(async task=>{try{await task();return true;}catch{return false;}}));}
export async function returnAfterBestEffort<T>(result:T,tasks:Array<()=>Promise<unknown>>):Promise<T>{await notifyAllBestEffort(tasks);return result;}
