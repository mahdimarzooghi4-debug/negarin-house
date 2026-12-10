import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { ApiError } from "../api/client";
import { CustomerAccess } from "./CustomerAccount";
import { Action, commerce as s, persian } from "./CommerceUI";
import { cartReady, readCheckout, refreshReview, selectReview, type CheckoutReview, type CheckoutSnapshot } from "./checkout";
import { toman } from "./catalog";

export function CheckoutScreen({ onBack, onAddresses }: { onBack: () => void; onAddresses: () => void }) {
  return <CustomerAccess render={({ token, onUnauthorized }) => <Review key={token} token={token} onUnauthorized={onUnauthorized} onBack={onBack} onAddresses={onAddresses} />} />;
}
function Review({ token, onUnauthorized, onBack, onAddresses }: { token: string; onUnauthorized: () => void; onBack: () => void; onAddresses: () => void }) {
  const [snapshot, setSnapshot] = useState<CheckoutSnapshot | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [review, setReview] = useState<CheckoutReview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const request = useRef<AbortController | null>(null);
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setSnapshot(null); setSelected(null); setReview(null); setError(""); setBusy(false); lock.current = false;
    void readCheckout(token, controller.signal).then(result => {
      if (!controller.signal.aborted) setSnapshot(result);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("دریافت اطلاعات سفارش انجام نشد.");
    });
    return () => { controller.abort(); request.current?.abort(); request.current = null; };
  }, [token, retry, onUnauthorized]);
  async function confirm() {
    if (!snapshot || !selected || lock.current || request.current?.signal.aborted) return;
    lock.current = true;
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setError("");
    try {
      const expected = selectReview(snapshot, selected);
      const fresh = await refreshReview(token, expected, controller.signal);
      if (!controller.signal.aborted) setReview(fresh);
    } catch (reason) {
      if (controller.signal.aborted) return;
      setSnapshot(null); setSelected(null); setReview(null);
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("اطلاعات سفارش تأیید نشد. تازه‌سازی و دوباره انتخاب کنید.");
    } finally { if (!controller.signal.aborted) { lock.current = false; setBusy(false); } }
  }
  return <View style={s.flex}>
    <View style={s.header}><Text style={s.title}>{review ? "بررسی سفارش" : "اطلاعات ارسال"}</Text><Pressable accessibilityRole="button" accessibilityLabel="بازگشت به سبد" disabled={busy} onPress={onBack} style={s.back}><Text style={s.stepText}>←</Text></Pressable></View>
    <ScrollView contentContainerStyle={s.content}>
      {!snapshot && !error ? <ActivityIndicator color="#07858f" /> : null}
      {error ? <><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="تازه‌سازی اطلاعات" onPress={() => setRetry(v => v + 1)} /></> : null}
      {snapshot && !review ? <>
        {!cartReady(snapshot.cart) ? <Text style={s.error}>سبد خرید برای ادامه آماده نیست. سبد را بررسی کنید.</Text> : null}
        <Text style={s.title}>آدرس تحویل را انتخاب کنید</Text>
        {snapshot.book.addresses.length === 0 ? <Text style={s.muted}>هنوز آدرسی ثبت نشده است.</Text> : null}
        {snapshot.book.addresses.map(address => <Pressable key={address.id} accessibilityRole="radio" accessibilityState={{ checked: selected === address.id, disabled: busy }} disabled={busy} onPress={() => setSelected(address.id)} style={selected === address.id ? s.note : s.card}>
          <Text style={s.title}>{address.recipientName}{address.isDefault ? " · پیش‌فرض" : ""}</Text>
          <Text style={s.text}>{address.province}، {address.city}، {address.fullAddress}</Text>
          <Text style={s.code}>{persian(address.recipientPhone)}</Text>
          <Text style={s.text}>کد پستی: {persian(address.postalCode)}</Text>
          <Text style={s.muted}>{selected === address.id ? "انتخاب شده" : "انتخاب این آدرس"}</Text>
        </Pressable>)}
        <Action label="مدیریت آدرس‌ها" disabled={busy} onPress={onAddresses} />
        <Action label={busy ? "در حال بررسی…" : "بررسی سفارش"} disabled={busy || !selected || !cartReady(snapshot.cart)} onPress={() => void confirm()} />
      </> : null}
      {review ? <>
        <View style={s.card}><Text style={s.title}>آدرس انتخاب‌شده</Text><Text style={s.text}>{review.address.recipientName}</Text><Text style={s.text}>{review.address.province}، {review.address.city}، {review.address.fullAddress}</Text><Text style={s.code}>{persian(review.address.recipientPhone)}</Text><Text style={s.text}>کد پستی: {persian(review.address.postalCode)}</Text></View>
        <Text style={s.title}>اقلام سفارش</Text>
        {review.items.map(item => <View style={s.card} key={item.productId}><Text style={s.text}>{item.product?.title}</Text><Text style={s.muted}>تعداد: {persian(item.quantity)}</Text>{item.lineSubtotalToman !== null ? <Text style={s.price}>{toman(item.lineSubtotalToman)}</Text> : null}</View>)}
        <View style={s.card}><Text style={s.title}>جمع بهای آثار</Text><Text style={s.price}>{toman(review.subtotalToman)}</Text><Text style={s.muted}>هزینه ارسال در این مرحله مشخص نیست.</Text></View>
        <Text style={s.muted}>این بررسی فقط خواندنی است؛ سفارش، رزرو موجودی و پرداخت انجام نشده‌اند.</Text>
        <Action label="تازه‌سازی و انتخاب دوباره" onPress={() => setRetry(v => v + 1)} />
        <Action label="ثبت سفارش و رزرو آثار" disabled onPress={() => {}} />
      </> : null}
    </ScrollView>
  </View>;
}
