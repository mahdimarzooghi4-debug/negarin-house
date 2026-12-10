import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { changeOwnStory, createOwnStory, normalizeStoryText, readStoryWorkspace, type StoryIntent, type StoryText, type StoryWorkspace } from "../domain/artist-stories";

const empty: StoryText = { title: "", body: "" };
type Confirmation = StoryIntent | { kind: "create"; text: StoryText };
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
  const life = useRef<AbortController | null>(null); const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); life.current = controller; lock.current = false;
    setWorkspace(null); setSelected(null); setDraft(empty); setConfirmation(null); setError(""); setNotice(""); setBusy(false);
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
  function open(id: string | "new" | null) {
    if (lock.current) return;
    const existing = workspace?.stories.find(item => item.id === id);
    setSelected(id); setDraft(existing ? { title: existing.title, body: existing.body } : empty); setConfirmation(null); setError(""); setNotice("");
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
    lock.current = true; setBusy(true); setConfirmation(null); setError(""); setNotice("");
    try {
      const fresh = intent.kind === "create" ? await createOwnStory(token, artistId, intent.text, workspace.pendingId, signal) : await changeOwnStory(token, story!, intent, signal);
      if (!signal.aborted) {
        setWorkspace(previous => previous ? { ...previous, pendingId: intent.kind === "create" ? null : previous.pendingId, recoveredId: null, stories: intent.kind === "create" ? [fresh, ...previous.stories] : previous.stories.map(item => item.id === fresh.id ? fresh : item) } : null);
        setSelected(fresh.id); setDraft(fresh);
        setNotice(intent.kind === "publication" ? fresh.published ? "وضعیت انتشار روایت ثبت شد؛ نمایش عمومی به انتشار فروشگاه نیز وابسته است." : "لغو انتشار ثبت شد." : "پیش‌نویس روایت در سرور تأیید شد.");
      }
    } catch {
      if (!signal.aborted) { setWorkspace(null); setSelected(null); setDraft(empty); setError("نتیجه عملیات تأیید نشد. ابتدا فهرست را دوباره دریافت کنید؛ ایجاد جدید به‌صورت خودکار تکرار نمی‌شود."); }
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
          {story ? <Text style={s.text}>{story.imageId ? "تصویر ثبت‌شده دارد. " : ""}{story.videoId ? "ویدیوی ثبت‌شده دارد. " : ""}{story.relatedProductId ? "اثر مرتبط ثبت شده است." : ""} مدیریت رسانه و پیوند اثر در مرحله بعد متصل می‌شود.</Text> : null}
        </View>
        {confirmation ? <View style={s.card}><Text style={s.text}>{confirmation.kind === "publication" ? confirmation.published ? "انتشار همین نسخه روایت را تأیید می‌کنید؟" : "لغو انتشار روایت را تأیید می‌کنید؟" : "ذخیره متن به عنوان پیش‌نویس را تأیید می‌کنید؟"}</Text><Button label="تأیید" disabled={busy} onPress={() => void submit()} /><Button label="انصراف" disabled={busy} onPress={() => setConfirmation(null)} /></View> : <>
          <Button label="ذخیره پیش‌نویس" disabled={busy || (story ? !dirty || story.version >= 2147483647 : selected !== "new" || workspace.stories.length >= 100)} onPress={proposeSave} />
          {story ? <Button label={story.published ? "لغو انتشار" : "انتشار روایت"} disabled={busy || dirty || story.version >= 2147483647} onPress={() => setConfirmation({ kind: "publication", published: !story.published })} /> : null}
        </>}
      </>}
    </> : null}
  </ScrollView>;
}
const s = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 12 }, title: { color: "#041b65", fontSize: 18, fontWeight: "700", textAlign: "right" },
  label: { color: "#041b65", fontSize: 14, fontWeight: "700", textAlign: "right" }, text: { color: "#334155", fontSize: 13, lineHeight: 23, textAlign: "right" },
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#c3dbdf", borderRadius: 14, padding: 14, gap: 10 },
  input: { borderWidth: 1, borderColor: "#c3dbdf", borderRadius: 10, padding: 10, color: "#041b65", textAlign: "right" }, multiline: { minHeight: 180, textAlignVertical: "top" },
  button: { backgroundColor: "#041b65", borderRadius: 10, padding: 12, alignItems: "center" }, white: { color: "#fff", fontWeight: "700" }, disabled: { opacity: 0.45 }, error: { color: "#b91c1c", textAlign: "right", lineHeight: 22 }
});
