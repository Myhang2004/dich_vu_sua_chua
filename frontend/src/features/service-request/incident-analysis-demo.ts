import type {ProblemType} from './service-request.api'

export interface IncidentAnalysisInput{deviceTypeId:string;deviceName:string;description:string;imageCount:number;problems:ProblemType[]}
export interface IncidentSuggestion{problemTypeId:string;name:string;explanation:string}
export interface IncidentAnalysisResult{mode:'demo';suggestions:IncidentSuggestion[];notice:string}
export interface IncidentAnalysisProvider{analyze:(input:IncidentAnalysisInput,signal:AbortSignal)=>Promise<IncidentAnalysisResult>}

// UI prototype only: does not inspect image bytes or call an external model.
// A future API-backed provider can implement the same interface.
export const demoIncidentAnalysisProvider:IncidentAnalysisProvider={
 async analyze(input,signal){
  if(!input.deviceTypeId||input.imageCount<1)throw new Error('Chọn thiết bị và thêm ít nhất một ảnh để chạy minh họa.')
  await new Promise<void>((resolve,reject)=>{
   if(signal.aborted){reject(new DOMException('Aborted','AbortError'));return}
   const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))}
   const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},1100)
   signal.addEventListener('abort',abort,{once:true})
  })
  return {mode:'demo',notice:'Kết quả mẫu để xem luồng tương tác, không phải kết luận từ ảnh hoặc mô tả.',suggestions:input.problems.filter(p=>p.deviceTypeId===input.deviceTypeId).slice(0,3).map(p=>({problemTypeId:p.id,name:p.name,explanation:`Ví dụ một sự cố trong danh mục ${input.deviceName}. Khi tích hợp AI thật, phần này sẽ giải thích dấu hiệu quan sát được và thông tin cần kiểm tra thêm.`}))}
 },
}
