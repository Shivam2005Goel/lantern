import { ApiStatus } from "@/components/api-status";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="text-3xl font-semibold">Lantern</h1>
      <p className="text-muted-foreground">Live bed board for Delhi&apos;s night shelters</p>
      <ApiStatus />
    </main>
  );
}
