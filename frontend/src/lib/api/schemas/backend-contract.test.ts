import { pushSchema } from "@/lib/api/schemas/push/push";
import { weeklyEmailSettingsSchema } from "@/lib/api/schemas/push/weekly-email";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { PRICE_FORM } from "@/lib/cijene-api/price-api/kept-address";
import type { z } from "zod";

import {
  acquisitionChannelSchema,
  basketItemRequestSchema,
  basketLineSchema,
  basketPlanRequestSchema,
  basketPlanSchema,
  basketSplitSchema,
  basketStopSchema,
  basketStoreSchema,
  adminPhotoQueueItemSchema,
  adminPhotoQueuePageSchema,
  adminProductImageSchema,
  adminProductPhotosSchema,
  bellSchema,
  expiringCardSchema,
  bulkFavoriteStoreRequestSchema,
  contributorPhotoCountSchema,
  bulkPinnedPlaceRequestSchema,
  bulkPinnedStoreRequestSchema,
  cardPhotoDtoSchema,
  categoriesSchema,
  categoryAisleSchema,
  categoryProductsSchema,
  categoryTypeSchema,
  aisleFirstProductsSchema,
  askedProductSchema,
  firstProductsSchema,
  productsSchema,
  productTaxonomySchema,
  chainCoverageSchema,
  chainHistorySchema,
  chainPriceSchema,
  chainsSchema,
  freshnessSchema,
  chainSummarySchema,
  historyPointSchema,
  moneySchema,
  offerSchema,
  offerStoreSchema,
  offersSchema,
  storesAtPriceSchema,
  storesByPriceSchema,
  nearbyOffersRequestSchema,
  priceRangesRequestSchema,
  priceRangesSchema,
  productPriceRangeSchema,
  directoryStoreDtoSchema,
  storeDirectoryDtoSchema,
  storeHoursRowsDtoSchema,
  storeHoursRowDtoSchema,
  hoursOverlayDtoSchema,
  datedRangesWireSchema,
  timeRangeWireSchema,
  priceHistorySchema,
  priceMetaSchema,
  priceProductSchema,
  searchAisleFacetSchema,
  searchBrandFacetSchema,
  searchFacetsSchema,
  searchTypeFacetSchema,
  searchHitSchema,
  searchResultSchema,
  searchVersionSchema,
  productHistorySchema,
  contactMessageDtoSchema,
  contactMessageRequestSchema,
  digitalCardDtoSchema,
  digitalCardRequestSchema,
  digitalCardsConfigSchema,
  favoriteStoreDtoSchema,
  listedEansResponseSchema,
  pageInfoSchema,
  photoQueueFilterSchema,
  pinnedPlaceDtoSchema,
  pinnedStoreDtoSchema,
  priceDropSchema,
  productImageCropSchema,
  productImageSchema,
  productImageSourceSchema,
  productImagesResponseSchema,
  productImageStatusSchema,
  productThumbnailsResponseSchema,
  seenRequestSchema,
  shownNewsSchema,
  shopPriceSchema,
  shoppingListCopyRequestSchema,
  shoppingListDtoSchema,
  shoppingListItemDtoSchema,
  shoppingListItemPatchRequestSchema,
  shoppingListItemRequestSchema,
  shoppingListPatchRequestSchema,
  shoppingListRequestSchema,
  storeNameSuggestionDtoSchema,
  userDtoSchema,
  userLimitSchema,
  userRequestSchema,
  watchedPriceSchema,
  watchlistItemDtoSchema,
  watchlistItemRequestSchema,
} from "@/lib/api/schemas";
import {
  describeZodSchema,
  findDrift,
  readApiContract,
} from "@/test/backend/api-contract";

const contract = readApiContract();

const MIRRORED_DTOS: Record<string, z.ZodType> = {
  BasketItemRequest: basketItemRequestSchema,
  BasketLineDto: basketLineSchema,
  BasketPlanDto: basketPlanSchema,
  BasketPlanRequest: basketPlanRequestSchema,
  BasketSplitDto: basketSplitSchema,
  BasketStopDto: basketStopSchema,
  BasketStoreDto: basketStoreSchema,
  AdminImageDto: adminProductImageSchema,
  AdminProductDto: adminProductPhotosSchema,
  AdminQueueItemDto: adminPhotoQueueItemSchema,
  AdminQueuePageDto: adminPhotoQueuePageSchema,
  BellDto: bellSchema,
  BulkFavoriteStoreRequest: bulkFavoriteStoreRequestSchema,
  ContributorPhotoCountDto: contributorPhotoCountSchema,
  BulkPinnedPlaceRequest: bulkPinnedPlaceRequestSchema,
  BulkPinnedStoreRequest: bulkPinnedStoreRequestSchema,
  CardPhotoDto: cardPhotoDtoSchema,
  ChainPriceDto: chainPriceSchema,
  ChainSummaryDto: chainSummarySchema,
  ChainsDto: chainsSchema,
  ChainFreshnessDto: freshnessSchema.shape.chains.element,
  FreshnessDto: freshnessSchema,
  CategoriesDto: categoriesSchema,
  CategoryAisleDto: categoryAisleSchema,
  CategoryProductsDto: categoryProductsSchema,
  CategoryTypeDto: categoryTypeSchema,
  ProductTaxonomyDto: productTaxonomySchema,
  ContactMessageDto: contactMessageDtoSchema,
  ContactMessageRequest: contactMessageRequestSchema,
  CropDto: productImageCropSchema,
  DigitalCardDto: digitalCardDtoSchema,
  DigitalCardRequest: digitalCardRequestSchema,
  DigitalCardsConfigDto: digitalCardsConfigSchema,
  FavoriteStoreDto: favoriteStoreDtoSchema,
  ListedEansDto: listedEansResponseSchema,
  ChainCoverageDto: chainCoverageSchema,
  ChainHistoryDto: chainHistorySchema,
  HistoryPointDto: historyPointSchema,
  MoneyDto: moneySchema,
  OfferDto: offerSchema,
  OfferStoreDto: offerStoreSchema,
  OffersDto: offersSchema,
  AskedProductDto: askedProductSchema,
  ProductsDto: productsSchema,
  AisleFirstProductsDto: aisleFirstProductsSchema,
  FirstProductsDto: firstProductsSchema,
  StoresAtPriceDto: storesAtPriceSchema,
  StoresByPriceDto: storesByPriceSchema,
  NearbyOffersRequest: nearbyOffersRequestSchema,
  PriceRangeDto: productPriceRangeSchema,
  PriceRangesDto: priceRangesSchema,
  PriceRangesRequest: priceRangesRequestSchema,
  DirectoryStoreDto: directoryStoreDtoSchema,
  StoreDirectoryDto: storeDirectoryDtoSchema,
  StoreHoursRowsDto: storeHoursRowsDtoSchema,
  StoreHoursRowDto: storeHoursRowDtoSchema,
  HoursOverlayDto: hoursOverlayDtoSchema,
  DatedRangesDto: datedRangesWireSchema,
  TimeRangeDto: timeRangeWireSchema,
  ExpiringCardDto: expiringCardSchema,
  PriceDropDto: priceDropSchema,
  PriceHistoryDto: priceHistorySchema,
  PriceMetaDto: priceMetaSchema,
  PriceProductDto: priceProductSchema,
  SearchAisleFacetDto: searchAisleFacetSchema,
  SearchBrandFacetDto: searchBrandFacetSchema,
  SearchFacetsDto: searchFacetsSchema,
  SearchTypeFacetDto: searchTypeFacetSchema,
  SearchHitDto: searchHitSchema,
  SearchResultDto: searchResultSchema,
  SearchVersionDto: searchVersionSchema,
  ProductHistoryDto: productHistorySchema,
  PageInfoDto: pageInfoSchema,
  PinnedPlaceDto: pinnedPlaceDtoSchema,
  PinnedStoreDto: pinnedStoreDtoSchema,
  ProductImageDto: productImageSchema,
  EmailDto: weeklyEmailSettingsSchema,
  PushDto: pushSchema,
  ProductImagesDto: productImagesResponseSchema,
  ProductThumbnailsDto: productThumbnailsResponseSchema,
  SeenRequest: seenRequestSchema,
  ShownNews: shownNewsSchema,
  ShopPriceDto: shopPriceSchema,
  ShoppingListCopyRequest: shoppingListCopyRequestSchema,
  ShoppingListDto: shoppingListDtoSchema,
  ShoppingListItemDto: shoppingListItemDtoSchema,
  ShoppingListItemPatchRequest: shoppingListItemPatchRequestSchema,
  ShoppingListItemRequest: shoppingListItemRequestSchema,
  ShoppingListPatchRequest: shoppingListPatchRequestSchema,
  ShoppingListRequest: shoppingListRequestSchema,
  StoreNameSuggestionDto: storeNameSuggestionDtoSchema,
  UserDto: userDtoSchema,
  UserRequest: userRequestSchema,
  WatchedPriceDto: watchedPriceSchema,
  WatchlistItemDto: watchlistItemDtoSchema,
  WatchlistItemRequest: watchlistItemRequestSchema,
};

// Sent as an inline object by the query functions, nested in a Bulk request above, or read only by the status page.
const DTOS_WITHOUT_A_ZOD_SCHEMA = [
  "CardArchiveRequest",
  "CardPinRequest",
  "CardUsedEntry",
  "ChoiceRequest",
  // compactStoreHoursResponse checks its nested shapes, which Java only passes on.
  "CompactStoreHoursDto",
  "CropRequest",
  "FavoriteStoreRequest",
  "ImageStatusRequest",
  "PinnedPlaceRequest",
  "PinnedStoreRequest",
  "EmailDayRequest",
  "EmailLinkRequest",
  "EmailLinkResponse",
  "EmailSwitchRequest",
  "PushHourRequest",
  "SetMainRequest",
  "SubscriptionRequest",
  "TurnOffRequest",
  "UpdateAccountTypeRequest",
];

const NO_BACKEND_VALUES = "zod enum, backend states no values";

// Each entry is a deliberate difference. One that stops differing fails the test, so none outlives its reason.
const ACCEPTED_DRIFT: Record<string, string> = {
  // Filled on the client from the session and the preferences endpoints.
  "UserDto.name": "only in the zod schema",
  "UserDto.pinnedStores": "only in the zod schema",
  "UserDto.pinnedPlaces": "only in the zod schema",
  // Typed ListAccess in Java, but resolvedLinkAccess() never answers OWNER.
  "ShoppingListDto.linkAccess":
    "backend [NONE,VIEW,SHOP,EDIT,OWNER], zod [NONE,VIEW,SHOP,EDIT]",
  // Read as false from a backend that is still the older one during a deploy.
  "SearchVersionDto.current (null)":
    "zod lets the key go missing, backend always sends it",
  // Rules, not shapes: the backend validates both with its own pattern or format.
  "UserRequest.onboardingOutcome": "zod union, not compared",
  "ContactMessageRequest.email": "zod union, not compared",
  // Plain strings in Java. MIRRORED_ENUMS and the request's regex hold the values to the backend.
  "CardPhotoDto.slot": NO_BACKEND_VALUES,
  "DigitalCardDto.cardType": NO_BACKEND_VALUES,
  "DigitalCardDto.codeType": NO_BACKEND_VALUES,
  "DigitalCardDto.photos[].slot": NO_BACKEND_VALUES,
  "ProductImageDto.source": NO_BACKEND_VALUES,
  "ProductImageDto.status": NO_BACKEND_VALUES,
  "ProductImagesDto.images[].source": NO_BACKEND_VALUES,
  "ProductImagesDto.images[].status": NO_BACKEND_VALUES,
  "AdminImageDto.source": NO_BACKEND_VALUES,
  "AdminImageDto.status": NO_BACKEND_VALUES,
  "AdminProductDto.images[].source": NO_BACKEND_VALUES,
  "AdminProductDto.images[].status": NO_BACKEND_VALUES,
};

const { shape: userDtoShape } = userDtoSchema;
const { shape: listShape } = shoppingListDtoSchema;

// The backend's values as the frontend sends them: the queue filter travels lowercase and parseFilter uppercases it.
const MIRRORED_ENUMS: Record<string, string[]> = {
  AccountType: enumValues(userDtoShape.accountType),
  AcquisitionChannel: enumValues(acquisitionChannelSchema),
  CardPhotoSlot: enumValues(cardPhotoDtoSchema.shape.slot),
  ImageSource: enumValues(productImageSourceSchema),
  ImageStatus: enumValues(productImageStatusSchema),
  LinkAccess: enumValues(shoppingListRequestSchema.shape.linkAccess),
  ListAccess: enumValues(listShape.myAccess),
  QueueFilter: enumValues(photoQueueFilterSchema).map((filter) =>
    filter.toUpperCase(),
  ),
  UserLimit: enumValues(userLimitSchema),
  WatchType: enumValues(watchlistItemDtoSchema.shape.watchType),
};

// Never in a response: photo reasons, audit actions, notification kinds, file visibility and search rules.
const BACKEND_ONLY_ENUMS = [
  "AdminAction",
  "HiddenReason",
  "SearchClaims",
  "SearchSort",
  "SynonymMode",
  "Visibility",
  "NotificationKind",
  "ChoiceChannel",
  "ChoiceSource",
  "ScreenSource",
  "LinkReason",
  "OffDatabase",
];

function enumValues(schema: z.ZodType): string[] {
  const described = describeZodSchema(schema);
  const values = described.enum ?? described.anyOf?.[0].enum;
  return (values ?? []) as string[];
}

describe("backend contract", () => {
  it("files every backend DTO as mirrored by zod or as having no schema", () => {
    expect(Object.keys(contract.schemas).sort()).toEqual(
      [...Object.keys(MIRRORED_DTOS), ...DTOS_WITHOUT_A_ZOD_SCHEMA].sort(),
    );
  });

  it("keeps every mirrored DTO's fields, types, nullability and enums equal to the backend's", () => {
    const drift = Object.assign(
      {},
      ...Object.entries(MIRRORED_DTOS).map(([name, schema]) =>
        findDrift(
          contract,
          name,
          contract.schemas[name],
          describeZodSchema(schema),
          name.endsWith("Request") ? "request" : "response",
        ),
      ),
    );

    expect(drift).toEqual(ACCEPTED_DRIFT);
  });

  it("asks for the form of price answers the backend sends", () => {
    const api = JSON.parse(
      readFileSync(
        new URL("../../../../../contracts/openapi-v1.json", import.meta.url),
        "utf8",
      ),
    ) as { info: { version: string } };

    expect(PRICE_FORM).toBe(api.info.version);
  });

  it("files every backend enum as mirrored by zod or as backend only", () => {
    expect(Object.keys(contract.enums).sort()).toEqual(
      [...Object.keys(MIRRORED_ENUMS), ...BACKEND_ONLY_ENUMS].sort(),
    );
  });

  it.each(Object.entries(MIRRORED_ENUMS))(
    "keeps %s equal to the backend's values",
    (name, values) => {
      expect([...values].sort()).toEqual(contract.enums[name]);
    },
  );
});
