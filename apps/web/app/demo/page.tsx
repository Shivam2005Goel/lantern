"use client";

import { useRouter } from "next/navigation";
import { DemoSandbox } from "@/components/demo-sandbox";

export default function DemoPage() {
  const router = useRouter();
  return <DemoSandbox onBack={() => router.push("/sign-in")} />;
}
