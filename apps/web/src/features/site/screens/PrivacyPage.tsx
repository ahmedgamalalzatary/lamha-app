import Link from 'next/link';
import { SITE_UPDATED } from '../site';
import { H1, H1En, Half, H3, List, Mail, SiteShell } from '../components/SiteShell';

const deleteLink = (label: string) => (
  <Link href="/delete-account" className="text-tw-700 underline">
    {label}
  </Link>
);

/**
 * wassal.team/privacy: the privacy policy both stores link to (store review S2). It says what the app
 * really collects (docs/store-readiness.md §4.1) and what deleting an account removes
 * (UsersRepository.deleteAccount); change them together.
 */
export function PrivacyPage() {
  return (
    <SiteShell>
      <Half lang="ar">
        <H1>سياسة الخصوصية</H1>
        <p className="text-sm text-tw-ink-2">آخر تحديث: {SITE_UPDATED.ar}</p>
        <p>
          وصّل (Wassal) تطبيق لتوصيل الطلبات في مصر: مطاعم ومحلات وصيدليات، و&quot;ابعت أي حاجة&quot;. السياسة دي بتشرح البيانات اللي بنجمعها، وبنستخدمها في إيه، ومين
          بيشوفها، وإزاي تحذفها. للتواصل: <Mail />.
        </p>
        <H3>البيانات اللي بنجمعها</H3>
        <List
          items={[
            'الحساب: الاسم ورقم الموبايل والبريد الإلكتروني وكلمة المرور (محفوظة مشفّرة، محدش يقدر يقراها)، وصورة الحساب لو اخترت واحدة.',
            'العناوين: عناوين التوصيل ومكانها على الخريطة.',
            'الموقع، والتطبيق مفتوح بس، ولا مرة في الخلفية: العميل يحدد بيه نقطة التوصيل على الخريطة لو حب. المندوب بيبعت التطبيق مكانه مع طلب العروض علشان نحسب بُعد كل محل عنه ونرتب الأقرب الأول؛ بنستخدمه للرد ده بس ولا نحفظه.',
            'الطلبات: المنتجات والمبالغ وطريقة الدفع والعنوان والرقم والملاحظات والبقشيش، والتقييمات والشكاوى والاقتراحات.',
            'الصور اللي إنت تختارها: صورة الحساب، روشتة أو صورة منتج للصيدلية، صورة لمشكلة في طلب، وصور محادثة الدعم.',
            'بيانات صحية: الروشتة اللي بتبعتها بتروح للصيدلية اللي اخترتها بس، علشان تسعّر الطلب وتجهزه. وصّل مش بيبيع أدوية ولا بيصرفها: الصيدليات المرخّصة هي اللي بتستلم الروشتة وتسعّرها وتجهّز الطلب على مسؤوليتها، ووصّل بيوصّل بس، ومش بيقدّم استشارة طبية.',
            'رسائل محادثة الدعم.',
            'بيانات الجهاز والاستخدام: رمز الإشعارات، رقم إصدار التطبيق ونوع الموبايل، الأيام اللي فتحت فيها التطبيق، وتقارير الأعطال.',
          ]}
        />
        <H3>بنستخدمها في إيه</H3>
        <List
          items={[
            'توصيل طلبك، وتسجيل دخولك وحماية حسابك (أكواد التحقق بتوصل على بريدك).',
            'إشعارات بحالة طلبك، والعروض لو سايبها شغالة (تقدر تقفلها من حسابي ← إعدادات الإشعارات).',
            'الرد عليك في الدعم وحل المشاكل.',
            'المحفظة والنقاط والكوبونات ومكافآت الدعوة.',
            'تحسين التطبيق ومنع إساءة الاستخدام، وتقارير مجمّعة للإدارة.',
          ]}
        />
        <H3>مين بيشوف بياناتك</H3>
        <List
          items={[
            'المحل أو الصيدلية اللي طلبت منها، والمندوب اللي بيوصل طلبك: اللي يلزم الطلب بس (الاسم والرقم والعنوان والطلب).',
            'التقييم اللي بتكتبه على محل بيظهر للكل باسمك الأول.',
            'مقدمي خدمات بيشتغلوا لحسابنا: السيرفر اللي عليه التطبيق، خدمة إشعارات Expo مع Firebase Cloud Messaging من Google وApple Push Notification service، بريد Google (Gmail) لإرسال الأكواد، وخرائط Google.',
            'الجهات الرسمية لو القانون طلب.',
          ]}
        />
        <p>مش بنبيع بياناتك، ومفيش إعلانات ولا تتبع ليك في تطبيقات أو مواقع تانية.</p>
        <H3>الحماية</H3>
        <p>كل الاتصال بين التطبيق والسيرفر مشفّر (HTTPS)، وكلمات المرور محفوظة مشفّرة.</p>
        <H3>اختياراتك</H3>
        <List
          items={[
            'تعدل بياناتك من حسابي ← إعدادات حسابي.',
            'تقفل الإشعارات أو إذن الموقع أو الكاميرا أو الصور من إعدادات التطبيق أو الموبايل. المندوب محتاج الموقع شغال علشان يشوف العروض.',
            <span key="delete">تحذف حسابك من حسابي ← حذف الحساب، أو من صفحة {deleteLink('حذف الحساب')}.</span>,
          ]}
        />
        <H3>مدة الاحتفاظ والحذف</H3>
        <p>
          بنحتفظ ببياناتك طول ما حسابك موجود. لما تحذفه، بيانات حسابك بتتمسح فورًا: اسمك ورقمك وبريدك وكلمة المرور وصورتك وعناوينك المحفوظة ومفضلتك وسلاتك وإشعاراتك
          ورمز الإشعارات. سجلات الطلبات اللي اتعملت بتفضل من غير اسمك، ومعاها العنوان والرقم اللي اتكتبوا على كل طلب وصور الروشتات، وكمان التقييمات والشكاوى ورسائل
          الدعم، للحسابات وحل الخلافات وما يطلبه القانون.
        </p>
        <H3>الأطفال</H3>
        <p>وصّل للكبار من 18 سنة، ومش بنجمع بيانات أطفال عن قصد.</p>
        <H3>التغييرات</H3>
        <p>لو غيرنا السياسة دي هننشر النسخة الجديدة هنا بتاريخها، ولو التغيير مهم هنبلغك في التطبيق.</p>
        <H3>تواصل معانا</H3>
        <p>
          أي سؤال عن بياناتك: <Mail />.
        </p>
      </Half>
      <Half lang="en">
        <H1En>Privacy policy</H1En>
        <p className="text-sm text-tw-ink-2">Last updated: {SITE_UPDATED.en}</p>
        <p>
          Wassal (وصّل) is a delivery app in Egypt for restaurants, shops and pharmacies, and &quot;Send anything&quot;. This policy explains what data we collect, what we
          use it for, who sees it and how to delete it. Contact: <Mail />.
        </p>
        <H3>What we collect</H3>
        <List
          items={[
            'Account: name, mobile number, email and password (stored hashed; nobody can read it), and a profile photo if you choose one.',
            'Addresses: your delivery addresses and their point on the map.',
            'Location, only while the app is open, never in the background: customers may use it to pin the delivery point on the map. A driver’s app sends its position with each request for order offers, so we can show how far each store is and list the nearest first; it is used for that answer only and never stored.',
            'Orders: items, amounts, payment method, address, phone, notes and tips, plus ratings, complaints and suggestions.',
            'Photos you choose: a profile photo, a prescription or product photo for a pharmacy, a photo of a problem with an order, and photos in the support chat.',
            'Health information: a prescription you send goes only to the pharmacy you chose, so it can price and prepare the order. Wassal does not sell or dispense medicine: licensed pharmacies on the platform receive the prescription photo, price it and prepare the order under their own responsibility; Wassal only delivers, and gives no medical advice.',
            'Support chat messages.',
            'Device and usage: the push notification token, the app build and phone platform, the days you open the app, and crash reports.',
          ]}
        />
        <H3>How we use it</H3>
        <List
          items={[
            'To deliver your orders, sign you in and keep your account safe (verification codes go to your email).',
            'To notify you about your orders, and about offers if you leave them on (Account → Notification settings turns them off).',
            'To answer you in support and solve problems.',
            'For the wallet, points, coupons and invite rewards.',
            'To improve the app, prevent misuse, and give the team aggregate reports.',
          ]}
        />
        <H3>Who sees your data</H3>
        <List
          items={[
            'The store or pharmacy you order from and the driver delivering it: only what the order needs (name, phone, address and the order).',
            'A review you write on a store is shown to everyone with your first name.',
            'Service providers working for us: our server host, Expo’s push service with Google Firebase Cloud Messaging and Apple Push Notification service, Google’s Gmail to send codes, and Google Maps.',
            'Authorities, when the law requires.',
          ]}
        />
        <p>We do not sell your data, show ads, or track you across other apps or websites.</p>
        <H3>Security</H3>
        <p>All traffic between the app and our server is encrypted (HTTPS), and passwords are stored hashed.</p>
        <H3>Your choices</H3>
        <List
          items={[
            'Edit your details in Account → Account settings.',
            'Turn off notifications, location, camera or photo access in the app or the phone’s settings. Drivers need location on to see order offers.',
            <span key="delete">Delete your account in Account → Delete account, or on the {deleteLink('Delete account')} page.</span>,
          ]}
        />
        <H3>Retention and deletion</H3>
        <p>
          We keep your data while your account exists. When you delete it, your account data is erased at once: your name, number, email, password, photo, saved
          addresses, favourites, carts, notifications and push token. The records of orders already placed are kept without your name, with the address and phone
          written on each order and their prescription photos, as are ratings, complaints and support messages, for accounting, to settle disputes and as the law
          requires.
        </p>
        <H3>Children</H3>
        <p>Wassal is for adults aged 18 and over, and we do not knowingly collect children’s data.</p>
        <H3>Changes</H3>
        <p>If we change this policy we will post the new version here with its date, and tell you in the app if the change is important.</p>
        <H3>Contact</H3>
        <p>
          Any question about your data: <Mail />.
        </p>
      </Half>
    </SiteShell>
  );
}
