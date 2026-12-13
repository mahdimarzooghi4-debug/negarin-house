import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { Action, commerce as s, persian } from "./CommerceUI";
import { ProductImage } from "./ProductImage";
import { StoryVideo } from "./StoryVideo";
import { toman, type ProductPage } from "./catalog";
import { readStories, readStory, readArtist, readArtistProducts, readStoryImage, type PublicStory, type PublicArtist, type ContentPage } from "./public-content";

export type StoryRoute = { kind: "feed" } | { kind: "story"; id: string; artistId?: string } | { kind: "artist"; id: string; fromStory?: string };
type Props = { route: StoryRoute; onBack: () => void; onStory: (id: string, artistId?: string) => void; onArtist: (id: string, fromStory?: string) => void; onProduct: (id: string) => void };
function StoryImage({ story }: { story: PublicStory }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
    setUrl(null); setFailed(false);
    if (story.imageId) void readStoryImage(story, __DEV__, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setUrl(result.url);
      timer = setTimeout(() => { setUrl(null); setFailed(true); }, result.expiresInSeconds * 1000);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [story]);
  if (!story.imageId) return null;
  return url ? <Image source={{ uri: url }} accessibilityLabel={story.title} resizeMode="contain" style={{ width: "100%", aspectRatio: 4 / 3 }} onError={() => { setUrl(null); setFailed(true); }} /> :
    failed ? <Text style={s.muted}>تصویر روایت در دسترس نیست؛ اطلاعات را تازه‌سازی کنید.</Text> : <ActivityIndicator color="#07858f" />;
}
function Pagination({ page, hasMore, onPage }: { page: number; hasMore: boolean; onPage: (n: number) => void }) {
  return <View style={s.row}><Action label="قبلی" disabled={page === 1} onPress={() => onPage(page - 1)} /><Text style={s.text}>{persian(page)}</Text><Action label="بعدی" disabled={!hasMore || page >= 1000} onPress={() => onPage(page + 1)} /></View>;
}
export function StoriesScreen(props: Props) {
  const { route, onBack } = props;
  return <View style={s.flex}><View style={s.header}><Text style={s.title}>{route.kind === "feed" ? "روایت‌های هنرمندان" : route.kind === "story" ? "روایت" : "هنرمند"}</Text>{route.kind !== "feed" ? <Pressable accessibilityRole="button" accessibilityLabel="بازگشت" onPress={onBack} style={s.back}><Text style={s.stepText}>←</Text></Pressable> : null}</View>
    {route.kind === "feed" ? <StoryList key="feed" onStory={props.onStory} /> : route.kind === "story" ? <StoryDetail key={route.id} id={route.id} onArtist={props.onArtist} onProduct={props.onProduct} /> : <ArtistDetail key={route.id} id={route.id} onStory={props.onStory} onProduct={props.onProduct} />}
  </View>;
}
function StoryList({ artistId, onStory }: { artistId?: string; onStory: Props["onStory"] }) {
  const [page, setPage] = useState(1); const [retry, setRetry] = useState(0);
  const [data, setData] = useState<ContentPage<PublicStory> | null>(null); const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError("");
    void readStories(page, artistId, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setError("دریافت روایت‌ها انجام نشد."); });
    return () => controller.abort();
  }, [page, retry, artistId]);
  return <ScrollView contentContainerStyle={s.content}>
    {!data && !error ? <ActivityIndicator color="#07858f" /> : null}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    <Action label="تازه‌سازی روایت‌ها" onPress={() => setRetry(v => v + 1)} />
    {data?.items.length === 0 ? <Text style={s.muted}>روایت منتشرشده‌ای پیدا نشد.</Text> : null}
    {data?.items.map(story => <Pressable key={story.id} accessibilityRole="button" onPress={() => onStory(story.id, artistId)} style={s.card}>
      <Text style={s.title}>{story.title}</Text><Text style={s.muted}>{story.profile.displayName} · {story.profile.craft}</Text><Text numberOfLines={3} style={s.text}>{story.body}</Text>
      {story.videoId ? <Text style={s.muted}>دارای ویدیو</Text> : null}<Text style={s.muted}>مشاهده روایت</Text>
    </Pressable>)}
    {data ? <Pagination page={page} hasMore={data.hasMore} onPage={setPage} /> : null}
  </ScrollView>;
}
function StoryDetail({ id, onArtist, onProduct }: { id: string; onArtist: Props["onArtist"]; onProduct: Props["onProduct"] }) {
  const [story, setStory] = useState<PublicStory | null>(null); const [retry, setRetry] = useState(0); const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController(); setStory(null); setError("");
    void readStory(id, controller.signal).then(result => { if (!controller.signal.aborted) setStory(result); }).catch(() => { if (!controller.signal.aborted) setError("روایت در دسترس نیست یا دریافت آن انجام نشد."); });
    return () => controller.abort();
  }, [id, retry]);
  return <ScrollView contentContainerStyle={s.content}>
    {!story && !error ? <ActivityIndicator color="#07858f" /> : null}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    <Action label="تازه‌سازی روایت" onPress={() => setRetry(v => v + 1)} />
    {story ? <>
      <Text style={s.title}>{story.title}</Text><StoryImage story={story} />
      {story.videoId ? <StoryVideo key={story.id + ":" + story.videoId} story={story} /> : null}
      <Text style={s.text}>{story.body}</Text>
      <View style={s.card}><Text style={s.title}>{story.profile.displayName}</Text><Text style={s.muted}>{story.profile.craft} · {story.profile.city}</Text><Action label="مشاهده هنرمند و آثار" onPress={() => onArtist(story.profile.artistId, story.id)} /></View>
      {story.product ? <View style={s.card}><Text style={s.title}>اثر مرتبط با روایت</Text><Text style={s.text}>{story.product.title}</Text><Text style={s.price}>{toman(story.product.priceToman)}</Text><Text style={s.muted}>{story.product.availability === "in_stock" ? "موجود" : "ناموجود"}</Text><Action label="مشاهده اثر" onPress={() => onProduct(story.product!.id)} /></View> : null}
    </> : null}
  </ScrollView>;
}
function ArtistDetail({ id, onStory, onProduct }: { id: string; onStory: Props["onStory"]; onProduct: Props["onProduct"] }) {
  const [artist, setArtist] = useState<PublicArtist | null>(null); const [products, setProducts] = useState<ProductPage | null>(null);
  const [page, setPage] = useState(1); const [retry, setRetry] = useState(0); const [error, setError] = useState(""); const [showStories, setShowStories] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); setArtist(null); setProducts(null); setError("");
    void Promise.all([readArtist(id, controller.signal), readArtistProducts(id, page, controller.signal)]).then(([profile, list]) => { if (!controller.signal.aborted) { setArtist(profile); setProducts(list); } }).catch(() => { if (!controller.signal.aborted) setError("اطلاعات عمومی هنرمند در دسترس نیست."); });
    return () => controller.abort();
  }, [id, page, retry]);
  return <View style={s.flex}>
    {!artist && !error ? <ActivityIndicator color="#07858f" /> : null}
    {error ? <View style={s.card}><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="تلاش دوباره" onPress={() => setRetry(v => v + 1)} /></View> : null}
    {artist ? <View style={s.card}><Text style={s.title}>{artist.displayName}</Text><Text style={s.muted}>{artist.craft} · {artist.city}</Text><Text style={s.text}>{artist.biography}</Text><Action label={showStories ? "آثار هنرمند" : "روایت‌های هنرمند"} onPress={() => setShowStories(v => !v)} /></View> : null}
    {artist && showStories ? <StoryList key={id} artistId={id} onStory={onStory} /> : artist ? <ScrollView contentContainerStyle={s.content}>
      {products?.items.length === 0 ? <Text style={s.muted}>اثر منتشرشده‌ای پیدا نشد.</Text> : null}
      {products?.items.map(product => <Pressable key={product.id} accessibilityRole="button" onPress={() => onProduct(product.id)} style={s.card}><View style={s.row}><ProductImage product={product} compact /><View style={s.flex}><Text style={s.title}>{product.title}</Text><Text style={s.price}>{toman(product.priceToman)}</Text><Text style={s.muted}>{product.availability === "in_stock" ? "موجود" : "ناموجود"}</Text></View></View></Pressable>)}
      {products ? <Pagination page={page} hasMore={products.hasMore} onPage={setPage} /> : null}
    </ScrollView> : null}
  </View>;
}
