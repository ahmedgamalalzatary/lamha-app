'use client';

import { type AdminGameSettings, GAME, GAME_STAMPS_RANGE, type GamePrize, type GamePrizeKind, type GameSettings, gameSettingsProblem } from '@tawsela/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, ErrorLine, IconButton, LoadState, SelectField, Switch, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useCan } from '@/features/auth/permissions';
import { useGameSettings, useSaveGameSettings } from '../api/game';

const KINDS: { value: GamePrizeKind; label: string }[] = [
  { value: 'points', label: 'نقاط' },
  { value: 'wallet', label: 'فلوس في المحفظة (ج.م)' },
];

/** A prize as typed: numbers stay text until saved, so a half-typed field isn't forced to a number. */
type PrizeDraft = { kind: GamePrizeKind; amount: string; weight: string };
const toDraft = (p: GamePrize): PrizeDraft => ({ kind: p.kind, amount: String(p.amount), weight: String(p.weight) });
const fromDraft = (p: PrizeDraft): GamePrize => ({ kind: p.kind, amount: Number(p.amount), weight: Number(p.weight) });
const samePrizes = (a: GamePrize[], b: GamePrize[]) => JSON.stringify(a) === JSON.stringify(b);

/** الإعدادات › وصّلها: the switch, the stamps for the bag, the order rule, the prizes and this week. */
export function GameSettingsPage() {
  const settings = useGameSettings();
  // Only with nothing to show: a failed minute's refresh keeps the form, and the admin's unsaved changes.
  if (!settings.data) {
    return <LoadState error={settings.isError ? errorMessage(settings.error) : undefined} onRetry={() => void settings.refetch()} />;
  }
  return <SettingsForm current={settings.data} />;
}

function SettingsForm({ current }: { current: AdminGameSettings }) {
  const can = useCan();
  const editable = can('game.settings');
  const save = useSaveGameSettings();
  // Null until the admin changes it: an untouched field follows the minute's refresh, and only
  // changed fields are sent.
  const [enabledDraft, setEnabled] = useState<boolean | null>(null);
  const [stampsDraft, setStamps] = useState<string | null>(null);
  const [orderDraft, setOrder] = useState<boolean | null>(null);
  const [prizesDraft, setPrizes] = useState<PrizeDraft[] | null>(null);
  const enabled = enabledDraft ?? current.enabled;
  const stamps = stampsDraft ?? String(current.stampsNeeded);
  const needsOrder = orderDraft ?? current.needsOrder;
  const prizes = prizesDraft ?? current.prizes.map(toDraft);
  const [saved, setSaved] = useState(false);
  const edits = useRef(0);
  const touch = () => {
    edits.current++;
    setSaved(false);
  };
  const editPrize = (i: number, change: Partial<PrizeDraft>) => {
    touch();
    setPrizes(prizes.map((p, k) => (k === i ? { ...p, ...change } : p)));
  };

  const typed = prizes.map(fromDraft);
  const change: Partial<GameSettings> = {
    ...(enabledDraft !== null && enabledDraft !== current.enabled ? { enabled: enabledDraft } : {}),
    ...(stampsDraft !== null && Number(stampsDraft) !== current.stampsNeeded ? { stampsNeeded: Number(stampsDraft) } : {}),
    ...(orderDraft !== null && orderDraft !== current.needsOrder ? { needsOrder: orderDraft } : {}),
    ...(prizesDraft !== null && !samePrizes(typed, current.prizes) ? { prizes: typed } : {}),
  };
  const blank = stamps === '' || prizes.some((p) => p.amount === '' || p.weight === '');
  const problem = gameSettingsProblem(change);
  const ready = editable && !blank && Object.keys(change).length > 0 && problem === null;
  const totalWeight = typed.reduce((sum, p) => sum + (p.weight > 0 ? p.weight : 0), 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">وصّلها</h1>
        <p className="text-sm text-tw-ink-2">
          لعبة يومية في التطبيق: العميل يرسم طريق المندوب من المحل، على المحطات بالترتيب، لحد باب العميل. كل يوم يحلّه ياخد ختم، ولما يكمّل الأختام في الأسبوع (السبت للجمعة) يفتح كيس
          مفاجأة فيه جايزة من اللي هنا. كيس واحد في الأسبوع.
        </p>
      </div>

      <section className="flex flex-col gap-3 rounded-2xl border border-tw-line p-5">
        <h2 className="text-lg font-bold">الأسبوع ده</h2>
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="عملاء لعبوا" value={current.week.players} />
          <Stat label="أختام" value={current.week.stamps} />
          <Stat label="أكياس اتفتحت" value={current.week.bags} />
          <Stat label="نقاط اتصرفت" value={current.week.points} />
          <Stat label="ج.م في المحافظ" value={current.week.wallet} />
        </div>
        <p className="text-xs text-tw-ink-2">من السبت {current.week.start}، بتوقيت القاهرة.</p>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-5">
        <h2 className="text-lg font-bold">الإعدادات</h2>
        <Switch
          label="اللعبة ظاهرة للعملاء"
          checked={enabled}
          disabled={!editable}
          onChange={(on) => {
            touch();
            setEnabled(on);
          }}
        />
        <div className="max-w-xs">
          <TextField
            label="عدد الأختام لفتح الكيس"
            type="number"
            min={GAME_STAMPS_RANGE.min}
            max={GAME_STAMPS_RANGE.max}
            step={1}
            disabled={!editable}
            value={stamps}
            onChange={(e) => {
              touch();
              setStamps(e.target.value);
            }}
          />
        </div>
        <p className="text-xs text-tw-ink-2">
          من {GAME_STAMPS_RANGE.min} إلى {GAME_STAMPS_RANGE.max}. الأسبوع ٧ أيام، واليوم اللي يفوت ما يتلعبش بعدين.
        </p>
        <Switch
          label="الكيس يحتاج طلب اتوصّل في نفس الأسبوع"
          checked={needsOrder}
          disabled={!editable}
          onChange={(on) => {
            touch();
            setOrder(on);
          }}
        />
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-5">
        <div>
          <h2 className="text-lg font-bold">جوايز الكيس</h2>
          <p className="text-xs text-tw-ink-2">
            الكيس بيدّي جايزة واحدة. الفرصة رقم من 1 لـ {GAME.weightMax}: كل ما يكبر الجايزة تطلع أكتر. النقاط بتروح نقاطي، والفلوس بتروح المحفظة فلوس عادية.
          </p>
        </div>
        <ul className="flex flex-col gap-3">
          {prizes.map((p, i) => {
            const weight = Number(p.weight);
            const chance = totalWeight > 0 && weight > 0 ? Math.round((weight / totalWeight) * 100) : 0;
            return (
              <li key={i} className="grid items-end gap-3 rounded-xl bg-tw-surface p-3 sm:grid-cols-[1.4fr_1fr_1fr_auto_auto]">
                <SelectField label="النوع" value={p.kind} options={KINDS} disabled={!editable} onChange={(kind) => editPrize(i, { kind })} />
                <TextField
                  label={p.kind === 'points' ? 'عدد النقاط' : 'المبلغ (ج.م)'}
                  type="number"
                  min={1}
                  max={p.kind === 'points' ? GAME.pointsMax : GAME.walletMax}
                  step={1}
                  disabled={!editable}
                  value={p.amount}
                  onChange={(e) => editPrize(i, { amount: e.target.value })}
                />
                <TextField
                  label="الفرصة"
                  type="number"
                  min={1}
                  max={GAME.weightMax}
                  step={1}
                  disabled={!editable}
                  value={p.weight}
                  onChange={(e) => editPrize(i, { weight: e.target.value })}
                />
                <p className="pb-3 text-sm text-tw-ink-2">{chance}٪</p>
                {editable ? (
                  <IconButton
                    label="شيل الجايزة"
                    disabled={prizes.length <= 1}
                    onClick={() => {
                      touch();
                      setPrizes(prizes.filter((_, k) => k !== i));
                    }}
                  >
                    <Trash2 size={18} />
                  </IconButton>
                ) : null}
              </li>
            );
          })}
        </ul>
        {editable && prizes.length < GAME.prizesMax ? (
          <div>
            <Button
              tone="soft"
              onClick={() => {
                touch();
                setPrizes([...prizes, { kind: 'points', amount: '', weight: '1' }]);
              }}
            >
              <Plus size={18} />
              إضافة جايزة
            </Button>
          </div>
        ) : null}
        <p className="text-xs text-tw-ink-2">
          النقاط من 1 لـ {GAME.pointsMax.toLocaleString('en-US')}، والفلوس من 1 لـ {GAME.walletMax} ج.م. التغيير بيتطبق على الأكياس اللي تتفتح بعده.
        </p>
        {problem === 'prizes' && !blank ? <ErrorLine>في جايزة قيمتها أو فرصتها برّه الحدود.</ErrorLine> : null}
      </section>

      {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      {editable ? (
        <div className="flex items-center gap-4">
          <Button
            disabled={!ready}
            loading={save.isPending}
            className="min-w-40"
            onClick={() => {
              const sent = edits.current;
              save.mutate(change, {
                onSuccess: () => {
                  if (edits.current !== sent) return;
                  setSaved(true);
                  setEnabled(null);
                  setStamps(null);
                  setOrder(null);
                  setPrizes(null);
                },
              });
            }}
          >
            حفظ
          </Button>
          {saved ? (
            <p role="status" className="text-sm font-semibold text-tw-ok">
              تم حفظ التغييرات
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-tw-surface p-4">
      <p className="text-sm text-tw-ink-2">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}
