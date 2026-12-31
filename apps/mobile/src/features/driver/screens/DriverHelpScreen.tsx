import { type Href, router } from 'expo-router';
import {
  ArrowLeftRight,
  CalendarClock,
  ChevronLeft,
  CloudRain,
  Coffee,
  Headset,
  HelpCircle,
  Lightbulb,
  type LucideIcon,
  Search,
  ShieldPlus,
  ShoppingBag,
  Siren,
  Smartphone,
  TriangleAlert,
} from 'lucide-react-native';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { PressableScale } from '@/components/PressableScale';
import { TopBar } from '@/components/TopBar';
import { type TranslationKey, useT, useTextStart } from '@/core/i18n';
import { fonts, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { ComplaintTypeMenu } from '@/features/support/components/SupportRows';
import { useDriverOrders } from '../api/driver';

/** Egypt's ambulance. */
const AMBULANCE = 'tel:123';

interface Topic {
  key: 'accident' | 'ambulance' | 'order' | 'transfer' | 'other' | 'app' | 'shifts' | 'break' | 'weather';
  icon: LucideIcon;
  /** An emergency: red, and first. */
  urgent?: boolean;
  /** About the order he carries: it goes with the message. */
  aboutOrder?: boolean;
}

/** The owner's picture (2026-12-31), in its order. */
const TOPICS: Topic[] = [
  { key: 'accident', icon: ShieldPlus, urgent: true },
  { key: 'ambulance', icon: Siren, urgent: true },
  { key: 'order', icon: ShoppingBag, aboutOrder: true },
  { key: 'transfer', icon: ArrowLeftRight, aboutOrder: true },
  { key: 'other', icon: HelpCircle },
  { key: 'app', icon: Smartphone },
  { key: 'shifts', icon: CalendarClock },
  { key: 'break', icon: Coffee },
  { key: 'weather', icon: CloudRain },
];

/** Letters people write in more than one way read the same: "اسعاف" finds "الإسعاف". */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .trim();

/**
 * مركز المساعدة of the delivery man (owner, 2026-12-31): a search and the topics. Each opens the live chat
 * with its words ready to finish and send, on the order he carries when it is about one; الإسعاف calls 123.
 * Under them what his حسابي had before: the chat itself, تقديم مقترح and تقديم شكوى.
 */
export function DriverHelpScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textAlign = useTextStart();
  const orders = useDriverOrders();
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const words = plain(text);
  const shown = TOPICS.filter(({ key }) => plain(`${t(`driverHelp.${key}`)} ${t(`driverHelp.${key}.words`)}`).includes(words));

  const chat = () => router.push('/support-chat');
  const open = ({ key, aboutOrder }: Topic) => {
    if (key === 'ambulance') return void Linking.openURL(AMBULANCE);
    // With more than one he says which himself.
    const order = aboutOrder && orders.data?.length === 1 ? orders.data[0] : undefined;
    router.push({ pathname: '/support-chat', params: { text: t(`driverHelp.${key}.message`), ...(order ? { orderId: String(order.id), code: order.code } : {}) } } as Href);
  };
  const ticket = (type: 'complaint' | 'suggestion') => router.push({ pathname: '/driver-support/[type]', params: { type } });
  const go = (to: () => void) => {
    setMenu(false);
    to();
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t('driverHelp.title')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText weight="bold" size={26} color={colors.primaryText} style={styles.ask}>
          {t('driverHelp.ask')}
        </AppText>
        <View style={styles.search}>
          <Search size={20} color={colors.ink3} />
          <TextInput
            value={text}
            onChangeText={setText}
            accessibilityLabel={t('driverHelp.search')}
            placeholder={t('driverHelp.searchHint')}
            placeholderTextColor={colors.ink3}
            maxLength={60}
            returnKeyType="search"
            style={[styles.input, { textAlign }]}
          />
        </View>
        {shown.map((topic) => (
          <Row key={topic.key} icon={topic.icon} label={`driverHelp.${topic.key}`} urgent={topic.urgent} onPress={() => open(topic)} />
        ))}
        {shown.length === 0 ? (
          <AppText color={colors.ink2} style={styles.none}>
            {t('driverHelp.none')}
          </AppText>
        ) : null}

        <AppText weight="semibold" size={14} color={colors.ink3} style={styles.group}>
          {t('driverHelp.contact')}
        </AppText>
        <Row icon={Headset} label="driver.supportChat" onPress={chat} />
        <Row icon={Lightbulb} label="support.suggest" onPress={() => ticket('suggestion')} />
        <Row icon={TriangleAlert} label="support.complain" onPress={() => setMenu(true)} />
      </ScrollView>
      <ComplaintTypeMenu
        visible={menu}
        onClose={() => setMenu(false)}
        onPastOrder={() => go(() => router.push('/driver-history'))}
        onGeneral={() => go(() => ticket('complaint'))}
      />
    </SafeAreaView>
  );
}

function Row({ icon: Icon, label, urgent, onPress }: { icon: LucideIcon; label: TranslationKey; urgent?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={t(label)} onPress={onPress} scaleTo={0.98} style={styles.row}>
      <Icon size={24} color={urgent ? colors.dangerText : colors.ink2} />
      <AppText weight="semibold" size={16} color={urgent ? colors.dangerText : colors.ink} style={styles.grow}>
        {t(label)}
      </AppText>
      <DirectionalIcon icon={ChevronLeft} size={20} color={colors.primaryIcon} />
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl },
  ask: { marginTop: spacing.sm, marginBottom: spacing.lg },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 52, paddingHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.paper },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.lg + 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  grow: { flex: 1 },
  none: { textAlign: 'center', paddingVertical: spacing.xxl },
  group: { marginTop: spacing.xl, marginBottom: spacing.xs },
}));
