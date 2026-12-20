import { Controller, Get, Headers, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { APP_VERSION_HEADERS, type AppPopup, type CatalogStore, type Cuisine, type HomeScreen, type Product, readAppBuild, type SearchResult, type SearchSuggestion, type StorePage } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { GuestAllowed } from '../../common/decorators/public.decorator.js';
import { PopupsService } from '../popups/popups.service.js';
import { CatalogService } from './catalog.service.js';
import { CatalogStoresQuery, HomeQuery, SearchQuery, StorePageQuery } from './dto/catalog.dto.js';
import { OffersQueryDto } from '../offers/dto/offers.dto.js';

/** Router for `/v1/catalog`: what the apps read. Any account, or a guest with no token (L8 #17). */
@GuestAllowed()
@ApiTags('catalog')
@ApiBearerAuth()
@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly popups: PopupsService,
  ) {}

  /** H6: with `addressId` or `zoneId`, the blocks of that zone. */
  @Get('home')
  home(@CurrentUser() me: AuthUser | undefined, @Query() query: HomeQuery, @Headers(APP_VERSION_HEADERS.build) build?: string): Promise<HomeScreen> {
    // The rails' shape depends on the app build (load test v5, problem 4).
    return this.catalog.home(me?.id, query, readAppBuild(build) ?? undefined);
  }

  /** الإعلانات المنبثقة [Owner, 2026-12-20]: the pop-ups running now for the customer's zone, newest first. The app picks one by its frequency. */
  @Get('popups')
  async livePopups(@CurrentUser() me: AuthUser | undefined, @Query() query: HomeQuery): Promise<AppPopup[]> {
    return this.popups.live(await this.catalog.zoneFor(me?.id, query));
  }

  /** A product opened from a rail's short card, with its choices (load test v5, problem 4). */
  @Get('products/:id')
  product(@Param('id', ParseIntPipe) id: number): Promise<Product> {
    return this.catalog.product(id);
  }

  @Get('cuisines')
  cuisines(): Promise<Cuisine[]> {
    return this.catalog.cuisines();
  }

  /** With `addressId`, only the stores of that address's zone (404 when it is not the customer's). */
  @Get('stores')
  stores(@CurrentUser() me: AuthUser | undefined, @Query() query: CatalogStoresQuery): Promise<CatalogStore[]> {
    return this.catalog.stores(me?.id, query);
  }

  /** The offers screen's tab (خصومات · كوبونات · عروض التوصيل) and sub-tab (§8.10). */
  @Get('offers')
  offers(@CurrentUser() me: AuthUser | undefined, @Query() query: OffersQueryDto): Promise<CatalogStore[]> {
    return this.catalog.offerStores(me?.id, query);
  }

  @Get('search')
  search(@CurrentUser() me: AuthUser | undefined, @Query() query: SearchQuery): Promise<SearchResult[]> {
    return this.catalog.search(me?.id, query.q, query.scope, query);
  }

  /** "الفيوم بتطلب إيه النهارده" (L1 #4). */
  @Get('search/trending')
  trending(): Promise<string[]> {
    return this.catalog.trending();
  }

  @Get('search/suggestions')
  suggestions(@CurrentUser() me: AuthUser | undefined, @Query() query: SearchQuery): Promise<SearchSuggestion[]> {
    return this.catalog.suggestions(me?.id, query.q, query.scope, query);
  }

  /** With `addressId`, the delivery fee is the one to that address (404 when it is not the customer's). */
  @Get('stores/:id')
  store(@CurrentUser() me: AuthUser | undefined, @Param('id', ParseIntPipe) id: number, @Query() query: StorePageQuery): Promise<StorePage> {
    return this.catalog.store(id, me?.id, query.addressId);
  }
}
