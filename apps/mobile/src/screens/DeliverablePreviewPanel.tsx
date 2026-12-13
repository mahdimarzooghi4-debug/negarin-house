import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { fetch } from "expo/fetch";
import { readDeliverableLease, type Deliverable } from "../domain/artist-services";
import { fetchDeliverablePreview, type DeliverablePreview } from "../domain/deliverable-preview";
declare const __DEV__:boolean;
export function DeliverablePreviewPanel({token,artistId,requestId,assignmentId,file,onClose}:{token:string;artistId:string;requestId:string;assignmentId:string;file:Deliverable;onClose:()=>void}){
  const [preview,setPreview]=useState<DeliverablePreview|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const active=useRef<AbortController|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  function stop(){
    active.current?.abort();active.current=null;
    if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}
  }
  useEffect(()=>{
    const subscription=AppState.addEventListener("change",state=>{
      if(state!=="active"){stop();setPreview(null);setBusy(false);setError("پیش‌نمایش بسته شد؛ برای مشاهده دوباره اقدام کنید.");}
    });
    return ()=>{subscription.remove();stop();};
  },[token,artistId,requestId,assignmentId,file.id]);
  async function load(){
    if(active.current||AppState.currentState!=="active")return;
    const controller=new AbortController();active.current=controller;
    setPreview(null);setError("");setBusy(true);
    timer.current=setTimeout(()=>{if(active.current===controller){stop();setPreview(null);setBusy(false);setError("مهلت دریافت فایل پایان یافت.");}},300000);
    try{
      const lease=await readDeliverableLease(token,artistId,requestId,assignmentId,file,__DEV__,controller.signal);
      if(controller.signal.aborted||active.current!==controller)return;
      if(timer.current!==null)clearTimeout(timer.current);
      timer.current=setTimeout(()=>{if(active.current===controller){stop();setPreview(null);setBusy(false);setError("مهلت پیش‌نمایش پایان یافت.");}},Math.max(0,lease.expiresAt-Date.now()));
      const result=await fetchDeliverablePreview(lease,(url,options)=>fetch(url,options),controller.signal);
      if(!controller.signal.aborted&&active.current===controller&&AppState.currentState==="active"){setPreview(result);setBusy(false);}
    }catch{
      if(active.current===controller){stop();setBusy(false);setPreview(null);setError("دریافت یا اعتبارسنجی فایل انجام نشد.");}
    }
  }
  return <View style={s.card}>
    <Text style={s.label}>{file.label}</Text>
    <Text style={s.text}>پیش‌نمایش خصوصی؛ لینک موقت فقط برای دریافت در همین صفحه استفاده می‌شود.</Text>
    {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
    {busy?<ActivityIndicator color="#07858f"/>:null}
    {preview?.kind==="text"?<Text selectable style={s.text}>{preview.text}</Text>:null}
    {preview?.kind==="image"?<Image accessibilityLabel="تصویر تحویلی خدمت" source={{uri:preview.uri}} resizeMode="contain" style={s.image} onError={()=>{stop();setPreview(null);setError("نمایش تصویر انجام نشد.");}}/>:null}
    {!preview&&!busy?<Pressable accessibilityRole="button" style={s.button} onPress={()=>void load()}><Text style={s.white}>دریافت و مشاهده فایل</Text></Pressable>:null}
    <Pressable accessibilityRole="button" style={s.button} onPress={()=>{stop();setPreview(null);onClose();}}><Text style={s.white}>بستن پیش‌نمایش</Text></Pressable>
  </View>;
}
const s=StyleSheet.create({card:{backgroundColor:"#fff",borderWidth:1,borderColor:"#c3dbdf",borderRadius:12,padding:12,gap:8},label:{fontSize:14,fontWeight:"700",color:"#041b65",textAlign:"right"},text:{fontSize:13,color:"#334155",lineHeight:22,textAlign:"right"},error:{color:"#b91c1c",textAlign:"right"},button:{backgroundColor:"#041b65",borderRadius:10,padding:10,alignItems:"center"},white:{color:"#fff",fontWeight:"700"},image:{width:"100%",height:260,backgroundColor:"#f3f4f6"}});
