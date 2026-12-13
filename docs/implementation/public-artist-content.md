# Public artist content, first delivery

The public artist identity is separate from customer profiles, phone numbers, role grants and growth/finance records. Public DTOs contain artistId, displayName, biography, craft and city only. Product cards use the existing public catalog projection and image endpoint.

## Author API

Artist-role sessions can read/update their own `GET/PUT /api/v1/artist/public-profile`, explicitly publish/unpublish it with `POST /public-profile/publication`, list their own `GET /api/v1/artist/stories`, and create/update a UUID story with `PUT /api/v1/artist/stories/:id`. Creation expects revision zero. `POST /api/v1/artist/stories/:id/publication` explicitly changes visibility. Publication commands contain version and a boolean published value. Text commands cannot change owner or publication state. All edits revert visibility to draft and advance the version. Each artist is limited to 100 stories.

## Public API

`GET /api/v1/catalog/artists`, `/artists/:id`, `/artists/:id/products`, `/artists/:id/stories`, `/stories`, `/stories/:id` expose only published content. Lists accept page (1–1000) and pageSize (1–20). An unpublished artist profile hides its store and all stories. Product publication and archival controls remain authoritative. Reads do not forward browser credentials through the BFF.

## Web

Home artist/story discovery, customer artist store, artist story list and story viewer read these APIs. Invalid IDs, hidden resources, empty collections, failures and pagination have explicit states; preview/sample content is never used as API fallback. Text is rendered as React text, preserving paragraphs without executing HTML.

The initial public-content API delivery supports text narratives. Native artist text authoring and story-image management are connected in later implementation slices; story-video authoring, following and related-product linking remain subsequent work. Public pages therefore do not invent portrait media, verified badges, follower counts or experience claims. Payment remains deferred.

## Native authoring identifier issuance

Authenticated Artist-only GET /api/v1/artist/stories/new-id returns {id} with a server-generated UUIDv4, Cache-Control: no-store. It does not create a story, reserve capacity, change profile or grant permission. The existing PUT /stories/:id with version zero remains the authoritative creation command with ownership and 100-story quota enforcement. Native clients can persist the issued ID before dispatch and reconcile through GET /stories; repeating the same ID/version cannot create a second story. No new business rule or change to publication eligibility.

## Native story image management

The existing Artist-only POST/DELETE /api/v1/artist/stories/:id/image and owner-read GET /api/v1/artist/stories/:id/images/:imageId are connected to the native story editor. Image upload accepts the existing JPEG/PNG/WebP normalization contract and 5 MiB input cap; storage is private, immutable, normalized WebP. Read URLs use the existing five-minute signed lease. Replacing or detaching an image is version-bound and makes the story a draft; publication is never automatic. Detach removes only the active reference and preserves media history. Public image reads still require both story and artist storefront to be published. Native media writes verify owner/revision, validate the response and independently read back the story. No new backend contract or publication policy was introduced. Video authoring and related-product selection remain subsequent work.
