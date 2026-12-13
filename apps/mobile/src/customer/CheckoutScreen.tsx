import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { ApiError } from "../api/client";
import { CustomerAccess } from "./CustomerAccount";
import { Action, commerce as s, persian } from "./CommerceUI";
import { cartReady, refreshReview, selectReview, type CheckoutReview, type CheckoutSnapshot } from "./checkout";
import { loadCheckoutEntry } from "./checkout-entry";
import { dispatchReservation, prepareReservation, recoverReservation, type ReservationCommand } from "./reservation-journal";
import { orderStatusLabels, paymentStatusLabels, type CustomerOrder } from "./orders";
import { toman } from "./catalog";

type Props = { onBack: () => void; onAddresses: () => void; onOrders: () => void; recoveryOnly?: boolean };
export function CheckoutScreen(props: Props) {
  return <CustomerAccess render={({ token, onUnauthorized }) => <Review key={token} token={token} onUnauthorized={onUnauthorized} {...props} />} />;
}
function Review({ token, onUnauthorized, onBack, onAddresses, onOrders, recoveryOnly = false }: Props & { token: string; onUnauthorized: () => void }) {
  const [snapshot, setSnapshot] = useState<CheckoutSnapshot | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [review, setReview] = useState<CheckoutReview | null>(null);
  const [pending, setPending] = useState<ReservationCommand | null>(null);
  const [receipt, setReceipt] = useState<CustomerOrder | null>(null);
  const [noPending, setNoPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const lifecycle = useRef<AbortController | null>(null);
  const lock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    setSnapshot(null); setSelected(null); setReview(null); setPending(null); setReceipt(null); setNoPending(false);
    setError(""); setNotice(""); setLoading(true); setBusy(false); lock.current = false;
    void loadCheckoutEntry(token, recoveryOnly, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.kind === "pending") setPending(result.command);
      else if (result.kind === "review") setSnapshot(result.snapshot);
      else setNoPending(true);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("بررسی درخواست‌های قبلی یا اطلاعات سفارش انجام نشد. برای ادامه دوباره بررسی کنید.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); lifecycle.current = null; };
  }, [token, retry, onUnauthorized, recoveryOnly]);

  function begin() {
    const controller = lifecycle.current;
    if (!controller || controller.signal.aborted || lock.current) return null;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    return controller.signal;
  }
  function finish(signal: AbortSignal) {
    if (!signal.aborted) { lock.current = false; setBusy(false); }
  }
  function reload() {
    if (!lock.current) setRetry(v => v + 1);
  }
  async function confirm() {
    if (!snapshot || !selected || pending || receipt) return;
    const signal = begin(); if (!signal) return;
    try {
      const expected = selectReview(snapshot, selected);
      const fresh = await refreshReview(token, expected, signal);
      if (!signal.aborted) setReview(fresh);
    } catch (reason) {
      if (signal.aborted) return;
      setSnapshot(null); setSelected(null); setReview(null);
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("اطلاعات سفارش تأیید نشد. تازه‌سازی و دوباره انتخاب کنید.");
    } finally { finish(signal); }
  }
  async function prepare() {
    if (!review || pending || receipt) return;
    const signal = begin(); if (!signal) return;
    try {
      const command = await prepareReservation(token, review);
      if (!signal.aborted) { setPending(command); setSnapshot(null); setReview(null); setSelected(null); }
    } catch (reason) {
      if (signal.aborted) return;
      setSnapshot(null); setReview(null); setSelected(null);
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("آماده‌سازی درخواست تأیید نشد. پیش از هر تلاش دیگر، درخواست ذخیره‌شده را بررسی کنید.");
    } finally { finish(signal); }
  }
  async function resolve(send: boolean) {
    if (!pending || receipt) return;
    const signal = begin(); if (!signal) return;
    try {
      const result = await (send ? dispatchReservation(token, pending.idempotencyKey) : recoverReservation(token, pending.idempotencyKey));
      if (signal.aborted) return;
      if (result.status === "found") { setPending(null); setReceipt(result.order); }
      else if (result.status === "obsolete") { setPending(null); setNoPending(true); setNotice("سرور تأیید کرد این درخواست دیگر قابل ثبت نیست. برای سفارش جدید از سبد شروع کنید."); }
      else setNotice("نتیجه درخواست هنوز مشخص نیست. فقط همین درخواست را بررسی یا دوباره ارسال کنید.");
    } catch (reason) {
      if (signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("نتیجه عملیات تأیید نشد. درخواست را دوباره بررسی کنید؛ سفارش جدید نسازید.");
    } finally { finish(signal); }
  }
  const title = receipt ? "نتیجه سفارش" : pending || recoveryOnly ? "بازیابی سفارش" : review ? "بررسی سفارش" : "اطلاعات ارسال";
  return <View style={s.flex}>
    <View style={s.header}><Text style={s.title}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="بازگشت به سبد" disabled={busy} onPress={onBack} style={s.back}><Text style={s.stepText}>←</Text></Pressable></View>
    <ScrollView contentContainerStyle={s.content}>
      {loading ? <ActivityIndicator color="#07858f" /> : null}
      {error ? <><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="بررسی دوباره درخواست ذخیره‌شده" disabled={busy} onPress={reload} /></> : null}
      {notice ? <Text accessibilityRole="alert" style={s.text}>{notice}</Text> : null}
      {noPending && !loading ? <View style={s.card}><Text style={s.muted}>{notice ? "برای ادامه از سبد خرید شروع کنید." : "درخواست بازیابی ذخیره‌شده‌ای برای این حساب پیدا نشد."}</Text><Action label="بازگشت به سبد خرید" onPress={onBack} /><Action label="مشاهده سفارش‌های من" onPress={onOrders} /></View> : null}
      {pending ? <View style={s.card}>
        <Text style={s.title}>درخواست ذخیره‌شده سفارش</Text>
        <Text style={s.price}>{toman(pending.expectedSubtotalToman)}</Text>
        <Text style={s.muted}>ذخیره درخواست به معنی ثبت سفارش نیست. بررسی نتیجه، سفارش جدید ایجاد نمی‌کند. ارسال یا ارسال مجدد فقط همین درخواست را با همان شناسه به سرور می‌فرستد.</Text>
        <Action label="بررسی نتیجه از سرور" disabled={busy} onPress={() => void resolve(false)} />
        <Action label={busy ? "در حال بررسی…" : "تأیید ارسال همین درخواست"} disabled={busy} onPress={() => void resolve(true)} />
        <Action label="مشاهده سفارش‌های من" disabled={busy} onPress={onOrders} />
      </View> : null}
      {receipt ? <View style={s.card}>
        <Text style={s.title}>{orderStatusLabels[receipt.status]}</Text>
        <Text style={s.text}>{paymentStatusLabels[receipt.paymentStatus]}</Text>
        <Text style={s.muted}>شناسه سفارش تأییدشده</Text><Text selectable style={s.code}>{receipt.id}</Text>
        <Text style={s.price}>جمع بهای آثار: {toman(receipt.subtotalToman)}</Text>
        {receipt.status === "reserved" ? <><Text style={s.muted}>مهلت رزرو اعلام‌شده از سرور (UTC)</Text><Text style={s.code}>{receipt.reservedUntil}</Text></> : null}
        <Text style={s.muted}>این رابط پرداخت انجام نمی‌دهد. برای وضعیت به‌روز سفارش به فهرست سفارش‌ها مراجعه کنید.</Text>
        <Action label="مشاهده سفارش‌های من" onPress={onOrders} /><Action label="بازگشت به سبد خرید" onPress={onBack} />
      </View> : null}
      {snapshot && !review && !pending && !receipt ? <>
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
      {review && !pending && !receipt ? <>
        <View style={s.card}><Text style={s.title}>آدرس انتخاب‌شده</Text><Text style={s.text}>{review.address.recipientName}</Text><Text style={s.text}>{review.address.province}، {review.address.city}، {review.address.fullAddress}</Text><Text style={s.code}>{persian(review.address.recipientPhone)}</Text><Text style={s.text}>کد پستی: {persian(review.address.postalCode)}</Text></View>
        <Text style={s.title}>اقلام سفارش</Text>
        {review.items.map(item => <View style={s.card} key={item.productId}><Text style={s.text}>{item.product?.title}</Text><Text style={s.muted}>تعداد: {persian(item.quantity)}</Text>{item.lineSubtotalToman !== null ? <Text style={s.price}>{toman(item.lineSubtotalToman)}</Text> : null}</View>)}
        <View style={s.card}><Text style={s.title}>جمع بهای آثار</Text><Text style={s.price}>{toman(review.subtotalToman)}</Text><Text style={s.muted}>هزینه ارسال در این مرحله مشخص نیست.</Text></View>
        <Text style={s.muted}>ابتدا درخواست ثبت سفارش را آماده کنید، سپس ارسال آن را تأیید کنید. پرداخت انجام نمی‌شود.</Text>
        <Action label="تازه‌سازی و انتخاب دوباره" disabled={busy} onPress={reload} />
        <Action label={busy ? "در حال آماده‌سازی…" : "آماده‌سازی درخواست ثبت و رزرو"} disabled={busy} onPress={() => void prepare()} />
      </> : null}
    </ScrollView>
  </View>;
}
