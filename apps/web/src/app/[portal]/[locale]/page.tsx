import { ServicePartnerAssignmentsLive } from "../../../features/service-partner/live-assignments";
import { SupportingOrganizationReportingLive } from "../../../features/supporting-organization/live-reporting";
import { AdminSupportRelationshipReviewLive } from "../../../features/admin/live-support-review";
import { AdminSupportAllocationsLive } from "../../../features/admin/live-support-allocations";
import { AdminServiceRequestsLive } from "../../../features/admin/live-service-requests";
import { AdminFinanceOperationsLive } from "../../../features/admin/live-finance-operations";
import { AdminShipmentIssuesLive } from "../../../features/admin/live-shipment-issues";
import { AdminDomesticFinanceLive } from "../../../features/admin/live-domestic-finance";
import { AdminServiceEventMonitoringLive } from "../../../features/admin/live-service-event-monitoring";
import { AdminServiceEventOperationsLive } from "../../../features/admin/live-service-event-operations";
import { AdminProductReviewsLive } from "../../../features/admin/live-product-reviews";
import { SupportingOrganizationSupportOperationsLive } from "../../../features/supporting-organization/live-support-operations";
import CustomerMobileAccountLive from "../../../features/customer-mobile/live-account";
import {ArtistProductsListLive,ArtistProductEditorLive} from "../../../features/artist-mobile/live-products";
import {ArtistOrdersLive} from "../../../features/artist-mobile/live-orders";
import CustomerMobileSavedLive from "../../../features/customer-mobile/live-saved";
import {ArtistAuthorLive} from "../../../features/artist/live-author";
import {ArtistSupportLedgerLive} from "../../../features/artist/live-support-ledger";
import { ArtistFinanceLive } from "../../../features/artist-mobile/live-finance";
import {CustomerArtistStoreLive,CustomerArtistStoriesLive,CustomerStoryViewerLive} from "../../../features/customer-web/live-public-content";
import CustomerHomeLive from "../../../features/customer-web/live-home";
import CustomerFavoritesLive from "../../../features/customer-web/live-favorites";
import CustomerAccountLive from "../../../features/customer-web/live-account";
import {CustomerOrdersLive,CustomerOrderDetailLive} from "../../../features/customer-web/live-orders";
import CustomerCheckoutLive from "../../../features/customer-web/live-checkout";
import CustomerAddressBookLive from "../../../features/customer-web/live-address-book";
import CustomerCartLive from "../../../features/customer-web/live-cart";
import CustomerProductDetailLive from "../../../features/customer-web/live-product-detail";
import CustomerCatalogLive from "../../../features/customer-web/live-catalog";
import { notFound } from "next/navigation";
import { directionForLocale, partnerLocales, type PartnerLocale } from "@negarin/i18n";
import { getPartnerMessages } from "../../../partner-localization";
import { PortalShell } from "../../portal-shell";
import { CorporateProductsLive, CorporateProductDetailLive } from "../../../features/corporate-buyer/live-products";
import {
  CorporateNewPurchaseRequestLive,
  CorporatePurchaseRequestDetailLive,
  CorporatePurchaseRequestsLive
} from "../../../features/corporate-buyer/live-requests";
import { parsePurchaseRequestProductQuery, parseRequiredUuidQuery } from "../../../features/corporate-buyer/live-data";

export default async function LocalizedPortalPage({
  params,
  searchParams
}: {
  params: Promise<{ portal: string; locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { portal, locale } = await params;
  const query = await searchParams;

  if(portal==="artist-mobile"&&locale==="products")return <ArtistProductsListLive/>;
  if(portal==="artist-mobile"&&locale==="orders")return <ArtistOrdersLive/>;
  if(portal==="artist-mobile"&&locale==="finance")return <ArtistFinanceLive id={query.id===undefined?"":parseRequiredUuidQuery(query.id)??"invalid"}/>;
  if(portal==="artist-mobile"&&locale==="product-editor")return <ArtistProductEditorLive id={parseRequiredUuidQuery(query.id)??(query.id===undefined?"":"invalid")}/>;
  if(portal==="customer-mobile"&&locale==="my-orders")return <CustomerOrdersLive mobile/>;
  if(portal==="customer-mobile"&&locale==="order-detail"){const id=parseRequiredUuidQuery(query.id)??"";return <CustomerOrderDetailLive key={id} id={id} mobile/>;}
  if(portal==="customer-mobile"&&["account","account-info"].includes(locale))return <CustomerMobileAccountLive key={locale} edit={locale==="account-info"}/>;
  if(portal==="customer-mobile"&&locale==="saved")return <CustomerMobileSavedLive/>;
  if(portal==="artist" && ["storefront-editor","stories","story-new","story-editor"].includes(locale)) return <ArtistAuthorLive key={locale+String(query.id??"")} screen={locale} id={parseRequiredUuidQuery(query.id)??""}/>;
  if(portal==="artist" && locale==="finance") return <ArtistFinanceLive id={query.id===undefined?"":parseRequiredUuidQuery(query.id)??"invalid"} />;
  if(portal==="artist" && ["support-report","support-activity"].includes(locale)) return <SupportingOrganizationReportingLive audience="artist" mode={locale==="support-report"?"summary":"activity"} />;
  if(portal==="artist" && ["support-relationships","support-allocations"].includes(locale)) return <ArtistSupportLedgerLive mode={locale==="support-relationships"?"relationships":"allocations"} id={query.id===undefined?"":parseRequiredUuidQuery(query.id)??"invalid"} />;
  if(portal==="admin" && ["support-report","support-activity"].includes(locale)) return <SupportingOrganizationReportingLive audience="admin" mode={locale==="support-report"?"summary":"activity"} />;
  if(portal==="admin" && locale==="support-referrals") return <AdminSupportRelationshipReviewLive />;
  if(portal==="admin" && locale==="support-allocations") return <AdminSupportAllocationsLive id={query.id===undefined?"":parseRequiredUuidQuery(query.id)??"invalid"} />;
  if(portal==="admin" && ["service-requests","service-request-detail"].includes(locale)) return <AdminServiceRequestsLive id={query.id===undefined?"":parseRequiredUuidQuery(query.id)??"invalid"} />;
  if(portal==="admin" && locale==="finance") return <AdminFinanceOperationsLive />;
  if(portal==="admin" && locale==="shipment-issues") return <AdminShipmentIssuesLive />;
  if(portal==="admin" && locale==="domestic-finance") return <AdminDomesticFinanceLive />;
  if(portal==="admin" && locale==="monitoring") return <AdminServiceEventMonitoringLive />;
  if(portal==="admin" && locale==="service-events") return <AdminServiceEventOperationsLive />;
  if(portal==="admin" && locale==="product-reviews") return <AdminProductReviewsLive mode="queue" />;
  if(portal==="admin" && locale==="product-review") return <AdminProductReviewsLive mode="detail" id={parseRequiredUuidQuery(query.id)??"invalid"} />;

  if (portal === "customer" && locale === "artist-store") {const id=parseRequiredUuidQuery(query.id)??"";return <CustomerArtistStoreLive key={id} id={id}/>;}
  if (portal === "customer" && locale === "story-viewer") {const id=parseRequiredUuidQuery(query.id)??"";return <CustomerStoryViewerLive key={id} id={id}/>;}
  if (portal === "customer" && locale === "artist-stories") {const artistId=query.artistId===undefined?undefined:parseRequiredUuidQuery(query.artistId)??"";return <CustomerArtistStoriesLive key={artistId??"all"} artistId={artistId}/>;}
  if (portal === "customer" && locale === "home") return <CustomerHomeLive />;
  if (portal === "customer" && locale === "favorites-empty") return <CustomerFavoritesLive />;
  if (portal === "customer" && locale === "account-overview") return <CustomerAccountLive />;
  if (portal === "customer" && locale === "favorites") return <CustomerFavoritesLive />;
  if (portal === "customer" && locale === "orders") return <CustomerOrdersLive />;
  if (portal === "customer" && locale === "order-detail") {
    const id=parseRequiredUuidQuery(query.id)??"";
    return <CustomerOrderDetailLive key={id} id={id}/>;
  }
  if (portal === "customer" && locale === "checkout-review") {
    const addressId=parseRequiredUuidQuery(query.addressId)??"";
    return <CustomerCheckoutLive key={addressId} addressId={addressId}/>;
  }
  if (portal === "customer" && locale === "address-book") return <CustomerAddressBookLive />;
  if (portal === "customer" && locale === "cart") return <CustomerCartLive />;
  if (portal === "customer" && locale === "products") {
    const q=typeof query.q==="string"?query.q.trim().slice(0,200):"";
    const category=typeof query.category==="string"?query.category.trim().slice(0,200):"";
    return <CustomerCatalogLive key={JSON.stringify([q,category])} initialQuery={q} initialCategory={category}/>;
  }
  if (portal === "customer" && locale === "product-detail") return <CustomerProductDetailLive id={parseRequiredUuidQuery(query.id)??""}/>;

  if (portal === "service-partner") {
    if (locale === "assigned-requests") return <ServicePartnerAssignmentsLive mode="list" />;
    if (locale === "request-detail" || locale === "schedule-and-execution") {
      const id=parseRequiredUuidQuery(query.id)??"";
      return <ServicePartnerAssignmentsLive key={id+locale} mode={locale==="request-detail"?"detail":"execution"} id={id} />;
    }
    notFound();
  }

  if (portal === "supporting-organization") {
    if (locale === "activity-report") return <SupportingOrganizationReportingLive mode="summary" />;
    if (locale === "activity-detail-report") return <SupportingOrganizationReportingLive mode="activity" />;
    if (locale === "support-programs") return <SupportingOrganizationSupportOperationsLive mode="programs" />;
    if (locale === "artist-referrals") return <SupportingOrganizationSupportOperationsLive mode="referrals" />;
    if (locale === "my-supports") return <SupportingOrganizationSupportOperationsLive mode="allocations" />;
    notFound();
  }

  if (portal === "corporate-buyer") {
    if (locale === "corporate-products") return <CorporateProductsLive />;
    if (locale === "product-detail") return <CorporateProductDetailLive id={parseRequiredUuidQuery(query.id) ?? ""} />;
    if (locale === "dashboard") return <CorporatePurchaseRequestsLive dashboard />;
    if (locale === "purchase-requests") return <CorporatePurchaseRequestsLive />;
    if (locale === "new-purchase-request") {
      return <CorporateNewPurchaseRequestLive selection={parsePurchaseRequestProductQuery(query.products)} />;
    }
    if (locale === "purchase-request-detail") return <CorporatePurchaseRequestDetailLive id={parseRequiredUuidQuery(query.id) ?? ""} />;
    notFound();
  }

  if (portal !== "partner" || !partnerLocales.includes(locale as PartnerLocale)) notFound();

  const partnerLocale = locale as PartnerLocale;
  const messages = getPartnerMessages(partnerLocale);

  return (
    <PortalShell
      portal="partner"
      locale={partnerLocale}
      title={messages.title}
      description={messages.description}
      direction={directionForLocale(partnerLocale)}
    />
  );
}
