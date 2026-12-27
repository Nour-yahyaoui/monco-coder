import TopBar from '@/components/TopBar';
import AccountPanel from '@/components/AccountPanel';

export default function AccountPage() {
  return (
    <>
      <TopBar title="Compte" />
      <main className="main">
        <AccountPanel />
      </main>
    </>
  );
}
