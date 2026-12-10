import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError } from "../api/client";
import { CustomerAccess } from "./CustomerAccount";
import { Action, commerce as s, persian } from "./CommerceUI";
import { changeAddress, emptyAddress, normalizeAddress, readAddresses, type AddressAction, type AddressBook, type CustomerAddress } from "./addresses";
import type { AddressFields } from "./commerce-types";

const fields: [keyof AddressFields, string, number][] = [["recipientName", "نام گیرنده", 200], ["recipientPhone", "شماره همراه گیرنده", 32], ["province", "استان", 100], ["city", "شهر", 100], ["postalCode", "کد پستی", 32], ["fullAddress", "نشانی کامل", 2000]];
export function AddressesScreen({ onBack }: { onBack: () => void }) {
  return <CustomerAccess render={({ token, onUnauthorized }) => <Addresses key={token} token={token} onUnauthorized={onUnauthorized} onBack={onBack} />} />;
}
function Addresses({ token, onUnauthorized, onBack }: { token: string; onUnauthorized: () => void; onBack: () => void }) {
  const [book, setBook] = useState<AddressBook | null>(null);
  const [form, setForm] = useState<AddressFields>({ ...emptyAddress });
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [validation, setValidation] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    setBook(null); setError(""); setValidation(""); setShowForm(false); setEditing(null); setForm({ ...emptyAddress });
    void readAddresses(token, controller.signal).then(result => { if (!controller.signal.aborted) setBook(result); }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError(reason instanceof Error ? reason.message : "دریافت آدرس‌ها انجام نشد.");
    });
    return () => controller.abort();
  }, [token, retry, onUnauthorized]);
  function start(address?: CustomerAddress) {
    if (lock.current || !book) return;
    setEditing(address?.id ?? null);
    setForm(address ? Object.fromEntries(fields.map(([key]) => [key, address[key]])) as AddressFields : { ...emptyAddress });
    setShowForm(true); setValidation("");
  }
  async function mutate(action: AddressAction) {
    if (!book || lock.current) return;
    lock.current = true; setBusy(true); setError(""); setValidation("");
    try {
      const fresh = await changeAddress(token, book, action);
      setBook(fresh); setShowForm(false); setEditing(null); setForm({ ...emptyAddress });
    } catch (reason) {
      setBook(null); setShowForm(false); setEditing(null); setForm({ ...emptyAddress });
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("نتیجه عملیات تأیید نشد. ابتدا فهرست را تازه‌سازی کنید و وضعیت آدرس را بررسی کنید.");
    } finally { lock.current = false; setBusy(false); }
  }
  function save() {
    try {
      const normalized = normalizeAddress(form);
      void mutate(editing ? { kind: "replace", id: editing, fields: normalized } : { kind: "create", fields: normalized });
    } catch (reason) { setValidation(reason instanceof Error ? reason.message : "اطلاعات آدرس معتبر نیست."); }
  }
  return <View style={s.flex}>
    <View style={s.header}><Text style={s.title}>آدرس‌های من</Text><Pressable accessibilityRole="button" accessibilityLabel="بازگشت به حساب" disabled={busy} onPress={onBack} style={s.back}><Text style={s.stepText}>←</Text></Pressable></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {!book && !error ? <ActivityIndicator color="#07858f" /> : null}
      {error ? <><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="تازه‌سازی آدرس‌ها" disabled={busy} onPress={() => setRetry(v => v + 1)} /></> : null}
      {book ? <>
        <Text style={s.muted}>{persian(book.addresses.length)} آدرس ذخیره‌شده</Text>
        {book.addresses.length === 0 ? <Text style={s.muted}>هنوز آدرسی ثبت نشده است.</Text> : null}
        {book.addresses.map(address => <View style={s.card} key={address.id}>
          <Text style={s.title}>{address.recipientName}{address.isDefault ? " · پیش‌فرض" : ""}</Text>
          <Text style={s.text}>{address.province}، {address.city}، {address.fullAddress}</Text>
          <Text style={s.code}>{persian(address.recipientPhone)}</Text><Text style={s.text}>کد پستی: {persian(address.postalCode)}</Text>
          <Action label="ویرایش" disabled={busy || showForm} onPress={() => start(address)} />
          <Action label="انتخاب به عنوان پیش‌فرض" disabled={busy || showForm || address.isDefault} onPress={() => void mutate({ kind: "default", id: address.id })} />
          <Pressable accessibilityRole="button" disabled={busy || showForm} onPress={() => Alert.alert("حذف آدرس", "این آدرس از دفترچه آدرس حذف شود؟", [{ text: "انصراف", style: "cancel" }, { text: "حذف", style: "destructive", onPress: () => void mutate({ kind: "delete", id: address.id }) }])}><Text style={s.danger}>حذف آدرس</Text></Pressable>
        </View>)}
        {!showForm ? <Action label="افزودن آدرس" disabled={busy || book.addresses.length >= 20} onPress={() => start()} /> : <View style={s.card}>
          <Text style={s.title}>{editing ? "ویرایش آدرس" : "آدرس جدید"}</Text>
          {fields.map(([key, label, maxLength]) => <View key={key}><Text style={s.text}>{label}</Text><TextInput accessibilityLabel={label} value={form[key]} maxLength={maxLength} editable={!busy} multiline={key === "fullAddress"} keyboardType={key === "recipientPhone" ? "phone-pad" : key === "postalCode" ? "number-pad" : "default"} onChangeText={value => { setForm(previous => ({ ...previous, [key]: value })); setValidation(""); }} style={local.input} /></View>)}
          {validation ? <Text accessibilityRole="alert" style={s.error}>{validation}</Text> : null}
          <Action label={busy ? "در حال ذخیره…" : "ذخیره آدرس"} disabled={busy} onPress={save} />
          <Action label="انصراف" disabled={busy} onPress={() => { setShowForm(false); setEditing(null); setValidation(""); setForm({ ...emptyAddress }); }} />
        </View>}
        {book.addresses.length >= 20 ? <Text style={s.muted}>ظرفیت دفترچه آدرس تکمیل شده است.</Text> : null}
        <Text style={s.muted}>ثبت آدرس به معنی تأیید امکان ارسال یا ثبت سفارش نیست.</Text>
      </> : null}
    </ScrollView>
  </View>;
}
const local = StyleSheet.create({ input: { borderWidth: 1, borderColor: "#dee5eb", borderRadius: 12, padding: 12, fontFamily: "Vazirmatn", color: "#041b65", textAlign: "right" } });
