"use client";

import { CaretakerBoard } from "@/components/caretaker-board";
import { RoleGuard } from "@/components/role-guard";

export default function CaretakerPage() {
  return <RoleGuard role="caretaker">{(me) => <CaretakerBoard me={me} />}</RoleGuard>;
}
