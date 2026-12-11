import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import { Action, commerce as s } from "./CommerceUI";
import type { PublicStory } from "./public-content";
import { leaseRemaining, readStoryVideo, type VideoLease } from "./story-video";

function NativePlayer({ lease, onError }: { lease: VideoLease; onError: () => void }) {
  const player = useVideoPlayer({ uri: lease.media.url, contentType: "progressive", useCaching: false }, p => {
    p.loop = false;
    p.staysActiveInBackground = false;
    p.showNowPlayingNotification = false;
    // No autoplay: the viewer uses the native play control.
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  useEffect(() => {
    if (status === "error") onError();
  }, [status, onError]);
  return <View style={s.card}>
    <VideoView player={player} nativeControls fullscreenOptions={{ enable: false }} allowsPictureInPicture={false}
      contentFit="contain" style={{ width: "100%", aspectRatio: Math.max(0.75, Math.min(2, lease.media.width / lease.media.height)), backgroundColor: "#000" }} />
    {status === "loading" ? <ActivityIndicator color="#07858f" /> : null}
  </View>;
}

export function StoryVideoPreview({ videoId, loadLease, disabled = false }: { videoId: string | null; loadLease: (signal: AbortSignal) => Promise<VideoLease>; disabled?: boolean }) {
  const [lease, setLease] = useState<VideoLease | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") {
        active.current?.abort(); active.current = null;
        setLoading(false); setLease(null); setNotice("برای ادامه، ویدیو را دوباره بارگیری کنید.");
      }
    });
    return () => { subscription.remove(); active.current?.abort(); active.current = null; };
  }, []);
  useEffect(() => {
    if (!lease) return;
    const expire = () => { setLease(null); setNotice("مهلت لینک ویدیو پایان یافت؛ دوباره بارگیری کنید."); };
    const remaining = leaseRemaining(lease);
    if (!remaining) { expire(); return; }
    const timer = setTimeout(expire, remaining);
    return () => clearTimeout(timer);
  }, [lease]);
  useEffect(() => {
    if (disabled) { active.current?.abort(); active.current = null; setLoading(false); setLease(null); }
  }, [disabled]);
  async function load() {
    if (!videoId || disabled || active.current || AppState.currentState !== "active") return;
    const controller = new AbortController(); active.current = controller;
    setLoading(true); setLease(null); setNotice("");
    try {
      const fresh = await loadLease(controller.signal);
      if (!controller.signal.aborted && AppState.currentState === "active" && leaseRemaining(fresh) > 0) setLease(fresh);
    } catch {
      if (!controller.signal.aborted) setNotice("ویدیو در دسترس نیست یا دریافت آن انجام نشد.");
    } finally {
      if (active.current === controller) { active.current = null; setLoading(false); }
    }
  }
  if (!videoId || disabled) return null;
  return <View style={s.card}>
    <Text style={s.title}>ویدیوی روایت</Text>
    {notice ? <Text accessibilityRole="alert" style={s.muted}>{notice}</Text> : null}
    {loading ? <ActivityIndicator color="#07858f" /> : null}
    {lease ? <>
      <NativePlayer lease={lease} onError={() => { setLease(null); setNotice("پخش انجام نشد؛ برای تلاش دوباره، لینک تازه دریافت کنید."); }} />
      <Action label="بستن ویدیو" onPress={() => setLease(null)} />
    </> : <Action label={loading ? "در حال دریافت…" : "بارگیری ویدیو برای پخش"} disabled={loading} onPress={() => void load()} />}
    <Text style={s.muted}>پخش با انتخاب شما آغاز می‌شود. در پس‌زمینه یا پس از پایان اعتبار لینک، پخش متوقف می‌شود.</Text>
  </View>;
}

export function StoryVideo({ story }: { story: PublicStory }) {
  return <StoryVideoPreview key={story.id + ":" + story.videoId} videoId={story.videoId ?? null} loadLease={signal => readStoryVideo(story, __DEV__, signal)} />;
}
