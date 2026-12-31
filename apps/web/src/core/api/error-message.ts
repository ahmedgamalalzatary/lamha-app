import { ORDER_CONTROL_REFUSALS, ORDER_EDIT_REFUSALS } from '@tawsela/shared';
import { ApiRequestError, type ErrorCode } from './create-api';

/** The dashboard is Arabic only (contract §3); the sign-in words match the mobile app's. */
const MESSAGES: Partial<Record<ErrorCode, string>> = {
  // C2: an admin status change that cannot be undone, a captain off shift.
  ...ORDER_CONTROL_REFUSALS,
  // C2: an order edit refused.
  ...ORDER_EDIT_REFUSALS,
  BAD_CREDENTIALS: 'رقم الهاتف أو كلمة المرور غير صحيحة',
  ACCOUNT_DISABLED: 'هذا الحساب موقوف، تواصل مع الإدارة',
  SESSION_EXPIRED: 'انتهت الجلسة، سجّل الدخول مرة أخرى',
  DASHBOARD_ROLE: 'لوحة التحكم للإدارة والمطاعم فقط، استخدم التطبيق',
  PHONE_TAKEN: 'رقم الهاتف مسجل بالفعل',
  OWN_ACCOUNT: 'لا يمكنك تغيير حسابك من هنا، اطلب ذلك من مسؤول آخر',
  LAST_ADMIN: 'يجب أن يبقى مسؤول واحد مفعّل على الأقل',
  OWNER_ACCOUNT: 'حساب المالك لا يتغير من لوحة التحكم',
  NO_PERMISSION: 'ليس لديك صلاحية لهذا، اطلبها من مسؤول',
  ACCOUNT_NOT_FOUND: 'الحساب غير موجود',
  POINTS_CHANGED: 'تغيّر رصيد نقاط المندوب، راجعه ثم اضغط تم الصرف مرة أخرى',
  NOT_FOUND: 'العنصر غير موجود، ربما حُذف',
  CATEGORY_NOT_EMPTY: 'احذف منتجات القسم وأقسامه الفرعية أو انقلها أولاً',
  CATEGORY_OTHER_STORE: 'هذا القسم تابع لمتجر آخر',
  CATEGORY_DEPTH: 'القسم الفرعي لا يحتوي على أقسام فرعية',
  STORE_FILE_INVALID: 'الملف فيه أخطاء، ومتحفظش حاجة',
  STORE_FILE_CHANGED: 'المتجر اتغير بعد المعاينة؛ ارفع الملف تاني',
  STORE_IMPORT_RUNNING: 'فيه ملف بيتحفظ للمتجر ده دلوقتي، استنى لما يخلص',
  OPTION_GROUP: 'أقصى عدد اختيارات أكبر من عدد اختيارات المجموعة',
  NO_STORE: 'هذا الحساب غير مربوط بمتجر، تواصل مع الإدارة',
  IMAGE_INVALID: 'تعذر قراءة الصورة، اختر صورة JPEG أو PNG',
  TILE_STORES: 'المتاجر المختارة لازم تكون من نفس النوع اللي يفتحه المربع',
  TILE_TARGET: 'اختر قسماً أو متجراً واحداً يفتحه المربع',
  LAYOUT_BLOCKS: 'تغيرت أقسام الشاشة الرئيسية، حدّث الصفحة ورتبها مرة أخرى',
  ZONE_SHAPE: 'حدود المنطقة غير صالحة: لا تكرر نقطة ولا تجعل الخطوط تتقاطع',
  CONFLICT: 'حدث تغيير في نفس اللحظة، حاول مرة أخرى',
  EMAIL_TAKEN: 'البريد الإلكتروني مستخدم في حساب آخر',
  ORDER_STATUS: 'تغيرت حالة الطلب، راجعه مرة أخرى',
  DRIVER_HAS_ORDERS: 'المندوب معاه طلبات لسه ما اتسلمتش، احذفه بعد ما يسلّمها',
  SHIFT_NOT_OPEN: 'لا توجد نوبة عمل يمكن بدؤها الآن',
  WALLET_BALANCE: 'الرصيد أقل من مبلغ الخصم',
  POINTS_BALANCE: 'النقاط أقل من عدد الخصم',
  COUPON_CODE_TAKEN: 'هذا الكود مستخدم في كوبون آخر',
  COUPON_PHONES_MAX: 'الحد الأقصى 2000 رقم في المرة',
  COUPON_AUDIENCE: 'الكود ده مش متاح للعميل ده',
  OUTREACH_DUPLICATE: 'الإشعار ده اتبعت للعملاء دول النهارده',
  OUTREACH_CONFIRM: 'العدد كبير، أكّد الإرسال',
  OUTREACH_EMPTY: 'مفيش حد هيوصله الإشعار ده',
  OUTREACH_COUPON: 'الكوبون ده مش شغال دلوقتي',
  REMINDER_TODAY: 'الكوبون ده اتبعتله تذكير النهارده',
  ORDER_PRICE_REQUIRED: 'اكتب سعر الطلب قبل القبول',
  PRESCRIPTION_CHECK: 'أكّد إنك راجعت الروشتة قبل ما تسعّرها',
  TEXT_NOT_ALLOWED: 'الكلام فيه ألفاظ مش مسموحة. عدّله وابعته تاني',
  CANCEL_REASON: 'اختار سبب من القائمة، ولو "غير ذلك" اكتب السبب',
  POPUP_INVALID: 'راجع الإعلان: اللي بيفتحه، والتواريخ، والساعات',
  POPUP_TARGET: 'المتجر أو المنتج ده مش موجود',
  REPORT_PERIOD: 'اختار فترة صحيحة: البداية قبل النهاية، لحد النهارده، وسنة على الأكتر',
  TICKET_TAKEN: 'زميل استلمها قبلك، أو اتقفلت',
  TICKET_NOT_TAKEN: 'استلمها الأول',
  RECORD_WHO: 'اختار المندوب أو المورد اللي اللائحة دي ليه',
  REGULATION_SUSPENDED: 'اللائحة دي موقوفة، فعّلها أو اختار لائحة تانية',
  REGULATION_USED: 'اللائحة دي مستخدمة، متقدرش تغيّر نوعها أو لمين',
  SETTLEMENT_CHANGED: 'حساب المندوب اتغير، راجعه تاني قبل التصفير',
  NOTHING_TO_SETTLE: 'مفيش حاجة تتصفّى من آخر تصفير',
  RECORD_SETTLED: 'دي اتصفّت مع المندوب، متقدرش تعدلها أو تحذفها',
  EXPENSE_CATEGORY_USED: 'القسم ده عليه مصاريف، متقدرش تحذفه',
  EXPENSE_CATEGORY_TAKEN: 'فيه قسم مصاريف بنفس الاسم',
};

export const GENERIC_ERROR = 'حدث خطأ، حاول مرة أخرى';

/** The sentence to show for a failed call (the API sends a code, contract §7). */
export function errorMessage(e: unknown): string {
  if (!(e instanceof ApiRequestError)) return GENERIC_ERROR;
  if (e.status === 0) return 'تعذر الاتصال بالخادم';
  if (e.status === 429) return 'محاولات كثيرة، انتظر دقيقة ثم حاول مرة أخرى';
  return (e.code && MESSAGES[e.code]) || GENERIC_ERROR;
}
