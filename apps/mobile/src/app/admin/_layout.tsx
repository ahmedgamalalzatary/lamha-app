import { Gate } from '@/core/navigation/area-gate';
import { RoleTabs } from '@/core/navigation/RoleTabs';
import { AdminLive } from '@/features/chat/hooks/useAdminLive';
import { useInbox } from '@/features/chat/api/chat';

/** The admin's tabs: الحسابات, الدعم (with the threads waiting on an answer, L12 #15) and حسابي. */
export default function Layout() {
  return (
    <Gate area="admin">
      <AdminTabs />
      <AdminLive />
    </Gate>
  );
}

function AdminTabs() {
  const inbox = useInbox('open');
  // The latest page: a chat waiting on an answer moved to the top when its customer wrote.
  const waiting = inbox.data?.pages[0]?.filter((c) => c.unread > 0).length ?? 0;
  return <RoleTabs role="admin" badges={{ support: waiting }} />;
}
