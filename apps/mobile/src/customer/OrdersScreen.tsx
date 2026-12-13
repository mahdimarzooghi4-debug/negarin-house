import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { ApiError } from "../api/client";
import { CustomerAccess } from "./CustomerAccount";
import { readOrder, readOrderImage, readOrders, orderStatusLabels, paymentStatusLabels, preparationStatusLabels, shipmentIssueLabels, type CustomerOrder, type OrderPage, type ShipmentIssue } from "./orders";
import { Action, commerce as s, persian } from "./CommerceUI";
import { toman } from "./catalog";
import { canCancelReservation, cancelReservation } from "./cancellation";
import { canConfirmReceipt, canReportIssue, eligibleShipment, issueOptions, normalizeIssue, submitShipmentOutcome, type OutcomeIntent } from "./shipment-outcomes";
export function OrdersScreen({ onBack }: { onBack: () => void }) {
  return <CustomerAccess render={({ token, onUnauthorized }) => <Orders key={token} token={token} onUnauthorized={onUnauthorized} onBack={onBack} />} />;
}
function Orders({ token, onUnauthorized, onBack }: { token: string; onUnauthorized: () => void; onBack: () => void }) {
  const [selected, setSelected] = useState<string | null>(null); const [page, setPage] = useState(1);
  const [data, setData] = useState<OrderPage | null>(null); const [error, setError] = useState(""); const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (selected) return;
    const controller = new AbortController(); setData(null); setError("");
    void readOrders(token, page, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError(reason instanceof Error ? reason.message : "دریافت سفارش‌ها انجام نشد.");
    });
    return () => controller.abort();
  }, [token, page, retry, selected, onUnauthorized]);
  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => { if (selected) setSelected(null); else onBack(); return true; });
    return () => handler.remove();
  }, [selected, onBack]);
  return <View style={s.flex}><View style={s.header}><Text style={s.title}>{selected ? "جزئیات سفارش" : "سفارش‌های من"}</Text><Pressable accessibilityRole="button" accessibilityLabel="بازگشت" onPress={() => selected ? setSelected(null) : onBack()} style={s.back}><Text style={s.stepText}>←</Text></Pressable></View>
    {selected ? <OrderDetail key={selected} id={selected} token={token} onUnauthorized={onUnauthorized} /> : <ScrollView contentContainerStyle={s.content}>
      <Text style={s.muted}>همه سفارش‌های این حساب</Text>
      {!data && !error ? <ActivityIndicator color="#07858f" /> : null}
      {error ? <><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="تلاش دوباره" onPress={() => setRetry(v => v + 1)} /></> : null}
      {data?.items.map(order => <Pressable key={order.id} accessibilityRole="button" accessibilityLabel="مشاهده جزئیات سفارش" onPress={() => setSelected(order.id)} style={s.card}><Text style={s.title}>{order.items[0]?.title}</Text><Text style={s.text}>{orderStatusLabels[order.status]}</Text><Text style={s.muted}>{paymentStatusLabels[order.paymentStatus]}</Text><Text style={s.price}>{toman(order.subtotalToman)}</Text><Text style={s.muted}>{persian(order.items.length)} اثر</Text></Pressable>)}
      {data?.items.length === 0 ? <Text style={s.muted}>سفارشی برای این حساب ثبت نشده است.</Text> : null}
      {data ? <View style={s.row}><Action label="قبلی" disabled={page === 1} onPress={() => setPage(v => v - 1)} /><Text style={s.text}>{persian(page)}</Text><Action label="بعدی" disabled={!data.hasMore || page >= 1000} onPress={() => setPage(v => v + 1)} /></View> : null}
    </ScrollView>}
  </View>;
}
function OrderDetail({ token, id, onUnauthorized }: { token: string; id: string; onUnauthorized: () => void }) {
  const [order, setOrder] = useState<CustomerOrder | null>(null); const [error, setError] = useState(""); const [retry, setRetry] = useState(0);
  const [confirming, setConfirming] = useState(false); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState("");
  const [outcome, setOutcome] = useState<{ id: string; kind: "receipt" | "issue" } | null>(null);
  const [issueKind, setIssueKind] = useState<ShipmentIssue["kind"]>("not_received");
  const [description, setDescription] = useState(""); const [formError, setFormError] = useState("");
  const lifecycle = useRef<AbortController | null>(null); const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); lifecycle.current = controller; setOrder(null); setError(""); setNotice(""); setConfirming(false); setOutcome(null); setDescription(""); setFormError(""); setBusy(false); lock.current = false;
    void readOrder(token, id, controller.signal).then(result => { if (!controller.signal.aborted) setOrder(result); }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError(reason instanceof Error ? reason.message : "دریافت سفارش انجام نشد.");
    });
    return () => controller.abort();
  }, [token, id, retry, onUnauthorized]);
  async function cancel() {
    const signal = lifecycle.current?.signal;
    if (!order || !confirming || !canCancelReservation(order) || !signal || signal.aborted || lock.current) return;
    lock.current = true; setBusy(true); setConfirming(false); setError(""); setNotice("");
    try {
      const result = await cancelReservation(token, order, signal);
      if (!signal.aborted) { setOrder(result.order); setNotice(result.order.status === "expired" ? "سرور انقضای رزرو را تأیید کرد." : result.kind === "already-released" ? "این رزرو قبلاً لغو شده است." : "لغو رزرو توسط سرور تأیید شد."); }
    } catch (reason) {
      if (signal.aborted) return;
      setOrder(null);
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("نتیجه لغو تأیید نشد. ابتدا وضعیت سفارش را دوباره از سرور دریافت کنید.");
    } finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  async function submitOutcome() {
    const signal = lifecycle.current?.signal;
    if (!order || !outcome || !signal || signal.aborted || lock.current) return;
    let intent: OutcomeIntent;
    try { intent = outcome.kind === "receipt" ? { kind: "receipt" } : { kind: "issue", issueKind, description: normalizeIssue(description) }; }
    catch { setFormError("شرح مشکل باید بین ۱ تا ۲۰۰۰ نویسه و بدون نویسهٔ کنترلی باشد."); return; }
    lock.current = true; setBusy(true); setError(""); setNotice(""); setFormError("");
    try {
      const fresh = await submitShipmentOutcome(token, order, outcome.id, intent, signal);
      if (!signal.aborted) { setOrder(fresh); setOutcome(null); setDescription(""); setNotice(intent.kind === "receipt" ? "تأیید دریافت توسط سرور ثبت شد." : "گزارش مشکل توسط سرور ثبت شد."); }
    } catch (reason) {
      if (signal.aborted) return;
      setOrder(null); setOutcome(null); setDescription("");
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("نتیجه ثبت تأیید نشد. ابتدا وضعیت سفارش را دوباره از سرور دریافت کنید.");
    } finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  return <ScrollView contentContainerStyle={s.content}>
    {!order && !error ? <ActivityIndicator color="#07858f" /> : null}
    {error ? <><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="تلاش دوباره" onPress={() => setRetry(v => v + 1)} /></> : null}
    {notice ? <Text accessibilityRole="alert" style={s.text}>{notice}</Text> : null}
    {order ? <>
      <View style={s.card}><Text style={s.title}>{orderStatusLabels[order.status]}</Text><Text style={s.text}>{paymentStatusLabels[order.paymentStatus]}</Text><Text style={s.muted}>شناسه سفارش</Text><Text selectable style={s.code}>{order.id}</Text>{order.status === "reserved" ? <><Text style={s.muted}>مهلت رزرو اعلام‌شده از سرور (UTC)</Text><Text style={s.code}>{order.reservedUntil}</Text></> : null}</View>
      {canCancelReservation(order) ? <View style={s.card}><Text style={s.title}>لغو رزرو پرداخت‌نشده</Text><Text style={s.muted}>لغو رزرو باعث آزادسازی موجودی توسط سرور می‌شود. این عملیات بازپرداخت وجه نیست.</Text>{confirming ? <><Text style={s.text}>آیا از لغو همین رزرو اطمینان دارید؟</Text><Action label="تأیید لغو رزرو" disabled={busy} onPress={() => void cancel()} /><Action label="انصراف" disabled={busy} onPress={() => setConfirming(false)} /></> : <Action label={busy ? "در حال بررسی لغو…" : "درخواست لغو رزرو"} disabled={busy} onPress={() => setConfirming(true)} />}</View> : null}
      <Action label="تازه‌سازی وضعیت سفارش" disabled={busy} onPress={() => { if (!lock.current) setRetry(v => v + 1); }} />
      {order.preparation.map((group, index) => <View key={index} style={s.card}><Text style={s.title}>{preparationStatusLabels[group.status]}</Text>{group.items.map(id => <Text key={id} style={s.text}>{order.items.find(item => item.productId === id)?.title}</Text>)}
        {group.shipment ? <View style={s.note}><Text style={s.text}>گزارش ارسال هنرمند</Text><Text style={s.text}>{group.shipment.carrierName}</Text><Text selectable style={s.code}>{group.shipment.trackingCode}</Text><Text style={s.muted}>تأیید شرکت حمل ثبت نشده است.</Text>{group.shipment.receivedAt ? <Text style={s.text}>دریافت توسط مشتری تأیید شده است.</Text> : <Text style={s.muted}>دریافت توسط مشتری هنوز تأیید نشده است.</Text>}
          {group.shipment.issue ? <><Text style={s.text}>{shipmentIssueLabels[group.shipment.issue.kind]}</Text><Text style={s.text}>{group.shipment.issue.description}</Text><Text style={s.muted}>{group.shipment.issue.status === "closed" ? "بررسی بسته شده" : group.shipment.issue.status === "in_review" ? "در حال بررسی" : "مشکل ثبت شده"}</Text>{group.shipment.issue.resolutionSummary ? <Text style={s.text}>{group.shipment.issue.resolutionSummary}</Text> : null}{group.shipment.issue.refundReview ? <Text style={s.muted}>{group.shipment.issue.refundReview.decision === "approved" ? "بازپرداخت تأیید شده؛ اجرای وجه انجام نشده است." : "درخواست بازپرداخت رد شده است."}</Text> : null}</> : null}
          {eligibleShipment(order, group.shipment.id) ? <>
            {!outcome && canConfirmReceipt(group.shipment) ? <Action label="تأیید دریافت مرسوله" disabled={busy} onPress={() => { setOutcome({ id: group.shipment!.id, kind: "receipt" }); setFormError(""); }} /> : null}
            {!outcome && canReportIssue(group.shipment) ? <Action label="گزارش مشکل مرسوله" disabled={busy} onPress={() => { setOutcome({ id: group.shipment!.id, kind: "issue" }); setIssueKind(group.shipment!.receivedAt ? "damaged" : "not_received"); setDescription(""); setFormError(""); }} /> : null}
            {outcome?.id === group.shipment.id ? <View style={s.card}>
              {outcome.kind === "receipt" ? <Text style={s.text}>تأیید می‌کنم همین مرسوله را دریافت کرده‌ام. این تأیید به معنی پذیرش کیفیت کالا یا تسویه وجه نیست.</Text> : <>
                <Text style={s.title}>نوع مشکل</Text>
                {issueOptions(group.shipment).map(kind => <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: issueKind === kind, disabled: busy }} disabled={busy} onPress={() => setIssueKind(kind)} style={issueKind === kind ? s.note : s.card}><Text style={s.text}>{shipmentIssueLabels[kind]}</Text></Pressable>)}
                <Text style={s.title}>شرح مشکل</Text>
                <TextInput accessibilityLabel="شرح مشکل" value={description} onChangeText={setDescription} editable={!busy} maxLength={2000} placeholder="شرح مشکل در یک خط" style={[s.text, { borderWidth: 1, borderColor: "#c3dbdf", padding: 10, borderRadius: 8 }]} />
                <Text style={s.muted}>ثبت گزارش به معنی بازپرداخت یا تأیید خسارت نیست.</Text>
              </>}
              {formError ? <Text accessibilityRole="alert" style={s.error}>{formError}</Text> : null}
              <Action label={busy ? "در حال ثبت…" : outcome.kind === "receipt" ? "ثبت تأیید دریافت" : "ثبت گزارش مشکل"} disabled={busy} onPress={() => void submitOutcome()} />
              <Action label="انصراف" disabled={busy} onPress={() => { setOutcome(null); setDescription(""); setFormError(""); }} />
            </View> : null}
          </> : null}
        </View> : null}
      </View>)}
      {order.items.map(item => <View key={item.productId} style={s.card}>{item.imageIds[0] ? <OrderItemImage token={token} orderId={order.id} imageId={item.imageIds[0]} onUnauthorized={onUnauthorized} /> : null}<Text style={s.title}>{item.title}</Text><Text style={s.muted}>تعداد: {persian(item.quantity)}</Text><Text style={s.price}>{toman(item.lineSubtotalToman)}</Text></View>)}
      <View style={s.note}><Text style={s.title}>آدرس ثبت‌شده سفارش</Text><Text style={s.text}>{order.shippingAddress.recipientName}</Text><Text style={s.text}>{order.shippingAddress.province}، {order.shippingAddress.city}</Text><Text style={s.text}>{order.shippingAddress.fullAddress}</Text><Text style={s.text}>کد پستی: {persian(order.shippingAddress.postalCode)}</Text><Text style={s.text}>{persian(order.shippingAddress.recipientPhone)}</Text></View>
      <View style={s.card}><Text style={s.title}>خلاصه پرداخت</Text><Text style={s.text}>{paymentStatusLabels[order.paymentStatus]}</Text><Text style={s.price}>جمع کالاها: {toman(order.subtotalToman)}</Text></View>
    </> : null}
  </ScrollView>;
}

function OrderItemImage({ token, orderId, imageId, onUnauthorized }: { token: string; orderId: string; imageId: string; onUnauthorized: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setUrl(null); setFailed(false);
    void readOrderImage(token, orderId, imageId, controller.signal).then(value => {
      if (!controller.signal.aborted) setUrl(value);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      setFailed(true);
    });
    return () => controller.abort();
  }, [token, orderId, imageId, onUnauthorized]);
  if (!url && !failed) return <View style={{ minHeight: 140, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#07858f" /></View>;
  if (!url || failed) return <Text style={s.muted}>تصویر این کالا در دسترس نیست.</Text>;
  return <Image accessibilityLabel="تصویر ثبت‌شدهٔ کالا در سفارش" source={{ uri: url }} resizeMode="cover" onError={() => setFailed(true)} style={{ width: "100%", height: 180, borderRadius: 8, backgroundColor: "#f2f5f5", marginBottom: 10 }} />;
}
