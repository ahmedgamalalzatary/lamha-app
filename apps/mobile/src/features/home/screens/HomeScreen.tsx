import { useQueryClient } from '@tanstack/react-query';
import { type HomeBlock, homeBlockKey, type HomeScreen as HomeData } from '@tawsela/shared';
import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { BotButton } from '@/features/bot/components/BotButton';
import { GameCard } from '@/features/game/components/GameCard';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useCarts } from '@/features/cart/api/cart';
import { useHome } from '../api/home';
import { BannerCarousel, BannerRail } from '../components/Banners';
import { HomeCartBar } from '../components/HomeCartBar';
import { HomeHeader } from '../components/HomeHeader';
import { HomeStores } from '../components/HomeStores';
import { HomeSections } from '../components/HomeSections';
import { HomeTiles, HomeTilesSkeleton } from '../components/HomeTiles';
import { InviteCard } from '../components/InviteCard';
import { LiveOrderStrip } from '../components/LiveOrderStrip';
import { OfferTiles } from '../components/OfferTiles';
import { PopupAd } from '../components/PopupAd';
import { UseAndSave } from '../components/UseAndSave';
import { useInviteDismissed } from '../hooks/invite-dismissed';

/**
 * The customer's الرئيسية (contract §8.2, L1): the header with the address and search and the order on its
 * way stay on top; under them the blocks come in the admin's order (H2, `layout`): نقاطي and المحفظة, the
 * tiles, the banner carousel, the invite card, "العروض والكوبونات", each coloured store section and each rail.
 */
export function HomeScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const home = useHome();
  const [inviteDismissed, dismissInvite] = useInviteDismissed();
  const guest = useSession((s) => s.status === 'signedOut');
  const cartBar = home.data?.layout.some((b) => b.kind === 'cartbar') ?? false;
  const carts = useCarts().data?.carts.length ?? 0;
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  // "كل المطاعم" (H5) loads its own list: a pull brings it up to date with the rest of home.
  const refresh = () => {
    setRefreshing(true);
    void Promise.all([home.refetch(), client.refetchQueries({ queryKey: ['stores'], type: 'active' })]).finally(() => setRefreshing(false));
  };

  return (
    <View style={styles.screen}>
      <HomeHeader />
      <ScrollView
        testID="home-scroll"
        contentContainerStyle={[styles.content, cartBar && carts > 0 ? styles.underBoth : styles.underButton]}
        refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={refresh} tintColor={colors.primaryIcon} />}
      >
        {home.isPending ? (
          <HomeTilesSkeleton />
        ) : home.isError ? (
          <View style={styles.errorBox}>
            <AppText color={colors.dangerText}>{errorMessage(home.error)}</AppText>
            <Button label={t('common.retry')} variant="secondary" onPress={() => void home.refetch()} />
          </View>
        ) : (
          <>
            <LiveOrderStrip />
            {home.data.layout.map((block) => {
              const drawn = drawBlock(block, home.data, { guest, showInvite: inviteDismissed === false, dismissInvite });
              // وصّلها (item 3) sits under the invite card, or under the tiles when the admin hid that card.
              const game = block.kind === (home.data.layout.some((b) => b.kind === 'invite') ? 'invite' : 'tiles') ? <GameCard key="game" /> : null;
              return [
                drawn ? (
                  <View key={homeBlockKey(block)} testID={`home-block-${homeBlockKey(block)}`}>
                    {drawn}
                  </View>
                ) : null,
                game,
              ];
            })}
          </>
        )}
      </ScrollView>
      {cartBar ? <HomeCartBar /> : null}
      <BotButton overCartBar={cartBar && carts > 0} />
      {/* الإعلانات المنبثقة [Owner, 2026-12-20]: over the home once it has loaded. */}
      {home.isSuccess ? <PopupAd /> : null}
    </View>
  );
}

/** One block of home (H2), or null when this customer has nothing to see in it. */
function drawBlock(block: HomeBlock, home: HomeData, ctx: { guest: boolean; showInvite: boolean; dismissInvite: () => void }): ReactNode {
  switch (block.kind) {
    // A guest (L8 #17) has no points, wallet or invite code yet.
    case 'points':
      return ctx.guest ? null : <UseAndSave title={home.texts.pointsTitle} />;
    case 'tiles':
      return <HomeTiles tiles={home.tiles} />;
    case 'carousel':
      return <BannerCarousel banners={home.banners.filter((b) => b.place === 'carousel')} title={home.texts.carouselTitle} />;
    case 'invite':
      return ctx.showInvite && !ctx.guest ? <InviteCard rewards={home.invite} onClose={ctx.dismissInvite} /> : null;
    case 'offers':
      return <OfferTiles texts={home.texts} />;
    case 'stores':
      return <HomeStores />;
    // Floats over the screen's bottom (HomeScreen draws it); not a block in the scroll.
    case 'cartbar':
      return null;
    case 'section': {
      const section = home.sections.find((s) => s.id === block.id);
      return section ? <HomeSections sections={[section]} /> : null;
    }
    case 'rail': {
      const banner = home.banners.find((b) => b.place === 'rail' && b.id === block.id);
      return banner ? <BannerRail banner={banner} /> : null;
    }
  }
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  errorBox: { padding: spacing.lg, gap: spacing.md },
  /** Room under the last block for مساعد وصّل's button (E3), and the floating cart bar (H5) under it. */
  underButton: { paddingBottom: spacing.xxl + 64 },
  underBoth: { paddingBottom: spacing.xxl + 76 + 64 },
}));
