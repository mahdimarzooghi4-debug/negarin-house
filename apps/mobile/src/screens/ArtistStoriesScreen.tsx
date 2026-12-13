import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { StoryVideoPreview } from "../customer/StoryVideo";
import { apiJson } from "../api/client";
import { parseProductImageRead } from "../domain/product-media";
import { readEligibleStoryProducts, changeOwnStoryProduct, type StoryProductChoice, changeOwnStory, changeOwnStoryImage, changeOwnStoryVideo, maxStoryVideoBytes, readOwnStoryVideo, storyVideoUploadCommand, validStoryVideoAsset, type StoryVideoAsset, createOwnStory, normalizeStoryText, readOwnStories, readStoryWorkspace, storyImageUploadCommand, type StoryIntent, type StoryText, type StoryWorkspace } from "../domain/artist-stories";
import type { ContentPage, RelatedProduct } from "../customer/public-content";
declare const __DEV__: boolean;

const empty: StoryText = { title: "", body: "" };
type Confirmation = StoryIntent | { kind: "create"; text: StoryText } | { kind: "video-upload"; asset: StoryVideoAsset } | { kind: "video-remove" } | { kind: "product"; choice: StoryProductChoice | null };
function Button({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, disabled && s.disabled]}><Text style={s.white}>{label}</Text></Pressable>;
}
export function ArtistStoriesScreen({ token, artistId }: { token: string; artistId: string }) {
  const [workspace, setWorkspace] = useState<StoryWorkspace | null>(null);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<StoryText>(empty);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false); const [retry, setRetry] = useState(0);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [imageLease, setImageLease] = useState<{ url: string; expiresAt: number } | null>(null);
  const [imageError, setImageError] = useState(""); const [imageLoading, setImageLoading] = useState(false);
  const [imageRetry, setImageRetry] = useState(0); const [removeImageConfirm, setRemoveImageConfirm] = useState(false);
  const [productPage, setProductPage] = useState<ContentPage<RelatedProduct> | null>(null);
  const life = useRef<AbortController | null>(null); const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); life.current = controller; lock.current = false;
    setProductPage(null); setWorkspace(null); setSelected(null); setDraft(empty); setConfirmation(null); setError(""); setNotice(""); setBusy(false);
    void readStoryWorkspace(token, artistId, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setWorkspace(result);
      if (result.recoveredId) {
        const recovered = result.stories.find(item => item.id === result.recoveredId);
        if (recovered) { setSelected(recovered.id); setDraft(recovered); setNotice("روایت در سرور پیدا شد؛ اطلاعات واقعی ذخیره‌شده را بررسی کنید."); }
      }
    }).catch(() => { if (!controller.signal.aborted) setError("دریافت روایت‌ها یا وضعیت بازیابی انجام نشد."); });
    return () => controller.abort();
  }, [token, artistId, retry]);
  const story = workspace?.stories.find(item => item.id === selected);
  const dirty = !!story && (draft.title !== story.title || draft.body !== story.body);
  useEffect(() => {
    const controller = new AbortController();
    setImageLease(null); setImageError(""); setImageLoading(false); setRemoveImageConfirm(false);
    if (!story?.imageId) return () => controller.abort();
    const started = Date.now(); setImageLoading(true);
    void apiJson("/api/v1/artist/stories/" + story.id + "/images/" + story.imageId, token, { signal: controller.signal })
      .then(value => {
        const media = parseProductImageRead(value, story.imageId!, __DEV__);
        if (!media || controller.signal.aborted) throw new Error("تصویر معتبر نیست.");
        setImageLease({ url: media.url, expiresAt: started + media.expiresInSeconds * 1000 });
      })
      .catch(() => { if (!controller.signal.aborted) setImageError("دریافت تصویر انجام نشد؛ لینک تازه دریافت کنید."); })
      .finally(() => { if (!controller.signal.aborted) setImageLoading(false); });
    return () => controller.abort();
  }, [story?.id, story?.imageId, token, imageRetry]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => { if (state !== "active") setImageLease(null); });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!imageLease) return;
    const remaining = Math.max(0, imageLease.expiresAt - Date.now());
    const timer = setTimeout(() => setImageLease(null), remaining);
    return () => clearTimeout(timer);
  }, [imageLease]);
  function open(id: string | "new" | null) {
    if (lock.current) return;
    const existing = workspace?.stories.find(item => item.id === id);
    setProductPage(null); setSelected(id); setDraft(existing ? { title: existing.title, body: existing.body } : empty); setConfirmation(null); setError(""); setNotice("");
  }
  function proposeSave() {
    try {
      const text = normalizeStoryText(draft);
      if (story && text.title === story.title && text.body === story.body) { setError("متن تغییر نکرده است."); return; }
      setError(""); setConfirmation({ kind: selected === "new" ? "create" : "save", text });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "متن معتبر نیست."); }
  }
  async function submit() {
    const signal = life.current?.signal;
    if (!workspace || !confirmation || !signal || signal.aborted || lock.current) return;
    const intent = confirmation;
    if (intent.kind !== "create" && !story) return;
    if ((intent.kind === "video-upload" || intent.kind === "video-remove" || intent.kind === "product") && (dirty || removeImageConfirm)) return;
    lock.current = true; setBusy(true); setConfirmation(null); setError(""); setNotice("");
    try {
      let fresh;
      if (intent.kind === "video-upload") {
        if (!validStoryVideoAsset(intent.asset)) throw new Error("ویدیو معتبر نیست.");
        const file = new File(intent.asset.uri);
        const size = file.size;
        if (!file.exists || !Number.isSafeInteger(size) || size < 1 || size > maxStoryVideoBytes ||
            (intent.asset.fileSize !== undefined && intent.asset.fileSize !== size)) throw new Error("حجم فایل ویدیو معتبر نیست.");
        const base64 = await file.base64();
        if (signal.aborted || file.size !== size || !storyVideoUploadCommand(story!, base64, size)) throw new Error("فایل تغییر کرده یا معتبر نیست.");
        fresh = await changeOwnStoryVideo(token, story!, { kind: "upload", base64, byteLength: size }, signal);
      } else if (intent.kind === "product") {
        fresh = await changeOwnStoryProduct(token, story!, intent.choice, signal);
      } else if (intent.kind === "video-remove") {
        fresh = await changeOwnStoryVideo(token, story!, { kind: "remove" }, signal);
      } else {
        fresh = intent.kind === "create" ? await createOwnStory(token, artistId, intent.text, workspace.pendingId, signal) : await changeOwnStory(token, story!, intent, signal);
      }
      if (!signal.aborted) {
        setWorkspace(previous => previous ? { ...previous, pendingId: intent.kind === "create" ? null : previous.pendingId, recoveredId: null, stories: intent.kind === "create" ? [fresh, ...previous.stories] : previous.stories.map(item => item.id === fresh.id ? fresh : item) } : null);
        setProductPage(null); setSelected(fresh.id); setDraft(fresh);
        setNotice(intent.kind === "product" ? "اثر مرتبط در سرور تأیید شد؛ روایت اکنون پیش‌نویس است." : intent.kind === "video-upload" ? "ویدیو در سرور ثبت شد؛ انتشار دوباره جداگانه است." : intent.kind === "video-remove" ? "ویدیو از نسخه فعال جدا شد؛ سابقه فایل حفظ شده است." : intent.kind === "publication" ? fresh.published ? "وضعیت انتشار روایت ثبت شد؛ نمایش عمومی به انتشار فروشگاه نیز وابسته است." : "لغو انتشار ثبت شد." : "پیش‌نویس روایت در سرور تأیید شد.");
      }
    } catch {
      if (!signal.aborted) { setWorkspace(null); setSelected(null); setDraft(empty); setError("نتیجه عملیات تأیید نشد. ابتدا فهرست را دوباره دریافت کنید؛ ایجاد جدید به‌صورت خودکار تکرار نمی‌شود."); }
    } finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  async function loadProducts(page: number) {
    const signal = life.current?.signal;
    if (!story || !signal || signal.aborted || lock.current || busy || confirmation || removeImageConfirm || dirty) return;
    lock.current = true; setBusy(true); setError(""); setProductPage(null);
    try {
      const result = await readEligibleStoryProducts(token, artistId, page, signal);
      if (!signal.aborted) setProductPage(result);
    } catch { if (!signal.aborted) setError("دریافت آثار مجاز انجام نشد؛ دوباره تلاش کنید."); }
    finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  async function chooseStoryVideo() {
    const signal = life.current?.signal;
    if (!story || !signal || signal.aborted || busy || lock.current || confirmation || removeImageConfirm || dirty || story.version >= 2147483647) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], allowsEditing: false, allowsMultipleSelection: false, base64: false, exif: false });
      if (result.canceled || !result.assets[0] || signal.aborted) return;
      const asset = result.assets[0];
      const selected: StoryVideoAsset = { type: asset.type, uri: asset.uri, fileSize: asset.fileSize, duration: asset.duration };
      if (!validStoryVideoAsset(selected)) { setError("ویدیوی محلی معتبر با حجم حداکثر ۵ مگابایت و مدت حداکثر ۶۰ ثانیه انتخاب کنید."); return; }
      setConfirmation({ kind: "video-upload", asset: selected });
    } catch { if (!signal.aborted) setError("انتخاب ویدیو انجام نشد."); }
    finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  function updateStory(fresh: import("../domain/artist-stories").OwnStory, message: string) {
    setWorkspace(previous => previous ? { ...previous, stories: previous.stories.map(item => item.id === fresh.id ? fresh : item) } : null);
    setProductPage(null); setSelected(fresh.id); setDraft({ title: fresh.title, body: fresh.body }); setRemoveImageConfirm(false);
    setImageLease(null); setImageError(""); setNotice(message); setError("");
  }
  async function uploadStoryImage() {
    const signal = life.current?.signal;
    if (!story || !signal || signal.aborted || busy || lock.current || confirmation || removeImageConfirm || dirty) return;
    lock.current = true; setBusy(true); setError(""); setNotice(""); setImageError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, allowsMultipleSelection: false, base64: true, exif: false, quality: 0.9 });
      if (result.canceled || !result.assets[0] || signal.aborted) return;
      const command = storyImageUploadCommand(story, { type: result.assets[0].type, base64: result.assets[0].base64 });
      if (!command) throw new Error("تصویر معتبر نیست یا از محدودیت ۵ مگابایت بیشتر است.");
      const fresh = await changeOwnStoryImage(token, story, { kind: "upload", base64: command.base64 }, signal);
      if (!signal.aborted) updateStory(fresh, "تصویر در سرور ثبت شد. این تغییر روایت را به پیش‌نویس بازگرداند؛ برای نمایش عمومی، انتشار دوباره لازم است.");
    } catch (reason) {
      if (!signal.aborted) {
        try {
          const latest = (await readOwnStories(token, artistId, signal)).find(item => item.id === story.id);
          if (!latest) throw new Error("روایت در فهرست مالک پیدا نشد.");
          if (latest.imageId !== story.imageId) updateStory(latest, "وضعیت تازه تصویر از سرور دریافت شد؛ درخواست به‌صورت خودکار تکرار نشد.");
          else { updateStory(latest, ""); setError(reason instanceof Error ? reason.message : "بارگذاری تصویر انجام نشد."); }
        } catch {
          setWorkspace(null); setSelected(null); setDraft(empty);
          setError("نتیجه بارگذاری تصویر نامشخص است و وضعیت تازه دریافت نشد. ابتدا فهرست روایت‌ها را دوباره بارگیری کنید.");
        }
      }
    } finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  async function removeStoryImage() {
    const signal = life.current?.signal;
    if (!story?.imageId || !signal || signal.aborted || busy || lock.current || confirmation || dirty) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const fresh = await changeOwnStoryImage(token, story, { kind: "remove" }, signal);
      if (!signal.aborted) updateStory(fresh, "تصویر از روایت جدا شد؛ فایل و سابقه رسانه حذف نشده است. روایت به پیش‌نویس بازگشت.");
    } catch (reason) {
      if (!signal.aborted) {
        try {
          const latest = (await readOwnStories(token, artistId, signal)).find(item => item.id === story.id);
          if (!latest) throw new Error("روایت در فهرست مالک پیدا نشد.");
          updateStory(latest, latest.imageId === null ? "تصویر در نسخه فعلی سرور جداست؛ وضعیت تازه دریافت شد." : "");
          if (latest.imageId !== null) setError(reason instanceof Error ? reason.message : "جداکردن تصویر انجام نشد.");
        } catch {
          setWorkspace(null); setSelected(null); setDraft(empty);
          setError("نتیجه تغییر تصویر نامشخص است؛ ابتدا فهرست روایت‌ها را دوباره بارگیری کنید.");
        }
      }
    } finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    <Text style={s.title}>روایت‌های من</Text>
    {!workspace && !error ? <ActivityIndicator color="#07858f" /> : null}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {notice ? <Text accessibilityRole="alert" style={s.text}>{notice}</Text> : null}
    <Button label="دریافت دوباره اطلاعات" disabled={busy || !!confirmation} onPress={() => { if (!lock.current) setRetry(v => v + 1); }} />
    {workspace ? <>
      <View style={s.card}><Text style={s.text}>{workspace.profile.published ? "صفحه فروشگاه در آخرین دریافت منتشرشده بود." : "صفحه فروشگاه در آخرین دریافت پیش‌نویس بود؛ روایت منتشرشده تا انتشار فروشگاه عمومی نخواهد بود."}</Text></View>
      {workspace.pendingId ? <View style={s.card}><Text style={s.text}>یک شناسه ایجاد روایت در انتظار بازیابی است. اگر روایت هنوز در فهرست نیست، فقط همین شناسه با تأیید شما استفاده می‌شود؛ اگر قبلاً ذخیره شده باشد، متن ثبت‌شده سرور ملاک است.</Text><Button label="ادامه همان ایجاد روایت" disabled={busy || !!confirmation || selected === "new" || workspace.stories.length >= 100} onPress={() => open("new")} /></View> : null}
      {selected === null ? <>
        <Text style={s.text}>{workspace.stories.length} از حداکثر ۱۰۰ روایت</Text>
        {!workspace.pendingId ? <Button label="روایت جدید" disabled={busy || workspace.stories.length >= 100} onPress={() => open("new")} /> : null}
        {workspace.stories.length === 0 ? <Text style={s.text}>هنوز روایتی ثبت نشده است.</Text> : null}
        {workspace.stories.map(item => <Pressable accessibilityRole="button" key={item.id} onPress={() => open(item.id)} style={s.card}><Text style={s.label}>{item.title}</Text><Text style={s.text}>{item.published ? "وضعیت انتشار: منتشرشده" : "پیش‌نویس"}</Text><Text style={s.text} numberOfLines={2}>{item.body}</Text></Pressable>)}
      </> : <>
        <Button label="بازگشت به فهرست" disabled={busy || !!confirmation} onPress={() => open(null)} />
        <View style={s.card}>
          <Text style={s.label}>{story ? story.published ? "ویرایش روایت منتشرشده" : "ویرایش پیش‌نویس" : "روایت جدید"}</Text>
          <Text style={s.text}>ذخیره متن، روایت را به پیش‌نویس تبدیل می‌کند. انتشار عملیات جداگانه است.</Text>
          <Text style={s.label}>عنوان</Text><TextInput accessibilityLabel="عنوان روایت" style={s.input} value={draft.title} maxLength={200} editable={!busy && !confirmation && (!story || story.version < 2147483647)} onChangeText={title => setDraft(value => ({ ...value, title }))} />
          <Text style={s.label}>متن روایت</Text><TextInput accessibilityLabel="متن روایت" style={[s.input,s.multiline]} multiline value={draft.body} maxLength={10000} editable={!busy && !confirmation && (!story || story.version < 2147483647)} onChangeText={body => setDraft(value => ({ ...value, body }))} />
          {story ? <View style={s.card}>
            <Text style={s.label}>تصویر روایت</Text>
            <Text style={s.text}>یک تصویر برای هر روایت. فرمت‌های JPEG، PNG و WebP پذیرفته می‌شوند؛ سرور تصویر را پس از پاک‌سازی فراداده به WebP تبدیل و نسخه پردازش‌شده را در فضای خصوصی ذخیره می‌کند. حداکثر حجم فایل ۵ مگابایت است.</Text>
            {story.imageId ? <>
              {imageLease ? <Image accessibilityLabel="تصویر روایت" source={{ uri: imageLease.url }} resizeMode="contain" style={s.storyImage} /> : imageLoading ? <ActivityIndicator color="#07858f" /> : <Text style={s.text}>{imageError || "پیش‌نمایش تصویر دریافت نشده یا مهلت لینک آن پایان یافته است."}</Text>}
              {!imageLease ? <Button label="دریافت دوباره تصویر" disabled={busy || imageLoading} onPress={() => setImageRetry(value => value + 1)} /> : null}
              <Button label="جایگزینی تصویر" disabled={busy || !!confirmation || removeImageConfirm || dirty || story.version >= 2147483647} onPress={() => void uploadStoryImage()} />
              {removeImageConfirm ? <View style={s.card}><Text style={s.text}>تصویر از نسخه فعال روایت جدا می‌شود؛ فایل و سابقه رسانه حذف نمی‌شود و روایت منتشرشده به پیش‌نویس بازمی‌گردد. ادامه می‌دهید؟</Text><Button label="تأیید جداسازی تصویر" disabled={busy} onPress={() => void removeStoryImage()} /><Button label="انصراف" disabled={busy} onPress={() => setRemoveImageConfirm(false)} /></View>
                : <Button label="جداکردن تصویر" disabled={busy || !!confirmation || dirty || story.version >= 2147483647} onPress={() => setRemoveImageConfirm(true)} />}
            </> : <>
              <Text style={s.text}>هنوز تصویری برای این روایت ثبت نشده است.</Text>
              <Button label="افزودن تصویر" disabled={busy || !!confirmation || dirty || story.version >= 2147483647} onPress={() => void uploadStoryImage()} />
            </>}
            {story.published ? <Text style={s.text}>تغییر تصویر، انتشار فعلی روایت را لغو می‌کند و برای نمایش عمومی باید دوباره منتشر شود.</Text> : null}
          </View> : null}
          {story ? <View style={s.card}>
            <Text style={s.label}>ویدیوی روایت</Text>
            <Text style={s.text}>حداکثر ۵ مگابایت و ۶۰ ثانیه؛ سرور فایل سازگار را به MP4 تبدیل می‌کند. تغییر ویدیو روایت را به پیش‌نویس بازمی‌گرداند.</Text>
            {story.videoId ? <StoryVideoPreview key={story.id + ":" + story.version + ":" + story.videoId} videoId={story.videoId} disabled={busy || !!confirmation || removeImageConfirm} loadLease={signal => readOwnStoryVideo(token, story, __DEV__, signal)} /> : <Text style={s.text}>ویدیویی ثبت نشده است.</Text>}
            <Button label={story.videoId ? "انتخاب ویدیوی جایگزین" : "انتخاب ویدیو"} disabled={busy || dirty || !!confirmation || removeImageConfirm || story.version >= 2147483647} onPress={() => void chooseStoryVideo()} />
            {story.videoId ? <Button label="جداکردن ویدیو" disabled={busy || dirty || !!confirmation || removeImageConfirm || story.version >= 2147483647} onPress={() => setConfirmation({kind: "video-remove"})} /> : null}
            {dirty ? <Text style={s.text}>ابتدا تغییرات متن را ذخیره کنید.</Text> : null}
          </View> : null}
          {story ? <View style={s.card}>
            <Text style={s.label}>اثر مرتبط با روایت</Text>
            <Text style={s.text}>{story.relatedProductId ? "یک اثر مرتبط ثبت شده است. وضعیت قابل انتخاب بودن آن در فهرست مجاز مشخص می‌شود." : "هنوز اثری متصل نیست."}</Text>
            <Text style={s.text}>فقط آثار منتشرشده و بایگانی‌نشده همین هنرمند قابل انتخاب‌اند. تغییر ارتباط، روایت را به پیش‌نویس بازمی‌گرداند.</Text>
            <Button label="دریافت آثار قابل انتخاب" disabled={busy || dirty || !!confirmation || removeImageConfirm || story.version >= 2147483647} onPress={() => void loadProducts(1)} />
            {productPage ? <>
              <Text style={s.text}>صفحه {productPage.page}</Text>
              {productPage.items.length === 0 ? <Text style={s.text}>در این صفحه اثری وجود ندارد.</Text> : null}
              {productPage.items.map(product => <View key={product.id} style={s.card}>
                <Text style={s.label}>{product.title}</Text>
                <Text style={s.text}>{product.priceToman} تومان — {product.availability === "in_stock" ? "موجود" : "ناموجود"}</Text>
                <Button label={product.id === story.relatedProductId ? "اثر متصل فعلی" : "انتخاب این اثر"} disabled={busy || dirty || !!confirmation || removeImageConfirm || product.id === story.relatedProductId || story.version >= 2147483647} onPress={() => setConfirmation({kind: "product", choice: {page: productPage.page, product}})} />
              </View>)}
              <Button label="صفحه قبل" disabled={busy || dirty || !!confirmation || removeImageConfirm || productPage.page <= 1} onPress={() => void loadProducts(productPage.page - 1)} />
              <Button label="صفحه بعد" disabled={busy || dirty || !!confirmation || removeImageConfirm || !productPage.hasMore || productPage.page >= 1000} onPress={() => void loadProducts(productPage.page + 1)} />
            </> : null}
            {story.relatedProductId ? <Button label="جداکردن اثر مرتبط" disabled={busy || dirty || !!confirmation || removeImageConfirm || story.version >= 2147483647} onPress={() => setConfirmation({kind: "product", choice: null})} /> : null}
          </View> : null}
        </View>
        {confirmation ? <View style={s.card}><Text style={s.text}>{confirmation.kind === "product" ? confirmation.choice ? "اتصال «" + confirmation.choice.product.title + "» و بازگرداندن روایت به پیش‌نویس را تأیید می‌کنید؟" : "جداکردن اثر مرتبط و بازگرداندن روایت به پیش‌نویس را تأیید می‌کنید؟" : confirmation.kind === "video-upload" ? "بارگذاری ویدیو و بازگرداندن روایت به پیش‌نویس را تأیید می‌کنید؟" : confirmation.kind === "video-remove" ? "جداکردن ویدیو از روایت را تأیید می‌کنید؟ فایل تاریخی حذف نمی‌شود." : confirmation.kind === "publication" ? confirmation.published ? "انتشار همین نسخه روایت را تأیید می‌کنید؟" : "لغو انتشار روایت را تأیید می‌کنید؟" : "ذخیره متن به عنوان پیش‌نویس را تأیید می‌کنید؟"}</Text><Button label="تأیید" disabled={busy} onPress={() => void submit()} /><Button label="انصراف" disabled={busy} onPress={() => setConfirmation(null)} /></View> : <>
          <Button label="ذخیره پیش‌نویس" disabled={busy || (story ? !dirty || story.version >= 2147483647 : selected !== "new" || workspace.stories.length >= 100)} onPress={proposeSave} />
          {story ? <Button label={story.published ? "لغو انتشار" : "انتشار روایت"} disabled={busy || dirty || story.version >= 2147483647} onPress={() => setConfirmation({ kind: "publication", published: !story.published })} /> : null}
        </>}
      </>}
    </> : null}
  </ScrollView>;
}
const s = StyleSheet.create({
  storyImage: { width: "100%", height: 210, borderRadius: 10, backgroundColor: "#f3f4f6" },
  content: { padding: 16, paddingBottom: 32, gap: 12 }, title: { color: "#041b65", fontSize: 18, fontWeight: "700", textAlign: "right" },
  label: { color: "#041b65", fontSize: 14, fontWeight: "700", textAlign: "right" }, text: { color: "#334155", fontSize: 13, lineHeight: 23, textAlign: "right" },
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#c3dbdf", borderRadius: 14, padding: 14, gap: 10 },
  input: { borderWidth: 1, borderColor: "#c3dbdf", borderRadius: 10, padding: 10, color: "#041b65", textAlign: "right" }, multiline: { minHeight: 180, textAlignVertical: "top" },
  button: { backgroundColor: "#041b65", borderRadius: 10, padding: 12, alignItems: "center" }, white: { color: "#fff", fontWeight: "700" }, disabled: { opacity: 0.45 }, error: { color: "#b91c1c", textAlign: "right", lineHeight: 22 }
});
