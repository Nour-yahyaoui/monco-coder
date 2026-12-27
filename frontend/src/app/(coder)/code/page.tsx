import TopBar from '@/components/TopBar';
import CodeWorkspace from '@/components/CodeWorkspace';

export default function CodePage() {
  return (
    <>
      <TopBar title="Fichiers" />
      <main className="main">
        <CodeWorkspace />
      </main>
    </>
  );
}
