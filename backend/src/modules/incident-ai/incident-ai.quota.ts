import {AppError} from '../../shared/errors/app-error.js';
// Single-process admission limits only. Durable quotas are a later DB step.
export function createIncidentQuota(options:{perDay:number;perMinute:number;globalPerDay:number;concurrency:number},clock=Date.now){
  let day='',globalCount=0,inflight=0;
  const users=new Map<string,{count:number;recent:number[];busy:boolean}>();
  return {acquire(userId:string){
    const now=clock(),today=new Date(now).toISOString().slice(0,10);
    if(today!==day){day=today;globalCount=0;for(const [id,value] of users){if(!value.busy)users.delete(id);else{value.count=0;value.recent=[];}}}
    let user=users.get(userId);
    if(!user){if(users.size>=10000)throw new AppError(503,'AI_CAPACITY_LIMIT','AI đang bận. Vui lòng thử lại sau.');user={count:0,recent:[],busy:false};}
    user.recent=user.recent.filter(time=>time>now-60000);
    if(user.busy||inflight>=options.concurrency)throw new AppError(429,'AI_BUSY','Đang có lượt phân tích xử lý. Vui lòng chờ.');
    if(user.count>=options.perDay||user.recent.length>=options.perMinute||globalCount>=options.globalPerDay)throw new AppError(429,'AI_USAGE_LIMIT','Đã đạt giới hạn phân tích AI. Bạn vẫn có thể tự chọn sự cố.');
    user.count++;user.recent.push(now);user.busy=true;users.set(userId,user);globalCount++;inflight++;
    let released=false;return ()=>{if(!released){released=true;user.busy=false;inflight--;}};
  }};
}
