import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { actionLabels, executionLabels, readServicePage, readServiceRequest, requestLabels, type ServiceRequest, type CatalogItem } from "../domain/artist-services";
import { formatPersianDate } from "../domain/artist-data";
import { ServiceIntakePanel } from "./ServiceIntakePanel";
import { DeliverablePreviewPanel } from "./DeliverablePreviewPanel";

type ListResult = Awaited<ReturnType<typeof readServicePage>>;
function Button({label,disabled,onPress}:{label:string;disabled?:boolean;onPress:()=>void}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,disabled&&s.disabled]}><Text style={s.white}>{label}</Text></Pressable>;
}
function RequestDetail({request,token,artistId}:{request:ServiceRequest;token:string;artistId:string}) {
  const [selectedFile,setSelectedFile]=useState<string|null>(null);
  const execution=request.assignment?.execution;
  const file=execution?.files.find(item=>item.id===selectedFile);
  return <>
    <View style={s.card}>
      <Text style={s.title}>{request.title}</Text>
      <Text style={s.text}>{request.description}</Text>
      <Text style={s.label}>{requestLabels[request.status]}</Text>
      <Text style={s.text}>زمان ثبت: {formatPersianDate(request.createdAt)}</Text>
      {!request.serviceId ? <Text style={s.text}>درخواست بدون پیوند کاتالوگ ثبت شده است.</Text> : null}
      {request.assignment?.responseSummary ? <Text style={s.text}>پاسخ همکار: {request.assignment.responseSummary}</Text> : null}
    </View>
    {execution ? <>
      <View style={s.card}>
        <Text style={s.label}>وضعیت مستقل اجرای خدمت: {executionLabels[execution.status]}</Text>
        <Text style={s.text}>آخرین به‌روزرسانی: {formatPersianDate(execution.updatedAt)}</Text>
        {execution.scheduledStart&&execution.scheduledEnd ? <>
          <Text style={s.label}>زمان‌بندی پیشنهادی همکار (UTC)</Text>
          <Text selectable style={s.text}>{execution.scheduledStart} — {execution.scheduledEnd}</Text>
        </> : null}
        {execution.scheduleSummary ? <Text style={s.text}>شرح زمان‌بندی: {execution.scheduleSummary}</Text> : null}
        {execution.progressSummary ? <Text style={s.text}>گزارش پیشرفت همکار: {execution.progressSummary}</Text> : null}
        {execution.submissionSummary ? <Text style={s.text}>گزارش تحویل: {execution.submissionSummary}</Text> : null}
        {execution.submissionKind ? <Text style={s.text}>{execution.submissionKind==="report_with_files"?"گزارش همراه فایل":"گزارش متنی"}</Text> : null}
        {execution.reviewSummary ? <Text style={s.text}>نتیجه بررسی نگارین: {execution.reviewSummary}</Text> : null}
        {execution.completionSource==="staff_review" ? <Text style={s.label}>تکمیل با بررسی نگارین ثبت شده است.</Text> : null}
      </View>
      <View style={s.card}>
        <Text style={s.label}>فایل‌های تحویل‌شده</Text>
        {execution.files.length===0 ? <Text style={s.text}>فایلی برای مشاهده در این گزارش ثبت نشده است.</Text> : null}
        {execution.files.map(file=><View key={file.id} style={s.card}>
          <Text style={s.label}>{file.label}</Text>
          <Text style={s.text}>{file.contentType==="image/webp"?"تصویر":"متن"} — {file.byteLength} بایت</Text>
          <Text style={s.text}>{execution.submittedFileIds.includes(file.id)?"در تحویل فعلی":"در تحویل‌های پیشین"} · {formatPersianDate(file.createdAt)}</Text>
          <Button label="مشاهده فایل تحویلی" onPress={()=>setSelectedFile(file.id)} />
        </View>)}
        {file&&request.assignment?<DeliverablePreviewPanel key={request.id+":"+request.assignment.id+":"+file.id} token={token} artistId={artistId} requestId={request.id} assignmentId={request.assignment.id} file={file} onClose={()=>setSelectedFile(null)}/>:null}
        <Text style={s.text}>فقط فایل‌هایی که در تاریخچه تحویل ثبت شده‌اند قابل مشاهده هستند. پیش‌نمایش، تأیید خدمت یا عملیات مالی نیست.</Text>
      </View>
      <View style={s.card}>
        <Text style={s.label}>تاریخچه اجرای خدمت</Text>
        {execution.history.map(event=><View key={event.version} style={s.card}><Text style={s.label}>{executionLabels[event.toStatus]}</Text><Text style={s.text}>{event.summary}</Text><Text style={s.text}>{formatPersianDate(event.createdAt)}</Text></View>)}
      </View>
    </> : <Text style={s.text}>هنوز گزارشی از اجرای خدمت در دسترس نیست.</Text>}
    <View style={s.card}>
      <Text style={s.label}>تاریخچه درخواست</Text>
      {request.history.map(event=><View key={event.version} style={s.card}><Text style={s.label}>{actionLabels[event.action]}</Text><Text style={s.text}>{formatPersianDate(event.createdAt)}</Text></View>)}
    </View>
  </>;
}
export function ArtistServicesScreen({token,artistId}:{token:string;artistId:string}) {
  const [chosen,setChosen]=useState<CatalogItem|null>(null);
  const [kind,setKind]=useState<"catalog"|"requests">("catalog");
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<ListResult|null>(null);
  const [detail,setDetail]=useState<ServiceRequest|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    setResult(null);setDetail(null);setError("");
    if(selected){
      void readServiceRequest(token,artistId,selected,controller.signal).then(data=>{if(!controller.signal.aborted)setDetail(data);}).catch(()=>{if(!controller.signal.aborted)setError("دریافت جزئیات درخواست انجام نشد.");});
    }else{
      void readServicePage(token,artistId,kind,page,controller.signal).then(data=>{if(!controller.signal.aborted)setResult(data);}).catch(()=>{if(!controller.signal.aborted)setError("دریافت فهرست خدمات انجام نشد.");});
    }
    return ()=>controller.abort();
  },[token,artistId,kind,page,selected,retry]);
  function navigate(next:"catalog"|"requests"){setChosen(null);setResult(null);setDetail(null);setSelected(null);setKind(next);setPage(1);setRetry(v=>v+1);}
  const loading=!error&&!result&&!detail;
  return <ScrollView contentContainerStyle={s.content}>
    <Text style={s.title}>خدمات هنرمند</Text>
    <Text style={s.text}>درخواست‌ها توسط نگارین به همکار خدمات تخصیص می‌یابند. این بخش وضعیت واقعی سرور را نمایش می‌دهد و خرید یا مصرف اعتبار انجام نمی‌دهد.</Text>
    <View style={s.row}><Button label="فهرست خدمات" onPress={()=>navigate("catalog")} /><Button label="درخواست‌های من" onPress={()=>navigate("requests")} /></View>
    <ServiceIntakePanel key={artistId} token={token} artistId={artistId} item={chosen} onCancel={()=>setChosen(null)} onDone={id=>{setChosen(null);setResult(null);setDetail(null);setKind("requests");setPage(1);setSelected(id);setRetry(v=>v+1);}} />
    {selected ? <Button label="بازگشت به درخواست‌ها" onPress={()=>{setDetail(null);setSelected(null);}} /> : null}
    <Button label="تازه‌سازی" onPress={()=>setRetry(v=>v+1)} />
    {loading?<ActivityIndicator color="#07858f"/>:null}
    {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
    {selected&&detail?.id===selected ? <RequestDetail key={artistId+":"+detail.id} request={detail} token={token} artistId={artistId}/> : null}
    {!selected&&result?.kind===kind&&result.data.page===page ? <>
      <Text style={s.label}>{kind==="catalog"?"خدمات در دسترس":"درخواست‌های ثبت‌شده"} — صفحه {page}</Text>
      {result.data.items.length===0?<Text style={s.text}>در این صفحه موردی ثبت نشده است.</Text>:null}
      {result.kind==="catalog"?result.data.items.map(item=><View key={item.id} style={s.card}><Text style={s.label}>{item.title}</Text><Text style={s.text}>{item.description}</Text><Button label="انتخاب خدمت برای درخواست" onPress={()=>setChosen(item)}/></View>):result.data.items.map(item=><Pressable accessibilityRole="button" key={item.id} style={s.card} onPress={()=>{setDetail(null);setSelected(item.id);}}><Text style={s.label}>{item.title}</Text><Text style={s.text}>{requestLabels[item.status]}</Text>{item.assignment?.execution?<Text style={s.text}>اجرا: {executionLabels[item.assignment.execution.status]}</Text>:null}<Text style={s.text}>{formatPersianDate(item.createdAt)}</Text><Text style={s.label}>مشاهده جزئیات</Text></Pressable>)}
      <View style={s.row}><Button label="صفحه قبل" disabled={page<=1} onPress={()=>{setResult(null);setPage(v=>v-1);}}/><Button label="صفحه بعد" disabled={!result.data.hasMore||page>=1000} onPress={()=>{setResult(null);setPage(v=>v+1);}}/></View>
    </>:null}
  </ScrollView>;
}
const s=StyleSheet.create({
  content:{padding:16,paddingBottom:32,gap:12},card:{backgroundColor:"#fff",borderWidth:1,borderColor:"#c3dbdf",borderRadius:12,padding:12,gap:8},
  title:{fontSize:18,fontWeight:"700",color:"#041b65",textAlign:"right"},label:{fontSize:14,fontWeight:"700",color:"#041b65",textAlign:"right"},
  text:{fontSize:13,color:"#334155",lineHeight:22,textAlign:"right"},error:{color:"#b91c1c",textAlign:"right"},
  row:{flexDirection:"row",flexWrap:"wrap",gap:8},button:{backgroundColor:"#041b65",borderRadius:10,padding:10,alignItems:"center"},white:{color:"#fff",fontWeight:"700",fontSize:12},disabled:{opacity:0.45}
});
