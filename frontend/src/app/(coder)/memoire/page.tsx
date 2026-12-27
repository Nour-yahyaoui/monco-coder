import TopBar from '@/components/TopBar';
import MemoryPanel from '@/components/MemoryPanel';

export default function MemoryPage() {
  return (
    <>
      <TopBar title="Mémoire" />
      <main className="main">
        <MemoryPanel />
      </main>
    </>
  );
}
