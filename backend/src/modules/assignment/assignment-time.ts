export const HOUR=3_600_000;
export function autoAssignmentAt(start:Date,leadHours:number){return new Date(start.getTime()-leadHours*HOUR)}
export function preferredDeadline(sentAt:Date,start:Date,autoAt:Date){
  const remaining=start.getTime()-sentAt.getTime();
  const minutes=remaining>24*HOUR?30:remaining>=2*HOUR?15:5;
  const end=sentAt.getTime()+minutes*60_000;
  return new Date(Math.min(start.getTime(),autoAt>sentAt?Math.min(end,autoAt.getTime()):end));
}
export function distanceKm(lat1:number,lon1:number,lat2:number,lon2:number){
  const rad=(v:number)=>v*Math.PI/180;const a=Math.sin(rad(lat2-lat1)/2)**2+Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(rad(lon2-lon1)/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
export function scheduleCovers(schedules:{dayOfWeek:number;startTime:Date;endTime:Date}[],start:Date,end:Date){
  const minutes=(d:Date)=>d.getUTCHours()*60+d.getUTCMinutes();
  // Schedule TIME values are local Vietnamese wall-clock times; appointments are UTC instants.
  const localStart=new Date(start.getTime()+7*HOUR);const localEnd=new Date(end.getTime()+7*HOUR);
  return localStart.toISOString().slice(0,10)===localEnd.toISOString().slice(0,10)&&schedules.some(s=>s.dayOfWeek===localStart.getUTCDay()&&minutes(s.startTime)<=minutes(localStart)&&minutes(s.endTime)>=minutes(localEnd));
}
