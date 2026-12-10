import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { ApiError } from "../api/client";
import { CustomerAccess } from "./CustomerAccount";
import { Action, commerce as s, persian } from "./CommerceUI";
import { ProductImage } from "./ProductImage";
import { readProduct, toman, type Product } from "./catalog";
import { canChangeFavorite, changeFavorite, readFavorites, type Favorites } from "./favorites";

type Props = { targetId?: string; onBack: () => void; onSelect: (id: string) => void };
export function FavoritesScreen(props: Props) {
  return <CustomerAccess render={({ token, onUnauthorized }) => <FavoritesView key={token} token={token} onUnauthorized={onUnauthorized} {...props} />} />;
}
function FavoritesView({ token, onUnauthorized, targetId, onBack, onSelect }: Props & { token: string; onUnauthorized: () => void }) {
  const [book, setBook] = useState<Favorites | null>(null);
  const [target, setTarget] = useState<Product | null>(null);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false); const [retry, setRetry] = useState(0);
  const lifecycle = useRef<AbortController | null>(null); const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); lifecycle.current = controller;
    setBook(null); setTarget(null); setError(""); setNotice(""); setBusy(false); lock.current = false;
    void readFavorites(token, controller.signal).then(async result => {
      if (controller.signal.aborted) return;
      // Existing hidden products may be removed without fetching private product metadata.
      const product = targetId && !result.items.some(item => item.productId === targetId) ? await readProduct(targetId, controller.signal) : null;
      if (!controller.signal.aborted) { setBook(result); setTarget(product); }
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("دریافت ذخیره‌شده‌ها یا اطلاعات اثر انجام نشد.");
    });
    return () => controller.abort();
  }, [token, targetId, retry, onUnauthorized]);
  async function change(id: string, saved: boolean) {
    const signal = lifecycle.current?.signal;
    if (!book || !signal || signal.aborted || lock.current || !canChangeFavorite(book, id, saved)) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const fresh = await changeFavorite(token, book, id, saved, signal);
      if (!signal.aborted) {
        setBook(fresh); setNotice(saved ? "اثر در حساب شما ذخیره شد." : "اثر از ذخیره‌شده‌ها حذف شد.");
        // If a target was removed, require fresh public detail before offering another save.
        if (!saved && id === targetId) setTarget(null);
      }
    } catch (reason) {
      if (signal.aborted) return;
      setBook(null); setTarget(null);
      if (reason instanceof ApiError && reason.status === 401) onUnauthorized();
      else setError("نتیجه تغییر تأیید نشد. ابتدا فهرست را تازه‌سازی کنید.");
    } finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  return <View style={s.flex}>
    <View style={s.header}><Text style={s.title}>ذخیره‌شده‌ها</Text><Pressable accessibilityRole="button" accessibilityLabel="بازگشت" disabled={busy} onPress={onBack} style={s.back}><Text style={s.stepText}>←</Text></Pressable></View>
    <ScrollView contentContainerStyle={s.content}>
      {!book && !error ? <ActivityIndicator color="#07858f" /> : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {notice ? <Text accessibilityRole="alert" style={s.text}>{notice}</Text> : null}
      <Action label="تازه‌سازی فهرست" disabled={busy} onPress={() => { if (!lock.current) setRetry(v => v + 1); }} />
      {target && book && !book.items.some(item => item.productId === target.id) ? <View style={s.note}>
        <Text style={s.title}>اثر انتخاب‌شده</Text><ProductImage product={target} compact /><Text style={s.text}>{target.title}</Text><Text style={s.price}>{toman(target.priceToman)}</Text>
        <Action label="ذخیره این اثر" disabled={busy || !canChangeFavorite(book, target.id, true)} onPress={() => void change(target.id, true)} />
      </View> : null}
      {book ? <Text style={s.muted}>{persian(book.items.length)} اثر ذخیره‌شده از حداکثر ۱۰۰ اثر</Text> : null}
      {book?.items.length === 0 ? <Text style={s.muted}>هنوز اثری ذخیره نشده است.</Text> : null}
      {book?.items.map(item => <View key={item.productId} style={item.productId === targetId ? s.note : s.card}>
        {item.product ? <><View style={s.row}><ProductImage product={item.product} compact /><View style={s.flex}><Text style={s.title}>{item.product.title}</Text><Text style={s.price}>{toman(item.product.priceToman)}</Text><Text style={s.muted}>{item.product.availability === "in_stock" ? "موجود" : "ناموجود"}</Text></View></View>
        <Action label="مشاهده اثر" disabled={busy} onPress={() => onSelect(item.productId)} /></> : <Text style={s.muted}>این اثر دیگر در دسترس نیست.</Text>}
        <Action label="حذف از ذخیره‌شده‌ها" disabled={busy || !canChangeFavorite(book, item.productId, false)} onPress={() => void change(item.productId, false)} />
      </View>)}
    </ScrollView>
  </View>;
}
