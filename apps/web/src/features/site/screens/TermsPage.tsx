import Link from 'next/link';
import { SITE_UPDATED } from '../site';
import { H1, H1En, Half, H3, List, Mail, SiteShell } from '../components/SiteShell';

const privacyLink = (label: string) => (
  <Link href="/privacy" className="text-tw-700 underline">
    {label}
  </Link>
);

/** wassal.team/terms: the terms of use the sign-up line points to (store review S2). The rules follow the contract. */
export function TermsPage() {
  return (
    <SiteShell>
      <Half lang="ar">
        <H1>الشروط والأحكام</H1>
        <p className="text-sm text-tw-ink-2">آخر تحديث: {SITE_UPDATED.ar}</p>
        <p>باستخدامك وصّل (Wassal) إنت موافق على الشروط دي وعلى {privacyLink('سياسة الخصوصية')}.</p>
        <H3>الخدمة</H3>
        <p>
          وصّل بيوصّلك بالمطاعم والمحلات والصيدليات اللي في التطبيق، وبمندوبين بيوصلوا الطلبات، و&quot;ابعت أي حاجة&quot; من مكان لمكان. المحل أو الصيدلية مسؤولين عن
          المنتجات وجودتها وأسعارها.
        </p>
        <H3>الحساب</H3>
        <List
          items={[
            'لازم يكون عندك 18 سنة أو أكتر، وبياناتك صحيحة.',
            'حساب واحد لكل شخص، وإنت مسؤول عن كلمة المرور وعن اللي بيحصل من حسابك.',
            'حسابات المندوبين وشركاء المحلات بتعملها إدارة وصّل، وليهم اتفاقاتهم معانا.',
          ]}
        />
        <H3>الطلبات والدفع</H3>
        <List
          items={[
            'الأسعار ورسوم التوصيل بتظهرلك قبل ما تأكد الطلب. الدفع كاش عند الاستلام، ومعاه رصيد المحفظة أو النقاط أو الكوبون لو استخدمتهم.',
            'تقدر تلغي الطلب من التطبيق وهو لسه "قيد المراجعة". بعد كده كلم الدعم.',
            'البقشيش اختياري وبيروح كله للمندوب.',
            '"ابعت أي حاجة": المرسل بيدفع كاش للمندوب لما يستلم منه الحاجة، وممنوع إرسال أي حاجة مخالفة للقانون أو خطرة.',
          ]}
        />
        <H3>الصيدليات</H3>
        <p>
          وصّل مش بيبيع أدوية ولا بيصرفها. الصيدليات المرخّصة اللي على التطبيق هي اللي بتستلم صورة الروشتة من العميل، وبتسعّرها وبتجهّز الطلب على مسؤوليتها، ووصّل بيوصّل
          بس. التطبيق مش بيقدّم أي استشارة طبية.
        </p>
        <List
          items={[
            'الصيدلية بتبعتلك سعر الروشتة أو المنتج، وبتجهز الطلب لما توافق. لو موافقتش خلال 30 دقيقة الطلب بيتلغي.',
            'الأدوية اللي محتاجة روشتة بتتصرف بقرار الصيدلية وتحت مسؤوليتها.',
            'وصّل مش بيقدّم استشارة طبية. ارجع لدكتور أو صيدلي في أي سؤال عن علاجك.',
          ]}
        />
        <H3>المحفظة والنقاط والكوبونات</H3>
        <p>
          رصيد المحفظة والنقاط والكوبونات بتستخدم على الطلبات بس، ومش بتتحول لفلوس ولا بتتسحب، وليها شروط وصلاحية بتظهر في التطبيق. لو اتحذف الحساب بتضيع.
        </p>
        <H3>الاستخدام المقبول</H3>
        <List
          items={[
            'ممنوع الإساءة للمندوبين أو المحلات أو فريق الدعم، وممنوع الطلبات الوهمية.',
            'التقييمات لازم تكون صادقة ومن غير شتيمة أو بيانات شخصية لحد. من حقنا نشيل أي تقييم مخالف.',
            'من حقنا نوقف أي حساب بيخالف الشروط دي.',
          ]}
        />
        <H3>المسؤولية</H3>
        <p>
          بنعمل اللي علينا علشان الطلب يوصل في وقته وسليم، لكن مواعيد التوصيل تقديرية. لو حصلت مشكلة في طلب كلمنا من &quot;في مشكلة؟&quot; أو المساعدة وهنحلها.
        </p>
        <H3>التغييرات والقانون</H3>
        <p>ممكن نعدل الشروط دي وننشر النسخة الجديدة هنا بتاريخها. الشروط دي بتخضع لقوانين جمهورية مصر العربية.</p>
        <H3>تواصل معانا</H3>
        <p>
          <Mail />
        </p>
      </Half>
      <Half lang="en">
        <H1En>Terms of use</H1En>
        <p className="text-sm text-tw-ink-2">Last updated: {SITE_UPDATED.en}</p>
        <p>By using Wassal (وصّل) you agree to these terms and to the {privacyLink('privacy policy')}.</p>
        <H3>The service</H3>
        <p>
          Wassal connects you with the restaurants, shops and pharmacies in the app, with drivers who deliver orders, and with &quot;Send anything&quot; from one place to
          another. The store or pharmacy is responsible for its products, their quality and their prices.
        </p>
        <H3>Your account</H3>
        <List
          items={[
            'You must be 18 or older, and your details must be true.',
            'One account per person; you are responsible for your password and for what happens on your account.',
            'Driver and store partner accounts are made by Wassal’s team and are covered by their own agreements with us.',
          ]}
        />
        <H3>Orders and payment</H3>
        <List
          items={[
            'Prices and the delivery fee are shown before you confirm. You pay cash on delivery, along with any wallet balance, points or coupon you use.',
            'You can cancel an order in the app while it is "Under review". After that, contact support.',
            'Tips are optional and go in full to the driver.',
            '"Send anything": the sender pays the driver cash when he picks the item up; nothing illegal or dangerous may be sent.',
          ]}
        />
        <H3>Pharmacies</H3>
        <p>
          Wassal does not sell or dispense medicine. Licensed pharmacies on the platform receive the customer&apos;s prescription photo, price it and prepare the order
          under their own responsibility; Wassal only delivers. No medical advice is given in the app.
        </p>
        <List
          items={[
            'The pharmacy sends you the price of your prescription or product, and prepares the order once you approve. Without your approval within 30 minutes the order is cancelled.',
            'Prescription medicines are dispensed at the pharmacy’s decision and under its responsibility.',
            'Wassal does not give medical advice. Ask a doctor or pharmacist about your treatment.',
          ]}
        />
        <H3>Wallet, points and coupons</H3>
        <p>
          Wallet balance, points and coupons can only be used on orders; they cannot be turned into cash or withdrawn, and they have the conditions and expiry shown in the
          app. They are lost if the account is deleted.
        </p>
        <H3>Acceptable use</H3>
        <List
          items={[
            'No abuse of drivers, stores or the support team, and no fake orders.',
            'Reviews must be honest, without insults or anyone’s personal data. We may remove any review that breaks this.',
            'We may suspend any account that breaks these terms.',
          ]}
        />
        <H3>Liability</H3>
        <p>
          We do our best to deliver every order on time and intact, but delivery times are estimates. If something goes wrong with an order, tell us through &quot;A
          problem?&quot; or Help and we will sort it out.
        </p>
        <H3>Changes and law</H3>
        <p>We may change these terms and will post the new version here with its date. These terms are governed by the laws of the Arab Republic of Egypt.</p>
        <H3>Contact</H3>
        <p>
          <Mail />
        </p>
      </Half>
    </SiteShell>
  );
}
