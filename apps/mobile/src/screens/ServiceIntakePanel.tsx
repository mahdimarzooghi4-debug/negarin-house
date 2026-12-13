import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { dispatchServiceRequest, normalizeServiceDescription, prepareServiceRequest, readPendingService, recoverServiceRequest, type ServiceCommand } from "../domain/service-request-journal";
import type { CatalogItem } from "../domain/artist-services";

function Button({label,disabled,onPress}:{label:string;disabled?:boolean;onPress:()=>void}){
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,disabled&&s.disabled]}><Text style={s.white}>{label}</Text></Pressable>;
}
export function ServiceIntakePanel({token,artistId,item,onDone,onCancel}:{token:string;artistId:string;item:CatalogItem|null;onDone:(id:string)=>void;onCancel:()=>void}){
  const [pending,setPending]=useState<ServiceCommand|null>(null);
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[draft,setDraft]=useState("");
  const life=useRef<AbortController|null>(null),lock=useRef(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();life.current=controller;lock.current=false;
    setPending(null);setReady(false);setBusy(false);setError("");setNotice("");
    void readPendingService(token,artistId,controller.signal).then(value=>{if(!controller.signal.aborted){setPending(value);setReady(true);}}).catch(()=>{if(!controller.signal.aborted)setError("دریافت وضعیت بازیابی ممکن نشد؛ ثبت درخواست تازه غیرفعال است.");});
    return ()=>controller.abort();
  },[token,artistId,reload]);
  useEffect(()=>{setDraft("");},[item?.id,token,artistId]);
  async function run(action:"prepare"|"recover"|"send"){
    const signal=life.current?.signal;
    if(!signal||signal.aborted||lock.current||!ready||busy)return;
    if(action==="prepare"&&(!item||pending))return;
    if(action!=="prepare"&&!pending)return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      if(action==="prepare"&&item){
        const description=normalizeServiceDescription(draft);
        const saved=await prepareServiceRequest(token,artistId,item,description,signal);
        if(!signal.aborted){setPending(saved);setNotice("درخواست در حافظه امن آماده شد؛ هنوز در سرور ثبت نشده است.");}
      }else if(pending){
        const result=action==="recover"?await recoverServiceRequest(token,artistId,pending,signal):await dispatchServiceRequest(token,artistId,pending,signal);
        if(!signal.aborted){
          if(result.status==="found"){setPending(null);setDraft("");onDone(result.request.id);}
          else setNotice("ثبت درخواست هنوز تأیید نشده است. ارسال فقط با اقدام صریح شما و همان شناسه انجام می‌شود.");
        }
      }
    }catch{
      if(!signal.aborted){setReady(false);setError("نتیجه عملیات تأیید نشد. ابتدا وضعیت درخواست ذخیره‌شده را دوباره بررسی کنید.");}
    }finally{if(!signal.aborted){lock.current=false;setBusy(false);}}
  }
  if(!pending&&!item&&ready&&!error)return null;
  return <View style={s.card}>
    <Text style={s.label}>{pending?"درخواست آماده یا در انتظار بازیابی":"درخواست خدمت"}</Text>
    {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
    {notice?<Text style={s.text}>{notice}</Text>:null}
    {!ready?<><Button label="بررسی دوباره وضعیت ذخیره‌شده" disabled={busy} onPress={()=>setReload(v=>v+1)}/>{!error?<ActivityIndicator color="#07858f"/>:null}</>:null}
    {pending&&ready?<><Text style={s.text}>شرح ثبت‌شده: {pending.description}</Text><Text selectable style={s.text}>شناسه خدمت: {pending.serviceId}</Text>
      <Text style={s.text}>این درخواست ممکن است قبلاً به سرور رسیده باشد. بررسی نتیجه هیچ درخواست جدیدی ایجاد نمی‌کند.</Text>
      <Button label="بررسی نتیجه ثبت" disabled={busy} onPress={()=>void run("recover")}/>
      <Button label="تأیید ارسال همین درخواست" disabled={busy} onPress={()=>void run("send")}/>
    </>:null}
    {!pending&&ready&&item?<><Text style={s.label}>{item.title}</Text><Text style={s.text}>{item.description}</Text>
      <Text style={s.text}>شرح درخواست (حداکثر ۲۰۰۰ نویسه، بدون خط جدید)</Text>
      <TextInput accessibilityLabel="شرح درخواست" value={draft} onChangeText={setDraft} maxLength={2000} editable={!busy} style={s.input}/>
      <Text style={s.text}>ثبت درخواست به معنی خرید، پرداخت، مصرف اعتبار یا انتخاب همکار نیست.</Text>
      <Button label="آماده‌سازی درخواست برای تأیید" disabled={busy||!draft.trim()} onPress={()=>void run("prepare")}/>
      <Button label="انصراف از انتخاب خدمت" disabled={busy} onPress={onCancel}/>
    </>:null}
    {busy?<ActivityIndicator color="#07858f"/>:null}
  </View>;
}
const s=StyleSheet.create({card:{backgroundColor:"#fff",borderWidth:1,borderColor:"#c3dbdf",borderRadius:12,padding:12,gap:8},label:{fontSize:14,fontWeight:"700",color:"#041b65",textAlign:"right"},text:{fontSize:13,color:"#334155",lineHeight:22,textAlign:"right"},error:{color:"#b91c1c",textAlign:"right"},button:{backgroundColor:"#041b65",borderRadius:10,padding:10,alignItems:"center"},white:{color:"#fff",fontWeight:"700"},disabled:{opacity:0.45},input:{borderWidth:1,borderColor:"#c3dbdf",borderRadius:10,padding:10,color:"#041b65",textAlign:"right"}});
