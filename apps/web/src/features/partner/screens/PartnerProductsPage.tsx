'use client';

import { errorMessage } from '@/core/api/error-message';
import { UploadPath } from '@/core/api/uploads';
import { LoadState } from '@/components/ui';
import { MenuPathsProvider, PARTNER_MENU } from '../../catalog/api/catalog';
import { Categories, Products } from '../../products/screens/StoreProductsPage';
import { usePartnerStore } from '../api/partner';

/**
 * /partner/products (contract §11.1 المنتجات): the admin's menu screens for the partner's own store,
 * through /v1/partner: categories, products, prices, photos (uploaded to /v1/partner/uploads, D18) and the
 * متاح switch. No store picker.
 */
export function PartnerProductsPage() {
  const store = usePartnerStore();
  if (store.isPending || store.isError) {
    return <LoadState error={store.isError ? errorMessage(store.error) : undefined} onRetry={() => void store.refetch()} />;
  }
  return (
    <MenuPathsProvider value={PARTNER_MENU}>
      <UploadPath.Provider value="/partner/uploads">
        <div className="flex flex-col gap-6">
          <h1 className="text-2xl font-bold">المنتجات</h1>
          <div className="grid items-start gap-6 lg:grid-cols-[21rem_1fr] [&>*]:min-w-0">
            <Categories storeId={store.data.id} />
            <Products storeId={store.data.id} />
          </div>
        </div>
      </UploadPath.Provider>
    </MenuPathsProvider>
  );
}
