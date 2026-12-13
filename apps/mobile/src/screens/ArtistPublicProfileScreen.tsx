import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { changeOwnProfile, fieldLabels, fieldLimit, normalizeProfile, profileFields, readOwnProfile, sameFields, type ArtistPublicProfile, type ProfileFields, type ProfileIntent } from "../domain/artist-public-profile";
const empty: ProfileFields = { displayName: "", biography: "", craft: "", city: "" };
function Button({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, disabled && s.disabled]}><Text style={s.white}>{label}</Text></Pressable>;
}
export function ArtistPublicProfileScreen({ token, artistId }: { token: string; artistId: string }) {
  const [profile, setProfile] = useState<ArtistPublicProfile | null>(null);
  const [draft, setDraft] = useState<ProfileFields>(empty);
  const [confirmation, setConfirmation] = useState<ProfileIntent | null>(null);
  const [busy, setBusy] = useState(false); const [retry, setRetry] = useState(0);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const life = useRef<AbortController | null>(null); const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); life.current = controller; lock.current = false;
    setProfile(null); setDraft(empty); setConfirmation(null); setError(""); setNotice(""); setBusy(false);
    void readOwnProfile(token, artistId, controller.signal).then(result => {
      if (!controller.signal.aborted) { setProfile(result); setDraft(result); }
    }).catch(() => { if (!controller.signal.aborted) setError("دریافت صفحه عمومی فروشگاه انجام نشد."); });
    return () => controller.abort();
  }, [token, artistId, retry]);
  const dirty = !!profile && !sameFields(profile, draft);
  function proposeSave() {
    try { setError(""); setConfirmation({ kind: "save", fields: normalizeProfile(draft) }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "اطلاعات معتبر نیست."); }
  }
  async function submit() {
    const signal = life.current?.signal;
    if (!profile || !confirmation || !signal || signal.aborted || lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    const intent = confirmation; setConfirmation(null);
    try {
      const fresh = await changeOwnProfile(token, profile, intent, signal);
      if (!signal.aborted) {
        setProfile(fresh); setDraft(fresh);
        setNotice(intent.kind === "save" ? "پیش‌نویس ذخیره شد؛ انتشار باید جداگانه تأیید شود." : fresh.published ? "انتشار عمومی توسط سرور تأیید شد." : "لغو انتشار توسط سرور تأیید شد.");
      }
    } catch {
      if (!signal.aborted) { setProfile(null); setDraft(empty); setError("نتیجه عملیات تأیید نشد؛ پیش از تلاش دوباره اطلاعات را از سرور دریافت کنید."); }
    } finally { if (!signal.aborted) { lock.current = false; setBusy(false); } }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    <Text style={s.title}>صفحه عمومی فروشگاه</Text>
    <Text style={s.text}>اطلاعاتی که پس از انتشار برای مشتریان قابل مشاهده است.</Text>
    {!profile && !error ? <ActivityIndicator color="#07858f" /> : null}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {notice ? <Text accessibilityRole="alert" style={s.text}>{notice}</Text> : null}
    <Button label="دریافت دوباره اطلاعات" disabled={busy || !!confirmation} onPress={() => { if (!lock.current) setRetry(v => v + 1); }} />
    {profile ? <>
      <View style={s.card}><Text style={s.title}>{profile.published ? "منتشرشده" : "پیش‌نویس"}</Text><Text style={s.text}>ذخیره تغییرات صفحه فروشگاه، آن را از انتشار خارج می‌کند. روایت‌ها و فهرست آثار همین فروشگاه نیز تا انتشار مجدد در صفحه عمومی قابل مشاهده نیستند.</Text></View>
      {profileFields.map(key => <View key={key} style={s.card}><Text style={s.label}>{fieldLabels[key]}</Text><TextInput accessibilityLabel={fieldLabels[key]} style={[s.input, key === "biography" && s.multiline]} value={draft[key]} multiline={key === "biography"} maxLength={fieldLimit(key)} editable={!busy && !confirmation && profile.version < 2147483647} onChangeText={value => setDraft(previous => ({ ...previous, [key]: value }))} /></View>)}
      {confirmation ? <View style={s.card}>
        <Text style={s.text}>{confirmation.kind === "save" ? "ذخیره متن و تبدیل صفحه به پیش‌نویس را تأیید می‌کنید؟" : confirmation.published ? "انتشار عمومی اطلاعات ذخیره‌شده را تأیید می‌کنید؟" : "لغو انتشار عمومی فروشگاه را تأیید می‌کنید؟"}</Text>
        <Button label="تأیید" disabled={busy} onPress={() => void submit()} /><Button label="انصراف" disabled={busy} onPress={() => setConfirmation(null)} />
      </View> : <>
        <Button label={busy ? "در حال بررسی…" : "ذخیره پیش‌نویس"} disabled={busy || !dirty || profile.version >= 2147483647} onPress={proposeSave} />
        <Button label={profile.published ? "لغو انتشار" : "انتشار عمومی"} disabled={busy || dirty || profile.version >= 2147483647 || (!profile.published && profileFields.some(key => !profile[key].trim()))} onPress={() => setConfirmation({ kind: "publication", published: !profile.published })} />
      </>}
    </> : null}
  </ScrollView>;
}
const s = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 32 }, title: { color: "#041b65", fontSize: 18, fontWeight: "700", textAlign: "right" },
  label: { color: "#041b65", fontSize: 14, fontWeight: "700", textAlign: "right" }, text: { color: "#334155", fontSize: 13, textAlign: "right", lineHeight: 23 },
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#c3dbdf", borderRadius: 14, padding: 14, gap: 10 },
  input: { borderWidth: 1, borderColor: "#c3dbdf", borderRadius: 10, padding: 10, color: "#041b65", textAlign: "right" }, multiline: { minHeight: 120, textAlignVertical: "top" },
  button: { backgroundColor: "#041b65", borderRadius: 10, padding: 12, alignItems: "center" }, white: { color: "#fff", fontWeight: "700" }, disabled: { opacity: 0.45 },
  error: { color: "#b91c1c", textAlign: "right", lineHeight: 22 }
});
