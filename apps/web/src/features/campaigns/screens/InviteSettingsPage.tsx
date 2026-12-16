'use client';

import {
  INVITE_TEXT_LIMIT,
  type InviteRewardForm,
  type InviteRewardKind,
  type InviteSettings,
  type InviteTexts,
  type InviteTiming,
  inviteSettingsProblem,
} from '@tawsela/shared';
import { Gift, UserPlus, UserRound } from 'lucide-react';
import { type ReactNode, useId, useRef, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, ErrorLine, LoadState, Switch, TextField } from '@/components/ui';
import { useInviteSettings, useSaveInviteSettings } from '../api/invites';

type NumberKey = 'reward' | 'rewardPerOrder' | 'rewardDays' | 'friendReward' | 'friendDays' | 'firstOrderDays' | 'monthlyCap' | 'rewardPercent' | 'friendMinOrder' | 'rewardMinOrder';
const NUMBER_KEYS: NumberKey[] = ['reward', 'rewardPerOrder', 'rewardDays', 'friendReward', 'friendDays', 'firstOrderDays', 'monthlyCap', 'rewardPercent', 'friendMinOrder', 'rewardMinOrder'];
const DAY_KEYS: NumberKey[] = ['rewardDays', 'friendDays', 'firstOrderDays'];

/** The image's three choices (item 18); Tawsilty's is the recommended one. */
const TIMINGS: { value: InviteTiming; title: string; friend: string; inviter: string; note: string; recommended?: boolean }[] = [
  {
    value: 'both_signup',
    title: 'الاتنين فور التسجيل',
    friend: 'فور التسجيل',
    inviter: 'فور تسجيل صديقه',
    note: 'الأسرع، لكن صاحب الرمز ياخد مكافأته حتى لو صديقه ما طلبش أبدًا.',
  },
  {
    value: 'friend_signup_inviter_first',
    title: 'الصديق فورًا، وصاحب الرمز بعد أول طلب',
    friend: 'فور التسجيل',
    inviter: 'بعد أول طلب لصديقه',
    note: 'الصديق يتشجع على التسجيل، وصاحب الرمز ما ياخدش إلا لما صديقه يطلب فعلًا.',
    recommended: true,
  },
  {
    value: 'both_first',
    title: 'الاتنين بعد أول طلب',
    friend: 'بعد أول طلب',
    inviter: 'بعد أول طلب لصديقه',
    note: 'الأكثر أمانًا، لكن الصديق بيستنى مكافأته فحافزه للتسجيل أضعف.',
  },
];

const TEXTS: { key: keyof InviteTexts; label: string; hint: string; long?: boolean }[] = [
  { key: 'title', label: 'عنوان كارت الدعوة', hint: 'مثال: ادعي صاحبك يحمل التطبيق ويطلب أوردر واكسب 300 جنيه' },
  { key: 'subtitle', label: 'السطر اللي تحته', hint: 'مثال: وصاحبك هيكسب 25 جنيه فورًا' },
  { key: 'share', label: 'رسالة المشاركة', hint: 'اكتب {code} مكان رمز الدعوة؛ لو مش موجود بيتضاف في آخر الرسالة.', long: true },
];

/**
 * التسويق والعروض › مكافآت الدعوة (contract §8.17, §11 A17; item 18, the owner's image): when each side
 * is paid, how much, the order and credit rules, and the app texts. Each invite keeps the rules of its
 * sign-up, so a change applies to new friends only.
 */
export function InviteSettingsPage() {
  const settings = useInviteSettings();
  if (settings.isPending || settings.isError) {
    return <LoadState error={settings.isError ? errorMessage(settings.error) : undefined} onRetry={() => void settings.refetch()} />;
  }
  return <InviteForm initial={settings.data} />;
}

function InviteForm({ initial }: { initial: InviteSettings }) {
  const save = useSaveInviteSettings();
  const [draft, setDraft] = useState<Record<NumberKey, string>>(() => Object.fromEntries(NUMBER_KEYS.map((k) => [k, String(initial[k])])) as Record<NumberKey, string>);
  const [expires, setExpires] = useState(initial.expires);
  const [timing, setTiming] = useState<InviteTiming>(initial.timing);
  const [rewardForm, setRewardForm] = useState<InviteRewardForm>(initial.rewardForm);
  const [rewardKind, setRewardKind] = useState<InviteRewardKind>(initial.rewardKind);
  const [texts, setTexts] = useState<InviteTexts>(initial.texts);
  const [saved, setSaved] = useState(false);
  const edits = useRef(0);
  const touch = () => {
    edits.current++;
    setSaved(false);
  };
  const setNumber = (key: NumberKey) => (value: string) => {
    touch();
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const numbers = Object.fromEntries(NUMBER_KEYS.map((k) => [k, draft[k].trim() === '' ? Number.NaN : Number(draft[k])])) as Record<NumberKey, number>;
  const settings: InviteSettings = { ...numbers, expires, timing, rewardForm, rewardKind, texts };
  const problem = inviteSettingsProblem(settings);
  const ready = problem === null && DAY_KEYS.every((k) => Number.isInteger(numbers[k]));
  const percentAllowed = timing !== 'both_signup';
  const chosen = TIMINGS.find((t) => t.value === timing)!;
  const wallet = rewardForm === 'wallet';

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">مكافآت الدعوة</h1>
        <p className="text-sm text-tw-ink-2">
          «الصديق» هو العميل الجديد اللي بيكتب الرمز، و«صاحب الرمز» هو العميل اللي دعاه. رصيد الدعوة لطلبات المطاعم والمتاجر بس. التغيير بيطبّق على الأصدقاء الجدد بس؛ اللي سجّلوا قبل كده بيكملوا
          بقواعد وقت تسجيلهم.
        </p>
      </div>

      <Section n={1} title="متى يحصل كل طرف على مكافأته؟">
        <div role="radiogroup" aria-label="متى يحصل كل طرف على مكافأته؟" className="grid gap-3 lg:grid-cols-3">
          {TIMINGS.map((t) => {
            const on = t.value === timing;
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  touch();
                  setTiming(t.value);
                  if (t.value === 'both_signup') setRewardKind('fixed');
                }}
                className={`flex flex-col gap-2 rounded-2xl border p-4 text-start ${on ? 'border-tw bg-tw-50' : 'border-tw-line'}`}
              >
                <span className="flex items-center gap-2 font-semibold">
                  <span aria-hidden className={`size-4 shrink-0 rounded-full border-2 ${on ? 'border-tw bg-tw' : 'border-tw-line'}`} />
                  {t.title}
                </span>
                {t.recommended ? <span className="w-fit rounded-full bg-tw px-2 py-0.5 text-xs font-semibold text-white">موصى به</span> : null}
                <span className="flex items-center gap-1.5 text-sm">
                  <UserPlus aria-hidden className="size-4 text-tw-ink-2" />
                  الصديق: {t.friend}
                </span>
                <span className="flex items-center gap-1.5 text-sm">
                  <UserRound aria-hidden className="size-4 text-tw-ink-2" />
                  صاحب الرمز: {t.inviter}
                </span>
                <span className="text-xs text-tw-ink-2">{t.note}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section n={2} title="كم يحصل كل طرف؟" hint="المكافأة رصيد في محفظة العميل يُخصم من طلباته، وليست فلوسًا يقدر يسحبها.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Party icon={UserPlus} title="الصديق الجديد" when={`يحصل عليها ${chosen.friend}`}>
            <TextField label="مبلغ الصديق (ج.م)" type="number" min={0} step={0.01} value={draft.friendReward} onChange={(e) => setNumber('friendReward')(e.target.value)} />
          </Party>
          <Party icon={UserRound} title="صاحب الرمز" when={`يحصل عليها ${chosen.inviter}`}>
            <Choice
              label="شكل المكافأة"
              value={rewardForm}
              options={[
                { value: 'wallet', label: 'رصيد في المحفظة' },
                { value: 'points', label: 'نقاط' },
              ]}
              onChange={(v) => {
                touch();
                setRewardForm(v);
              }}
            />
            <Choice
              label="نوع المبلغ"
              value={rewardKind}
              options={[
                { value: 'fixed', label: 'مبلغ ثابت' },
                { value: 'percent', label: 'نسبة من الطلب', disabled: !percentAllowed },
              ]}
              onChange={(v) => {
                touch();
                setRewardKind(v);
              }}
            />
            {!percentAllowed ? <p className="text-xs text-tw-ink-2">النسبة محتاجة طلب، فمش متاحة لما الاتنين ياخدوا فور التسجيل.</p> : null}
            {rewardKind === 'fixed' ? (
              <TextField label="مبلغ صاحب الرمز (ج.م)" type="number" min={0} step={0.01} value={draft.reward} onChange={(e) => setNumber('reward')(e.target.value)} />
            ) : (
              <Hinted hint="من قيمة منتجات أول طلب لصديقه، من غير التوصيل.">
                <TextField label="نسبة صاحب الرمز (%)" type="number" min={0.01} max={100} step={0.01} value={draft.rewardPercent} onChange={(e) => setNumber('rewardPercent')(e.target.value)} />
              </Hinted>
            )}
            {rewardForm === 'points' ? (
              <p className="text-xs text-tw-ink-2">بتتحسب بالجنيه وبتتحول نقاط كاملة بقيمة النقطة في إعدادات النقاط. النقاط ما بتنتهيش، وشروط الرصيد تحت ما بتنطبقش عليها.</p>
            ) : null}
            <Hinted hint="بيحمي من التحايل: بعد الحد صاحب الرمز ما ياخدش حاجة، والصديق ياخد مكافأته عادي.">
              <TextField label="أقصى مكافآت له في الشهر (ج.م)" type="number" min={0} step={0.01} value={draft.monthlyCap} onChange={(e) => setNumber('monthlyCap')(e.target.value)} />
            </Hinted>
          </Party>
        </div>
      </Section>

      <Section n={3} title="شروط الطلب والرصيد" hint="بيتخصم رصيد الدعوات تلقائيًا من الطلب لما العميل يختار الدفع من المحفظة.">
        <Switch
          label="رصيد الدعوة بينتهي بعد مدة"
          checked={expires}
          onChange={(on) => {
            touch();
            setExpires(on);
          }}
        />
        <h3 className="flex items-center gap-1.5 font-semibold">
          <UserPlus aria-hidden className="size-4 text-tw-ink-2" />
          رصيد الصديق الجديد
        </h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <Hinted hint="0 = أي طلب. الطلب الأقل منها ما يتخصمش منه رصيد الصديق.">
            <TextField label="أقل قيمة للطلب لرصيد الصديق (ج.م)" type="number" min={0} step={0.01} value={draft.friendMinOrder} onChange={(e) => setNumber('friendMinOrder')(e.target.value)} />
          </Hinted>
          {expires ? (
            <Hinted hint="من يوم إضافة الرصيد، بعدها يختفي اللي ما اتستخدمش.">
              <TextField label="صلاحية رصيد الصديق (يوم)" type="number" min={1} step={1} value={draft.friendDays} onChange={(e) => setNumber('friendDays')(e.target.value)} />
            </Hinted>
          ) : null}
          {timing !== 'both_signup' ? (
            <Hinted hint="لو أول طلب اتوصّل بعدها، اللي كان مستني أول طلب ما ياخدش مكافأة.">
              <TextField label="خلال كم يوم لازم يطلب الصديق؟" type="number" min={1} step={1} value={draft.firstOrderDays} onChange={(e) => setNumber('firstOrderDays')(e.target.value)} />
            </Hinted>
          ) : null}
        </div>
        {wallet ? (
          <>
            <h3 className="flex items-center gap-1.5 font-semibold">
              <Gift aria-hidden className="size-4 text-tw-ink-2" />
              مكافأة صاحب الرمز
            </h3>
            <div className="grid gap-4 sm:grid-cols-3">
              <Hinted hint="0 = يقدر يستخدمها كلها في طلب واحد.">
                <TextField label="أقصى خصم من مكافأته في الطلب الواحد (ج.م)" type="number" min={0} step={0.01} value={draft.rewardPerOrder} onChange={(e) => setNumber('rewardPerOrder')(e.target.value)} />
              </Hinted>
              <Hinted hint="0 = أي طلب. بتتحسب على قيمة المنتجات من غير التوصيل.">
                <TextField label="أقل قيمة للطلب ليستخدم مكافأته (ج.م)" type="number" min={0} step={0.01} value={draft.rewardMinOrder} onChange={(e) => setNumber('rewardMinOrder')(e.target.value)} />
              </Hinted>
              {expires ? (
                <Hinted hint="لو المكافأة بتتصرف على كذا طلب، خلّي المدة كفاية.">
                  <TextField label="صلاحية مكافأة صاحب الرمز (يوم)" type="number" min={1} step={1} value={draft.rewardDays} onChange={(e) => setNumber('rewardDays')(e.target.value)} />
                </Hinted>
              ) : null}
            </div>
          </>
        ) : null}
      </Section>

      <Section n={4} title="النصوص اللي تظهر في التطبيق">
        <details className="group" open={TEXTS.some((t) => initial.texts[t.key] !== '')}>
          <summary className="cursor-pointer text-sm text-tw-ink-2">اختياري — النصوص الحالية بتشتغل تلقائيًا مع الأرقام اللي اخترتها. اضغط للتعديل.</summary>
          <div className="mt-4 flex flex-col gap-4">
            {TEXTS.map((t) => (
              <TextBox
                key={t.key}
                label={t.label}
                hint={t.hint}
                long={t.long}
                value={texts[t.key]}
                onChange={(value) => {
                  touch();
                  setTexts((x) => ({ ...x, [t.key]: value }));
                }}
              />
            ))}
            <p className="text-xs text-tw-ink-2">سيبه فاضي عشان التطبيق يكتب النص بنفسه من الأرقام. النصوص الجديدة بتظهر في نسخة التطبيق الجاية.</p>
          </div>
        </details>
      </Section>

      {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <div className="flex items-center gap-4">
        <Button
          disabled={!ready}
          loading={save.isPending}
          className="min-w-40"
          onClick={() => {
            const sent = edits.current;
            save.mutate(settings, { onSuccess: () => setSaved(edits.current === sent) });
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
    </div>
  );
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-tw text-sm font-bold text-white">
          {n}
        </span>
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          {hint ? <p className="text-sm text-tw-ink-2">{hint}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function Party({ icon: Icon, title, when, children }: { icon: typeof UserPlus; title: string; when: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-tw-line p-4">
      <h3 className="flex items-center gap-1.5 font-semibold">
        <Icon aria-hidden className="size-4 text-tw" />
        {title}
      </h3>
      <span className="w-fit rounded-full bg-tw-50 px-2.5 py-0.5 text-xs font-semibold text-tw-700">{when}</span>
      {children}
    </div>
  );
}

function Hinted({ hint, children }: { hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      {children}
      <p className="text-xs text-tw-ink-2">{hint}</p>
    </div>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit rounded-xl border border-tw-line p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`h-9 rounded-lg px-4 text-sm disabled:opacity-40 ${o.value === value ? 'bg-tw font-semibold text-white' : 'text-tw-ink-2'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function TextBox({ label, hint, long, value, onChange }: { label: string; hint: string; long?: boolean; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const field = 'w-full rounded-xl bg-tw-input px-4 text-sm outline-none focus:ring-2 focus:ring-tw/40';
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-tw-ink">
        {label}
      </label>
      {long ? (
        <textarea id={id} rows={3} maxLength={INVITE_TEXT_LIMIT} value={value} onChange={(e) => onChange(e.target.value)} className={`${field} py-3`} />
      ) : (
        <input id={id} maxLength={INVITE_TEXT_LIMIT} value={value} onChange={(e) => onChange(e.target.value)} className={`${field} h-12`} />
      )}
      <p className="text-xs text-tw-ink-2">{hint}</p>
    </div>
  );
}
