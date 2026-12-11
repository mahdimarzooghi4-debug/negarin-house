import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { holdLabels, readFinancePage, readFinancePosition, type FinancePage, type FinancePosition } from "../domain/artist-finance";
import { formatToman } from "../domain/artist-data";

const preparationLabels={awaiting_acceptance:"در انتظار پذیرش",accepted:"پذیرفته‌شده",preparing:"در حال آماده‌سازی",packaging:"بسته‌بندی",ready_for_dispatch:"آماده ارسال"} as const;
const amount=(value:string|null)=>value===null?"نامشخص":value.startsWith("-")?"−"+formatToman(value.slice(1)):formatToman(value);
const status=(position:FinancePosition)=>position.settlementStatus==="blocked"?"دارای مانع بررسی تسویه":"در انتظار بررسی مالی";
function Button({label,disabled,onPress}:{label:string;disabled?:boolean;onPress:()=>void}){
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,disabled&&s.disabled]}><Text style={s.white}>{label}</Text></Pressable>;
}
function Amount({label,value}:{label:string;value:string|null}){
  return <View style={s.amountRow}><Text style={s.text}>{label}</Text><Text selectable style={s.amount}>{amount(value)}</Text></View>;
}
function Position({position:p}:{position:FinancePosition}){
  return <>
    <View style={s.card}>
      <Text style={s.title}>وضعیت مالی سفارش</Text>
      <Text selectable style={s.text}>شناسه: {p.orderId}</Text>
      <Text style={s.text}>ثبت سفارش (UTC): {p.createdAt}</Text>
      <Text style={s.text}>زمان پرداخت ثبت‌شده (UTC): {p.paidAt??"ثبت نشده"}</Text>
      <Text style={s.text}>آماده‌سازی: {preparationLabels[p.preparationStatus]}</Text>
      <Text style={s.text}>تأیید دریافت مشتری: {p.customerReceiptConfirmed?"ثبت شده":"ثبت نشده"}</Text>
      <Text style={s.label}>{status(p)}</Text>
      {p.holds.map(hold=><Text key={hold} style={s.warning}>• {holdLabels[hold]}</Text>)}
      <Amount label="مبلغ کالاهای هنرمند" value={p.merchandiseSubtotalToman}/>
      <Amount label="بازپرداخت تأییدشده" value={p.approvedRefundToman}/>
      <Amount label="مانده مبلغ کالا" value={p.remainingMerchandiseToman}/>
      <Amount label="مبلغ قابل بررسی برای تسویه" value={p.reviewableForSettlementToman}/>
      <Amount label="کمیسیون فروش" value={p.commissionToman}/>
      <Text style={s.text}>سهم هزینه ارسال: تعیین نشده و در این مبلغ لحاظ نشده است.</Text>
      <Amount label="بازپرداخت اجراشده ثبت‌شده در سامانه" value={p.recordedRefundExecutedToman}/>
      <Amount label="تسویه اجراشده ثبت‌شده در سامانه" value={p.recordedSettledToman}/>
      <Text style={s.text}>صفرِ اجرای ثبت‌شده به معنی نبود گردش بانکی در خارج سامانه نیست. مسیر اجرای تسویه و بازپرداخت هنوز فعال نشده است.</Text>
    </View>
    <View style={s.card}>
      <Text style={s.label}>اقلام همین هنرمند در سفارش</Text>
      {p.items.map(item=><View key={item.productId} style={s.card}><Text style={s.label}>{item.title}</Text><Text style={s.text}>تعداد: {item.quantity}</Text><Amount label="قیمت واحد ثبت‌شده" value={item.unitPriceToman}/></View>)}
    </View>
  </>;
}
export function ArtistFinanceScreen({token,artistId}:{token:string;artistId:string}){
  const [page,setPage]=useState(1),[selected,setSelected]=useState<string|null>(null),[retry,setRetry]=useState(0);
  const [data,setData]=useState<FinancePage|null>(null),[detail,setDetail]=useState<FinancePosition|null>(null),[error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();setData(null);setDetail(null);setError("");
    if(selected){
      void readFinancePosition(token,artistId,selected,controller.signal).then(p=>{if(!controller.signal.aborted)setDetail(p);}).catch(()=>{if(!controller.signal.aborted)setError("دریافت وضعیت مالی سفارش انجام نشد.");});
    }else{
      void readFinancePage(token,artistId,page,controller.signal).then(p=>{if(!controller.signal.aborted)setData(p);}).catch(()=>{if(!controller.signal.aborted)setError("دریافت صورت‌وضعیت مالی انجام نشد.");});
    }
    return ()=>controller.abort();
  },[token,artistId,page,selected,retry]);
  return <ScrollView contentContainerStyle={s.content}>
    <Text style={s.title}>امور مالی هنرمند</Text>
    <Text style={s.text}>صورت‌وضعیت سفارش‌های داخلی ثبت‌شده؛ این صفحه موجودی کیف پول، مانده بانکی یا مجوز برداشت نیست. مبلغ قابل بررسی، تعهد پرداخت یا تسویه قطعی محسوب نمی‌شود.</Text>
    <View style={s.row}>
      {selected?<Button label="بازگشت به فهرست" onPress={()=>{setDetail(null);setSelected(null);}}/>:null}
      <Button label="تازه‌سازی" onPress={()=>{setData(null);setDetail(null);setRetry(v=>v+1);}}/>
    </View>
    {!error&&!data&&!detail?<ActivityIndicator color="#07858f"/>:null}
    {error?<Text accessibilityRole="alert" style={s.warning}>{error}</Text>:null}
    {selected&&detail?.orderId===selected?<Position position={detail}/>:null}
    {!selected&&data?.page===page?<>
      <View style={s.card}>
        <Text style={s.label}>جمع همین صفحه — صفحه {page}</Text>
        <Amount label="مبلغ کالاها" value={data.pageTotals.merchandiseSubtotalToman}/>
        <Amount label="بازپرداخت تأییدشده" value={data.pageTotals.approvedRefundToman}/>
        <Amount label="قابل بررسی برای تسویه" value={data.pageTotals.reviewableForSettlementToman}/>
        <Text style={s.text}>این جمع فقط مربوط به اقلام صفحه حاضر است؛ جمع کل حساب نیست.</Text>
      </View>
      {data.items.length===0?<Text style={s.text}>سفارشی در این صفحه ثبت نشده است.</Text>:null}
      {data.items.map(p=><Pressable accessibilityRole="button" key={p.orderId} style={s.card} onPress={()=>{setData(null);setSelected(p.orderId);}}>
        <Text style={s.label}>{p.items.length===1?p.items[0]!.title:"سفارش"}</Text>
        <Text style={s.text}>{status(p)} · {p.createdAt.slice(0,10)}</Text>
        <Amount label="مبلغ کالاها" value={p.merchandiseSubtotalToman}/>
        <Amount label="قابل بررسی برای تسویه" value={p.reviewableForSettlementToman}/>
        <Text style={s.label}>مشاهده جزئیات و موانع بررسی</Text>
      </Pressable>)}
      <View style={s.row}>
        <Button label="صفحه قبل" disabled={page<=1} onPress={()=>{setData(null);setPage(v=>v-1);}}/>
        <Button label="صفحه بعد" disabled={!data.hasMore||page>=1000} onPress={()=>{setData(null);setPage(v=>v+1);}}/>
      </View>
    </>:null}
  </ScrollView>;
}
const s=StyleSheet.create({content:{padding:16,paddingBottom:32,gap:12},card:{backgroundColor:"#fff",borderWidth:1,borderColor:"#c3dbdf",borderRadius:12,padding:12,gap:8},title:{fontSize:18,fontWeight:"700",color:"#041b65",textAlign:"right"},label:{fontSize:14,fontWeight:"700",color:"#041b65",textAlign:"right"},text:{fontSize:13,color:"#334155",lineHeight:22,textAlign:"right"},warning:{color:"#b91c1c",textAlign:"right",lineHeight:22},amountRow:{gap:2,borderTopWidth:1,borderTopColor:"#e5e7eb",paddingTop:6},amount:{color:"#041b65",fontSize:16,fontWeight:"700",textAlign:"right"},row:{flexDirection:"row",flexWrap:"wrap",gap:8},button:{backgroundColor:"#041b65",borderRadius:10,padding:10,alignItems:"center"},white:{color:"#fff",fontWeight:"700"},disabled:{opacity:0.45}});
