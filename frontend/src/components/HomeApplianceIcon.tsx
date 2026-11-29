import type {CSSProperties} from 'react';
export function HomeApplianceIcon({kind='generic',size=24,style}:{kind?:string;size?:number;style?:CSSProperties}){
 return <svg width={size} height={size} style={style} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {kind==='washer'?<><rect x="6" y="3" width="20" height="26" rx="3"/><path d="M6 10h20M10 7h4"/><circle cx="16" cy="19" r="6"/><path d="M11 20c3-4 7 4 10-1M22 7h.1"/></>:kind==='aircon'?<><rect x="3" y="5" width="26" height="13" rx="3"/><path d="M7 13h18M7 16h18M11 22v4M16 22v6M21 22v4M24 9h1"/></>:kind==='fridge'?<><rect x="8" y="2" width="16" height="28" rx="3"/><path d="M8 13h16M12 7v3M12 17v6"/></>:kind==='heater'?<><rect x="7" y="3" width="18" height="21" rx="5"/><path d="M12 24v5M20 24v5M11 10h10"/><circle cx="16" cy="17" r="2"/></>:<><path d="m5 14 11-9 11 9M8 13v14h16V13"/><path d="m14 16 5 5m0-5-5 5"/></>}
 </svg>;
}
export function ServiceAppliancesArtwork(){return <svg viewBox="0 0 320 210" fill="none" aria-hidden="true">
 <ellipse cx="170" cy="184" rx="128" ry="12" fill="#DFEBE3"/><circle cx="175" cy="98" r="88" fill="#E6F0E9"/>
 <rect x="214" y="42" width="62" height="139" rx="9" fill="#FAFCFA" stroke="#86AA95" strokeWidth="2"/><path d="M214 94h62M225 63v17M225 109v27" stroke="#86AA95" strokeWidth="2" strokeLinecap="round"/>
 <rect x="53" y="78" width="111" height="104" rx="11" fill="white" stroke="#86AA95" strokeWidth="2"/><path d="M54 104h109" stroke="#D5E4DA" strokeWidth="2"/><rect x="66" y="90" width="26" height="5" rx="2.5" fill="#D5E4DA"/><circle cx="145" cy="92" r="4" fill="#39745B"/><circle cx="109" cy="141" r="28" fill="#EEF5F0" stroke="#86AA95" strokeWidth="2"/><circle cx="109" cy="141" r="20" stroke="#C6DCCD" strokeWidth="2"/><path d="M90 143c12-12 24 13 38-1" stroke="#86AA95" strokeWidth="2" strokeLinecap="round"/>
 <rect x="94" y="17" width="128" height="42" rx="8" fill="white" stroke="#86AA95" strokeWidth="2"/><path d="M105 45h106M105 51h106" stroke="#B5CEBE" strokeWidth="2" strokeLinecap="round"/><circle cx="209" cy="28" r="2" fill="#39745B"/>
 <rect x="172" y="84" width="31" height="52" rx="10" fill="white" stroke="#A2BFAE" strokeWidth="2"/><circle cx="188" cy="117" r="4" stroke="#86AA95" strokeWidth="2"/><path d="M182 137v12M193 137v12" stroke="#A2BFAE" strokeWidth="2"/>
 <circle cx="201" cy="169" r="25" fill="#2E6B54"/><path d="m192 159 17 17m-17-17 1 8 6-6-7-2Zm17 17-1-6-5 5 6 1Z" stroke="white" strokeWidth="2.5" strokeLinejoin="round"/>
 <path d="m62 39 3 8 8 3-8 3-3 8-3-8-8-3 8-3 3-8Z" fill="#A8C6B3"/><circle cx="287" cy="132" r="4" fill="#BFD4C5"/>
 </svg>;}
