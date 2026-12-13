import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { readGrowthRegistry, type GrowthRegistry } from "../domain/artist-growth";

export function ArtistGrowthScreen({token,artistId}:{token:string;artistId:string}){
  const [registry,setRegistry]=useState<GrowthRegistry|null>(null);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setRegistry(null);setError("");
    void readGrowthRegistry(token,artistId,controller.signal).then(result=>{
      if(!controller.signal.aborted)setRegistry(result);
    }).catch(()=>{
      if(!controller.signal.aborted)setError("دریافت سطوح مصوب رشد انجام نشد. اطلاعات جایگزین نمایش داده نمی‌شود.");
    });
    return ()=>controller.abort();
  },[token,artistId,retry]);
  return <ScrollView contentContainerStyle={s.content}>
    <Text style={s.title}>مرکز رشد هنرمند</Text>
    <Text style={s.text}>آشنایی با سطوح مصوب رشد در نگارین</Text>
    <Pressable accessibilityRole="button" style={s.button} onPress={()=>{setRegistry(null);setError("");setRetry(v=>v+1);}}><Text style={s.white}>تازه‌سازی</Text></Pressable>
    {!registry&&!error?<ActivityIndicator color="#07858f"/>:null}
    {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
    {registry?<>
      <View style={s.card}>
        <Text style={s.label}>سطوح مصوب به ترتیب</Text>
        {registry.levels.map(level=><View key={level.order} style={s.level}><Text style={s.label}>{new Intl.NumberFormat("fa-IR").format(level.order)} — {level.name}</Text></View>)}
        <Text style={s.text}>سطح رشد قابل خرید نیست.</Text>
      </View>
      <View style={s.card}>
        <Text style={s.label}>وضعیت شخصی رشد</Text>
        <Text style={s.text}>در قرارداد فعلی سامانه، سطح اختصاص‌یافته، امتیاز، تاریخچه رشد و معیار ارتقا یا تنزل ارائه نمی‌شود. هیچ سطحی برای شما فرض نشده است.</Text>
        <Text style={s.text}>این فهرست معرفی سطوح است و به معنای ارزیابی، پیشرفت یا تأیید ارتقای شما نیست.</Text>
      </View>
    </>:null}
  </ScrollView>;
}
const s=StyleSheet.create({content:{padding:16,paddingBottom:32,gap:12},card:{backgroundColor:"#fff",borderWidth:1,borderColor:"#c3dbdf",borderRadius:12,padding:12,gap:8},title:{fontSize:18,fontWeight:"700",color:"#041b65",textAlign:"right"},label:{fontSize:15,fontWeight:"700",color:"#041b65",textAlign:"right"},text:{fontSize:13,color:"#334155",lineHeight:22,textAlign:"right"},level:{borderTopWidth:1,borderTopColor:"#e5e7eb",paddingVertical:12},error:{color:"#b91c1c",textAlign:"right"},button:{backgroundColor:"#041b65",borderRadius:10,padding:10,alignItems:"center"},white:{color:"#fff",fontWeight:"700"}});
