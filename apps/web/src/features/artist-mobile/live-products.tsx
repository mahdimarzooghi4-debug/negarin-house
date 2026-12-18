"use client";
import Link from "next/link";
import {useEffect,useRef,useState,type FormEvent} from "react";
import "@fontsource-variable/vazirmatn";
import "@fontsource/material-icons-round";
import {formatToman,isUuid} from "../corporate-buyer/live-data";
import {parseArtistProduct,parseArtistProducts,requestArtistProduct,type ArtistProduct} from "./live-products-data";
import styles from "./live-products.module.css";
import {parseArtistInventoryHistory,type ArtistInventoryHistory} from "./inventory-history-data";

const statuses:Record<ArtistProduct["publicationStatus"],string>={
  draft:"پیش‌نویس",under_review:"در حال بررسی",changes_requested:"نیاز به اصلاح",
  approved:"تأییدشده",published:"منتشرشده"
};
const number=new Intl.NumberFormat("fa-IR");
function digits(value:string):string{return value.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632));}
function errorText(error:unknown){return error instanceof Error?error.message:"عملیات تأیید نشد. وضعیت را از سرور دوباره دریافت کنید.";}
function action(body:unknown,method="POST"):RequestInit{
  return {method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)};
}
function Navigation(){
  return <nav className={styles.navigation} aria-label="منوی هنرمند">
    <Link href="/artist-mobile/products" aria-current="page"><span className={styles.icon} aria-hidden="true">inventory_2</span>محصولات</Link>
    <Link href="/artist/storefront-editor"><span className={styles.icon} aria-hidden="true">storefront</span>غرفه</Link>
    <Link href="/artist/stories"><span className={styles.icon} aria-hidden="true">movie</span>روایت‌ها</Link>
    <Link href="/artist-mobile/orders"><span className={styles.icon} aria-hidden="true">shopping_bag</span>سفارش‌ها</Link>
    <Link href="/artist-mobile/finance"><span className={styles.icon} aria-hidden="true">account_balance_wallet</span>مالی</Link>
  </nav>;
}
function ProductPhoto({product}:{product:ArtistProduct}){
  const imageId=product.imageIds[0];
  const [url,setUrl]=useState<string|null>(null);
  useEffect(()=>{
    if(!imageId)return;
    const controller=new AbortController();
    setUrl(null);
    void fetch("/api/artist/products/"+product.id+"/images/"+imageId,{signal:controller.signal,cache:"no-store"})
      .then(async r=>{if(!r.ok)throw Error("image-unavailable");return r.json();})
      .then(value=>{if(!controller.signal.aborted&&value&&typeof value.url==="string"&&/^https:\/\//.test(value.url))setUrl(value.url);})
      .catch(()=>{if(!controller.signal.aborted)setUrl(null);});
    return()=>controller.abort();
  },[product.id,imageId]);
  return <div className={styles.photo}>{url?<img src={url} alt={product.title} referrerPolicy="no-referrer"/>:<span className={styles.icon} aria-hidden="true">image</span>}</div>;
}
function ProductGalleryImage({productId,imageId,index}:{productId:string;imageId:string;index:number}){
  const [url,setUrl]=useState<string|null>(null);
  useEffect(()=>{
    const controller=new AbortController();setUrl(null);
    void fetch("/api/artist/products/"+productId+"/images/"+imageId,{signal:controller.signal,cache:"no-store"})
      .then(async response=>{if(!response.ok)throw Error("image-unavailable");return response.json();})
      .then(value=>{if(!controller.signal.aborted&&value&&typeof value.url==="string"&&/^https:\/\//.test(value.url))setUrl(value.url);})
      .catch(()=>{if(!controller.signal.aborted)setUrl(null);});
    return()=>controller.abort();
  },[productId,imageId]);
  return <div className={styles.galleryImage}>{url?<img src={url} alt={"تصویر "+number.format(index+1)} referrerPolicy="no-referrer"/>:<span className={styles.icon} aria-hidden="true">image</span>}</div>;
}
export function ArtistProductsListLive(){
  const [products,setProducts]=useState<ArtistProduct[]|null>(null);
  const [error,setError]=useState(""),[retry,setRetry]=useState(0),[query,setQuery]=useState(""),[filter,setFilter]=useState("all");
  const archivedOnly=filter==="archived";
  useEffect(()=>{
    const controller=new AbortController();setProducts(null);setError("");
    void requestArtistProduct("/api/artist/products"+(archivedOnly?"?includeArchived=true":""),parseArtistProducts,{signal:controller.signal})
      .then(items=>{if(!controller.signal.aborted)setProducts(items);})
      .catch(e=>{if(!controller.signal.aborted)setError(errorText(e));});
    return()=>controller.abort();
  },[retry,archivedOnly]);
  const displayProducts=products?.filter(p=>(p.archivedAt!==null)===archivedOnly);
  const visible=displayProducts?.filter(p=>(archivedOnly||filter==="all"||(filter==="out_of_stock"?p.availability==="out_of_stock":p.publicationStatus===filter))&&
    p.title.toLocaleLowerCase("fa").includes(query.trim().toLocaleLowerCase("fa")))??[];
  return <main className={styles.page} dir="rtl" lang="fa" data-node-id="840:59">
    <header className={styles.header}><h1>محصولات من</h1><p>{displayProducts?number.format(displayProducts.length)+(archivedOnly?" محصول بایگانی‌شده":" محصول ثبت‌شده"):"محصولات هنرمند"}</p></header>
    <section className={styles.workspace}>
      <div className={styles.summary}>
        <div><strong>{displayProducts?number.format(displayProducts.length):"—"}</strong><small>همه محصولات</small></div>
        <div><strong>{displayProducts?number.format(displayProducts.filter(p=>!p.archivedAt&&p.publicationStatus==="published").length):"—"}</strong><small>منتشرشده</small></div>
        <div><strong>{displayProducts?number.format(displayProducts.filter(p=>!p.archivedAt&&p.publicationStatus==="draft").length):"—"}</strong><small>پیش‌نویس</small></div>
      </div>
      <section className={styles.notice}><p>محصولات این صفحه فقط از اطلاعات حساب هنرمند دریافت می‌شوند. بررسی و انتشار محصول، مراحل جداگانه دارند.</p></section>
      <label className={styles.search}>جست‌وجوی نام محصول<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="نام محصول…" type="search"/></label>
      <div className={styles.filters} role="group" aria-label="فیلتر محصولات">
        {[{id:"all",label:"همه"},{id:"draft",label:"پیش‌نویس"},{id:"under_review",label:"در حال بررسی"},{id:"out_of_stock",label:"ناموجود"},{id:"archived",label:"بایگانی"}].map(f=><button key={f.id} aria-pressed={filter===f.id} onClick={()=>setFilter(f.id)}>{f.label}</button>)}
      </div>
      {error?<section role="alert" className={styles.state}><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>دریافت دوباره محصولات</button></section>:
       products===null?<p role="status">در حال دریافت محصولات…</p>:
       visible.length===0?<p className={styles.state}>محصولی مطابق این وضعیت یافت نشد.</p>:
       <section className={styles.cards} aria-label="فهرست محصولات">
        {visible.map(product=><article className={styles.card} key={product.id}>
          <div className={styles.top}><ProductPhoto product={product}/><div><h2>{product.title}</h2>{product.category&&<p>{product.category}</p>}
          <p className={styles.badge}>{product.archivedAt?"بایگانی‌شده":statuses[product.publicationStatus]}</p></div></div>
          <div className={styles.meta}><strong>{formatToman(product.priceToman)}</strong><span>موجودی: {number.format(product.stockQuantity)}</span></div>
          <Link className={styles.link} href={"/artist-mobile/product-editor?id="+product.id}>مدیریت محصول</Link>
        </article>)}
       </section>}
      <Link className={styles.primary} href="/artist-mobile/product-editor">افزودن محصول</Link>
    </section><Navigation/>
  </main>;
}
function ArtistInventoryHistoryPanel({productId}:{productId:string}){
 const [requestNumber,setRequestNumber]=useState(0),[busy,setBusy]=useState(false),[history,setHistory]=useState<ArtistInventoryHistory|null>(null),[error,setError]=useState("");
 useEffect(()=>{
  if(!requestNumber||!isUuid(productId))return;
  const controller=new AbortController();setHistory(null);setBusy(true);setError("");
  void fetch("/api/artist/products/"+productId.toLowerCase()+"/inventory-history",{cache:"no-store",signal:controller.signal})
   .then(async r=>{
    if(r.status===401||r.status===403)throw Error("برای دیدن سوابق موجودی، دسترسی هنرمند لازم است.");
    if(r.status===404)throw Error("سوابق موجودی این محصول در دسترس نیست.");
    if(!r.ok)throw Error("دریافت سوابق موجودی ممکن نشد.");
    const result=parseArtistInventoryHistory(await r.json(),productId);
    if(!result)throw Error("سوابق موجودی این محصول در دسترس نیست.");
    if(!controller.signal.aborted)setHistory(result);
   }).catch((e:unknown)=>{if(!controller.signal.aborted)setError(errorText(e));})
   .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return()=>controller.abort();
 },[productId,requestNumber]);
 const dates=new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"});
 return <section className={styles.form} aria-label="سوابق موجودی همین محصول">
  <button type="button" disabled={busy} onClick={()=>setRequestNumber(x=>x+1)}>{busy?"در حال دریافت سوابق…":history?"تازه‌سازی سوابق موجودی":"نمایش سوابق موجودی"}</button>
  {error&&<p role="status">{error}</p>}
  {history&&(history.events.length? <ol>{history.events.map(event=><li key={event.inventoryVersion}>
   از {number.format(event.previousQuantity)} به {number.format(event.stockQuantity)} · {dates.format(new Date(event.createdAt))}
  </li>)}</ol>:<p>هنوز تغییری در موجودی ثبت نشده است.</p>)}
 </section>;
}

export function ArtistProductEditorLive({id}:{id:string}){
  const isNew=id==="";
  const [product,setProduct]=useState<ArtistProduct|null>(null),[ready,setReady]=useState(isNew);
  const [galleryDraft,setGalleryDraft]=useState<string[]>([]);
  const [title,setTitle]=useState(""),[description,setDescription]=useState(""),[category,setCategory]=useState(""),[dimensions,setDimensions]=useState(""),[materials,setMaterials]=useState(""),[weight,setWeight]=useState(""),[color,setColor]=useState(""),[technique,setTechnique]=useState(""),[careInstructions,setCareInstructions]=useState(""),[price,setPrice]=useState(""),[stock,setStock]=useState("0");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[retry,setRetry]=useState(0);
  const lock=useRef(false);
  useEffect(()=>{
    if(isNew)return;
    if(!isUuid(id)){setReady(false);setError("شناسه محصول معتبر نیست.");return;}
    const controller=new AbortController();setReady(false);setProduct(null);setGalleryDraft([]);setError("");setMessage("");
    void requestArtistProduct("/api/artist/products/"+id,parseArtistProduct,{signal:controller.signal})
      .then(item=>{if(controller.signal.aborted)return;setProduct(item);setGalleryDraft(item.imageIds);setTitle(item.title);setDescription(item.description??"");setCategory(item.category??"");setDimensions(item.dimensions??"");setMaterials(item.materials??"");setWeight(item.weight??"");setColor(item.color??"");setTechnique(item.technique??"");setCareInstructions(item.careInstructions??"");setPrice(item.priceToman);setStock(String(item.stockQuantity));setReady(true);})
      .catch(e=>{if(!controller.signal.aborted)setError(errorText(e));});
    return()=>controller.abort();
  },[id,isNew,retry]);
  async function save(e:FormEvent){e.preventDefault();if(lock.current||!ready)return;
    const amount=digits(price.trim()),name=title.trim();
    const specifications=[dimensions,materials,weight,color,technique,careInstructions].map(value=>value.trim()||null);
    const limits=[500,500,200,200,500,2000];
    if(specifications.some((value,index)=>{const limit=limits[index];return value!==null&&value!==undefined&&limit!==undefined&&value.length>limit;})){setError("طول یکی از مشخصات اثر از حد مجاز بیشتر است.");return;}
    if(!name||name.length>200||!/^[1-9]\d{0,18}$/.test(amount)||BigInt(amount)>9223372036854775807n){setError("نام و قیمت معتبر وارد کنید.");return;}
    lock.current=true;setBusy(true);setError("");setMessage("");
    try{
      const result=await requestArtistProduct(isNew?"/api/artist/products":"/api/artist/products/"+id,parseArtistProduct,
        action({...(isNew?{}:{version:product?.version}),title:name,description:description.trim()||null,category:category.trim()||null,
          dimensions:specifications[0],materials:specifications[1],weight:specifications[2],color:specifications[3],technique:specifications[4],careInstructions:specifications[5],priceToman:amount},isNew?"POST":"PATCH"));
      if(isNew){window.location.assign("/artist-mobile/product-editor?id="+result.id);return;}
      if(result.id!==id)throw Error("هویت محصول در پاسخ سرور تغییر کرده است.");
      setProduct(result);setGalleryDraft(result.imageIds);setTitle(result.title);setDescription(result.description??"");setCategory(result.category??"");setDimensions(result.dimensions??"");setMaterials(result.materials??"");setWeight(result.weight??"");setColor(result.color??"");setTechnique(result.technique??"");setCareInstructions(result.careInstructions??"");setPrice(result.priceToman);setStock(String(result.stockQuantity));
      setMessage("تغییرات محصول از سرور تأیید شد.");
    }catch(e){setReady(false);setProduct(null);setError(errorText(e));}
    finally{lock.current=false;setBusy(false);}
  }
  async function updateInventory(e:FormEvent){e.preventDefault();if(!product||!ready||lock.current||product.archivedAt)return;
    const quantity=digits(stock.trim());
    if(!/^(0|[1-9]\d*)$/.test(quantity)||Number(quantity)>2147483647){setError("موجودی باید یک عدد صحیح نامنفی معتبر باشد.");return;}
    lock.current=true;setBusy(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/artist/products/"+id+"/inventory",{
        ...action({inventoryVersion:product.inventoryVersion,stockQuantity:Number(quantity)},"PATCH"),cache:"no-store"
      });
      if(!response.ok)throw Error(response.status===409?"موجودی تغییر کرده است؛ دوباره دریافت کنید.":"ثبت موجودی تأیید نشد.");
      const result=await response.json();
      if(result?.productId!==id||result?.stockQuantity!==Number(quantity)||result?.inventoryVersion!==product.inventoryVersion+1)
        throw Error("پاسخ تغییر موجودی معتبر نیست.");
      const fresh=await requestArtistProduct("/api/artist/products/"+id,parseArtistProduct);
      if(fresh.id!==id||fresh.stockQuantity!==Number(quantity)||fresh.inventoryVersion!==result.inventoryVersion)throw Error("ثبت موجودی با خواندن مجدد تأیید نشد.");
      setProduct(fresh);setStock(String(fresh.stockQuantity));setMessage("موجودی ثبت و از سرور تأیید شد.");
    }catch(e){setReady(false);setProduct(null);setError(errorText(e));}
    finally{lock.current=false;setBusy(false);}
  }
  async function uploadImage(file:File){
    if(!product||!ready||lock.current||product.archivedAt)return;
    if(file.size<1||file.size>5*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type)){
      setError("تصویر باید JPEG، PNG یا WebP و حداکثر ۵ مگابایت باشد.");return;
    }
    lock.current=true;setBusy(true);setError("");setMessage("");
    try{
      const bytes=new Uint8Array(await file.arrayBuffer());
      let binary="";for(const byte of bytes)binary+=String.fromCharCode(byte);
      const response=await fetch("/api/artist/products/"+id+"/images",{
        ...action({version:product.version,base64:btoa(binary)}),cache:"no-store"
      });
      if(!response.ok)throw Error(response.status===409?"نسخه محصول یا گالری تغییر کرده است؛ دوباره دریافت کنید.":"آپلود تصویر تأیید نشد.");
      const result=await response.json();
      if(!isUuid(result?.id)||result?.version!==product.version+1)throw Error("پاسخ ثبت تصویر معتبر نیست.");
      const fresh=await requestArtistProduct("/api/artist/products/"+id,parseArtistProduct);
      if(fresh.id!==id||fresh.version!==result.version||!fresh.imageIds.includes(result.id))throw Error("تصویر در خواندن مجدد ثبت نشده است.");
      setProduct(fresh);setGalleryDraft(fresh.imageIds);setMessage("تصویر محصول ثبت و از سرور تأیید شد.");
    }catch(e){setReady(false);setProduct(null);setError(errorText(e));}
    finally{lock.current=false;setBusy(false);}
  }
  async function saveGallery(){
    if(!product||!ready||lock.current||product.archivedAt||!galleryDirty)return;
    if(dirty){setError("ابتدا تغییرات اطلاعات محصول را ذخیره کنید.");return;}
    lock.current=true;setBusy(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/artist/products/"+id+"/images",{
        ...action({version:product.version,imageIds:galleryDraft},"PATCH"),cache:"no-store"
      });
      if(!response.ok)throw Error(response.status===409?"نسخه محصول یا گالری تغییر کرده است؛ دوباره دریافت کنید.":"ثبت ترتیب گالری تأیید نشد.");
      const result=await response.json();
      if(result?.version!==product.version+1||JSON.stringify(result?.imageIds)!==JSON.stringify(galleryDraft))
        throw Error("پاسخ ثبت گالری معتبر نیست.");
      const fresh=await requestArtistProduct("/api/artist/products/"+id,parseArtistProduct);
      if(fresh.id!==id||fresh.version!==result.version||JSON.stringify(fresh.imageIds)!==JSON.stringify(galleryDraft))
        throw Error("ترتیب گالری در خواندن مجدد تأیید نشد.");
      setProduct(fresh);setGalleryDraft(fresh.imageIds);setMessage("ترتیب تصاویر ثبت و از سرور تأیید شد.");
    }catch(e){setReady(false);setProduct(null);setError(errorText(e));}
    finally{lock.current=false;setBusy(false);}
  }
  async function transition(actionName:"submit"|"publish"){
    if(!product||!ready||lock.current||product.archivedAt)return;
    lock.current=true;setBusy(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/artist/products/"+id+"/"+actionName,{
        ...action({version:product.version}),cache:"no-store"
      });
      if(!response.ok)throw Error(response.status===409?"وضعیت محصول تغییر کرده است؛ دوباره دریافت کنید.":"درخواست وضعیت تأیید نشد.");
      const fresh=await requestArtistProduct("/api/artist/products/"+id,parseArtistProduct);
      const target=actionName==="submit"?"under_review":"published";
      if(fresh.id!==id||fresh.publicationStatus!==target)throw Error("وضعیت جدید در خواندن مجدد تأیید نشد.");
      setProduct(fresh);setMessage(actionName==="submit"?"برای بررسی ارسال شد؛ هنوز تأیید یا منتشر نشده است.":"انتشار از سرور تأیید شد.");
    }catch(e){setReady(false);setProduct(null);setError(errorText(e));}
    finally{lock.current=false;setBusy(false);}
  }
  async function changeArchive(){
    if(!product||!ready||lock.current||!isUuid(id)||product.id!==id||dirty||galleryDirty||product.version>=2147483647)return;
    const archive=product.archivedAt===null, path="/api/artist/products/"+id;
    const question=archive
      ?"این محصول بایگانی شود؟ محصول از نمایش فعال خارج می‌شود ولی سابقهٔ آن حذف نمی‌شود."
      :"این محصول از بایگانی بازگردد؟ اگر قبلاً منتشر شده بود، ممکن است دوباره در فهرست عمومی نمایش داده شود.";
    if(!window.confirm(question))return;
    lock.current=true;setBusy(true);setError("");setMessage("");
    try{
      const changed=await requestArtistProduct(path+(archive?"/archive":"/restore"),parseArtistProduct,{method:"POST"});
      if(changed.id!==id||changed.version!==product.version+1||changed.publicationStatus!==product.publicationStatus||
        (changed.archivedAt!==null)!==archive)throw Error("پاسخ تغییر وضعیت بایگانی معتبر نیست.");
      const fresh=await requestArtistProduct(path,parseArtistProduct);
      if(fresh.id!==id||fresh.version!==changed.version||fresh.archivedAt!==changed.archivedAt||fresh.publicationStatus!==changed.publicationStatus)
        throw Error("تغییر وضعیت بایگانی در خواندن مجدد تأیید نشد.");
      setProduct(fresh);setStock(String(fresh.stockQuantity));setGalleryDraft(fresh.imageIds);
      setMessage(archive?"بایگانی محصول از سرور تأیید شد.":"بازگردانی محصول از سرور تأیید شد.");
    }catch(e){setReady(false);setProduct(null);setError(errorText(e));}
    finally{lock.current=false;setBusy(false);}
  }
  const editable=!!product&&product.archivedAt===null&&["draft","changes_requested","approved"].includes(product.publicationStatus);
  const dirty=!!product&&(title.trim()!==product.title||(description.trim()||null)!==product.description||(category.trim()||null)!==product.category||
    (dimensions.trim()||null)!==product.dimensions||(materials.trim()||null)!==product.materials||(weight.trim()||null)!==product.weight||
    (color.trim()||null)!==product.color||(technique.trim()||null)!==product.technique||(careInstructions.trim()||null)!==product.careInstructions||digits(price.trim())!==product.priceToman);
  const galleryDirty=!!product&&JSON.stringify(galleryDraft)!==JSON.stringify(product.imageIds);
  return <main className={styles.page} dir="rtl" lang="fa" data-node-id="840:155">
    <header className={styles.header}><Link href="/artist-mobile/products" aria-label="بازگشت به محصولات" className={styles.back}><span className={styles.icon} aria-hidden="true">arrow_forward</span></Link><h1>{isNew?"افزودن محصول":"مدیریت محصول"}</h1><p>{isNew?"اطلاعات اثر را ثبت کنید":"اطلاعات ثبت‌شده محصول"}</p></header>
    <div className={styles.workspace}>
      {error&&<div className={styles.state} role="alert"><p>{error}</p>{!isNew&&isUuid(id)&&<button disabled={busy} onClick={()=>setRetry(n=>n+1)}>دریافت دوباره محصول</button>}</div>}
      {message&&<p role="status" className={styles.notice}>{message}</p>}
      {!isNew&&!ready&&!error&&<p role="status">در حال دریافت محصول…</p>}
      {ready&&<><form onSubmit={save} className={styles.form}><h2>اطلاعات اصلی</h2>
        <label>نام محصول<input maxLength={200} required disabled={busy||(!isNew&&!editable)} value={title} onChange={e=>setTitle(e.target.value)}/></label>
        <label>دسته هنری<input maxLength={200} disabled={busy||(!isNew&&!editable)} value={category} onChange={e=>setCategory(e.target.value)}/></label>
        <label>توضیحات<textarea maxLength={20000} rows={3} disabled={busy||(!isNew&&!editable)} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <section className={styles.form} aria-labelledby="product-specifications-title"><h2 id="product-specifications-title">مشخصات اثر (اختیاری)</h2>
          <label>ابعاد<input maxLength={500} disabled={busy||(!isNew&&!editable)} value={dimensions} onChange={e=>setDimensions(e.target.value)}/></label>
          <label>جنس مواد<input maxLength={500} disabled={busy||(!isNew&&!editable)} value={materials} onChange={e=>setMaterials(e.target.value)}/></label>
          <label>وزن<input maxLength={200} disabled={busy||(!isNew&&!editable)} value={weight} onChange={e=>setWeight(e.target.value)}/></label>
          <label>رنگ<input maxLength={200} disabled={busy||(!isNew&&!editable)} value={color} onChange={e=>setColor(e.target.value)}/></label>
          <label>تکنیک ساخت<input maxLength={500} disabled={busy||(!isNew&&!editable)} value={technique} onChange={e=>setTechnique(e.target.value)}/></label>
          <label>راهنمای نگهداری<textarea maxLength={2000} rows={3} disabled={busy||(!isNew&&!editable)} value={careInstructions} onChange={e=>setCareInstructions(e.target.value)}/></label>
        </section>
        <label>قیمت فروش (تومان)<input inputMode="numeric" required disabled={busy||(!isNew&&!editable)} value={price} onChange={e=>setPrice(e.target.value)}/></label>
        {(isNew||editable)&&<button className={styles.primary} disabled={busy||galleryDirty||(!isNew&&!dirty)} type="submit">{isNew?"ذخیره پیش‌نویس":"ذخیره تغییرات"}</button>}
      </form>
      {product&&<><p className={styles.state}>وضعیت: {product.archivedAt?"بایگانی‌شده":statuses[product.publicationStatus]}</p>
        <section className={styles.form}><h2>بایگانی محصول</h2><button type="button" disabled={busy||dirty||galleryDirty||product.version>=2147483647} onClick={()=>void changeArchive()}>{product.archivedAt?"بازگردانی از بایگانی":"بایگانی محصول"}</button></section>
        <section className={styles.form}><h2>تصاویر محصول</h2>
          <p>{number.format(product.imageIds.length)} تصویر ثبت‌شده</p>
          {galleryDraft.length>0?<div className={styles.galleryList} aria-label="ترتیب تصاویر گالری">
            {galleryDraft.map((imageId,index)=><article className={styles.galleryItem} key={imageId}>
              <ProductGalleryImage productId={product.id} imageId={imageId} index={index}/>
              <div className={styles.galleryControls}>
                <span>{index===0?"تصویر روی جلد":"تصویر "+number.format(index+1)}</span>
                <div>
                  <button type="button" aria-label={"انتقال تصویر "+number.format(index+1)+" به ابتدای گالری"} disabled={busy||!editable||dirty||index===0} onClick={()=>setGalleryDraft(current=>{const next=[...current];const moved=next.splice(index,1)[0];if(moved!==undefined)next.unshift(moved);return next;})}>ابتدای گالری</button>
                  <button type="button" aria-label={"حذف تصویر "+number.format(index+1)+" از گالری"} disabled={busy||!editable||dirty} onClick={()=>{if(window.confirm("تصویر از گالری محصول جدا شود؟ فایل و سابقهٔ آن حذف نمی‌شود."))setGalleryDraft(current=>current.filter((_,position)=>position!==index));}}>حذف از گالری</button>
                </div>
              </div>
            </article>)}
          </div>:<p>برای این محصول تصویری ثبت نشده است.</p>}
          <button type="button" className={styles.gallerySave} disabled={busy||!editable||dirty||!galleryDirty} onClick={()=>void saveGallery()}>{busy&&galleryDirty?"در حال ثبت گالری…":"ثبت ترتیب و تصاویر گالری"}</button>
          <p className={styles.hint}>تصویر اول، تصویر روی جلد است. جداکردن تصویر از گالری، فایل و سابقهٔ بررسی را حذف نمی‌کند.</p>
          <label>افزودن تصویر<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||!editable||dirty||galleryDirty||product.imageIds.length>=8} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void uploadImage(file);}}/></label>
          {dirty&&<p>پیش از مدیریت تصاویر، تغییرات متن و قیمت را ذخیره کنید.</p>}
        </section>
        <form className={styles.form} onSubmit={updateInventory}><h2>موجودی</h2><label>موجودی قابل فروش<input inputMode="numeric" disabled={busy||product.archivedAt!==null} value={stock} onChange={e=>setStock(e.target.value)}/></label><button disabled={busy||product.archivedAt!==null||product.stockQuantity===Number(digits(stock))||product.inventoryVersion>=2147483647} type="submit">ثبت موجودی</button></form><ArtistInventoryHistoryPanel key={product.id+":"+product.inventoryVersion} productId={product.id}/>
        <section className={styles.form}><h2>بررسی و انتشار</h2><p>ثبت پیش‌نویس، بررسی انسانی و انتشار مراحل مستقل هستند.</p>
          {product.archivedAt===null&&["draft","changes_requested"].includes(product.publicationStatus)&&<button disabled={busy||dirty||galleryDirty||product.version>=2147483647} onClick={()=>void transition("submit")}>ارسال برای بررسی</button>}
          {product.archivedAt===null&&product.publicationStatus==="approved"&&<button disabled={busy||dirty||galleryDirty||product.version>=2147483647} onClick={()=>void transition("publish")}>انتشار محصول تأییدشده</button>}
          {dirty&&<p>ابتدا تغییرات را ذخیره کنید.</p>}
        </section></>}
      <p className={styles.hint}>تصاویر فقط از رسانه معتبر محصول نمایش داده می‌شوند؛ تصویر نمونه استفاده نمی‌شود.</p></>}
    </div><Navigation/>
  </main>;
}
