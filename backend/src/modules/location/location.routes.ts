import {Router} from 'express';
import {z} from 'zod';
import {rateLimit} from 'express-rate-limit';
import {authenticate,requireRole} from '../../middleware/authenticate.js';
import {validateQuery} from '../../middleware/validate-request.js';
import {env} from '../../config/env.js';
import {AppError} from '../../shared/errors/app-error.js';

export interface LocationResult{latitude:number;longitude:number;label:string;district:string;ward:string;street:string;houseNumber:string}
export function parseLocations(data:any):LocationResult[]{
  return (Array.isArray(data?.features)?data.features:[]).flatMap((feature:any)=>{
    const coordinates=feature?.geometry?.coordinates;
    if(!Array.isArray(coordinates))return [];
    const [longitude,latitude]=coordinates;
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude<15.8||latitude>16.3||longitude<107.8||longitude>108.5)return [];
    const p=feature.properties??{};
    const text=(v:unknown)=>typeof v==='string'?v:'';
    return [{latitude,longitude,label:[...new Set([p.name,p.housenumber,p.street,p.suburb,p.district,p.city,p.state].map(text).filter(Boolean))].join(', '),district:text(p.district),ward:text(p.suburb),street:text(p.street),houseNumber:text(p.housenumber)}];
  });
}
const cache=new Map<string,{expires:number;data:LocationResult[]}>();
let nextAllowed=0;
export async function lookupLocation(path:string,params:Record<string,string>,fetcher:typeof fetch=fetch){
  const url=new URL(path,env.GEOCODER_URL);Object.entries(params).forEach(([key,value])=>url.searchParams.set(key,value));
  const key=url.toString(),cached=cache.get(key);
  if(cached&&cached.expires>Date.now())return cached.data;
  if(Date.now()<nextAllowed)throw new AppError(429,'LOCATION_BUSY','Vui lòng đợi một giây rồi tra cứu lại');
  nextAllowed=Date.now()+1000;
  try{
    const response=await fetcher(url,{signal:AbortSignal.timeout(8000),headers:{'User-Agent':'FixLink/1.0 (repair service address lookup)'}});
    if(!response.ok)throw new Error('Geocoder unavailable');
    const data=parseLocations(await response.json());
    if(cache.size>=300)cache.delete(cache.keys().next().value!);
    cache.set(key,{expires:Date.now()+600000,data});return data;
  }catch{throw new AppError(503,'LOCATION_LOOKUP_UNAVAILABLE','Chưa tra cứu được địa chỉ. Bạn có thể chọn điểm trên bản đồ và kiểm tra lại thủ công.');}
}
export const locationRouter=Router();
locationRouter.use(authenticate,requireRole('CUSTOMER'),rateLimit({windowMs:60000,limit:20,standardHeaders:'draft-8',legacyHeaders:false}));
locationRouter.get('/search',validateQuery(z.object({q:z.string().trim().min(5).max(500)}).strict()),async(req,res)=>{
  res.json({success:true,data:await lookupLocation('/api/',{q:String(req.query.q),limit:'5',bbox:'107.8,15.8,108.5,16.3',lat:'16.047',lon:'108.206'})});
});
locationRouter.get('/reverse',validateQuery(z.object({latitude:z.coerce.number().min(15.8).max(16.3),longitude:z.coerce.number().min(107.8).max(108.5)}).strict()),async(req,res)=>{
  res.json({success:true,data:await lookupLocation('/reverse',{lat:String(req.query.latitude),lon:String(req.query.longitude),limit:'1'})});
});
