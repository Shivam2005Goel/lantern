"use client";

import { useEffect } from "react";
import { RoleGuard } from "@/components/role-guard";
import { preloadShelters, VolunteerBoard } from "@/components/volunteer-board";

export default function VolunteerPage() {
  useEffect(preloadShelters, []);
  return <RoleGuard role="volunteer">{() => <VolunteerBoard />}</RoleGuard>;
}
