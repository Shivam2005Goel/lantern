import type { ShelterView, Status } from "./nearby";

function statusFor(openState: "open" | "full" | "closed", available: number, ageMinutes: number): Status {
  if (openState === "closed") return "closed";
  if (ageMinutes >= 180) return "stale";
  if (openState === "full" || available <= 0) return "full";
  if (available <= 3) return "few_left";
  return "beds_free";
}

export function buildDemoShelters(): ShelterView[] {
  const now = Date.now();
  const raw: {
    id: string;
    name: string;
    area: string;
    lat: number;
    lng: number;
    serves: string[];
    capacity: number;
    freeBeds: number;
    heldBeds: number;
    openState: "open" | "full" | "closed";
    ageMinutes: number;
  }[] = [
    { id: "demo-01", name: "Kashmere Gate Night Shelter", area: "Kashmere Gate", lat: 28.6675, lng: 77.2283, serves: ["men"], capacity: 60, freeBeds: 4, heldBeds: 1, openState: "open", ageMinutes: 12 },
    { id: "demo-02", name: "Yamuna Pushta Shelter #2", area: "Yamuna Pushta", lat: 28.662, lng: 77.239, serves: ["men"], capacity: 120, freeBeds: 18, heldBeds: 2, openState: "open", ageMinutes: 25 },
    { id: "demo-03", name: "Chandni Chowk Rain Basera", area: "Chandni Chowk", lat: 28.6562, lng: 77.23, serves: ["men"], capacity: 40, freeBeds: 6, heldBeds: 0, openState: "open", ageMinutes: 8 },
    { id: "demo-04", name: "Tis Hazari Women's Shelter", area: "Tis Hazari", lat: 28.6665, lng: 77.216, serves: ["women"], capacity: 30, freeBeds: 4, heldBeds: 0, openState: "open", ageMinutes: 35 },
    { id: "demo-05", name: "Jama Masjid Family Shelter", area: "Jama Masjid", lat: 28.6507, lng: 77.2334, serves: ["family"], capacity: 50, freeBeds: 9, heldBeds: 0, openState: "open", ageMinutes: 50 },
    { id: "demo-06", name: "Paharganj Station Shelter", area: "Paharganj", lat: 28.6448, lng: 77.2167, serves: ["men"], capacity: 80, freeBeds: 11, heldBeds: 0, openState: "open", ageMinutes: 20 },
    { id: "demo-07", name: "Ajmeri Gate Shelter", area: "Ajmeri Gate", lat: 28.643, lng: 77.222, serves: ["men"], capacity: 40, freeBeds: 2, heldBeds: 0, openState: "open", ageMinutes: 15 },
    { id: "demo-08", name: "Hanuman Mandir Women's Shelter", area: "Hanuman Mandir", lat: 28.6304, lng: 77.2177, serves: ["women"], capacity: 25, freeBeds: 5, heldBeds: 0, openState: "open", ageMinutes: 40 },
    { id: "demo-09", name: "Nizamuddin Bridge Shelter", area: "Nizamuddin", lat: 28.5893, lng: 77.2507, serves: ["men"], capacity: 100, freeBeds: 0, heldBeds: 0, openState: "full", ageMinutes: 30 },
    { id: "demo-11", name: "AIIMS Gate Family Shelter", area: "AIIMS", lat: 28.5672, lng: 77.21, serves: ["family"], capacity: 60, freeBeds: 7, heldBeds: 0, openState: "open", ageMinutes: 10 },
    { id: "demo-18", name: "Shahdara Metro Shelter", area: "Shahdara", lat: 28.6735, lng: 77.2895, serves: ["men"], capacity: 40, freeBeds: 6, heldBeds: 0, openState: "open", ageMinutes: 200 },
    { id: "demo-23", name: "Seelampur Seasonal Shelter", area: "Seelampur", lat: 28.6668, lng: 77.27, serves: ["men"], capacity: 40, freeBeds: 0, heldBeds: 0, openState: "closed", ageMinutes: 600 },
  ];

  return raw.map((r) => {
    const avail = r.openState === "closed" || r.ageMinutes >= 180 ? null : Math.max(0, r.freeBeds - r.heldBeds);
    return {
      shelterId: r.id,
      name: r.name,
      area: r.area,
      address: `${r.area}, New Delhi`,
      lat: r.lat,
      lng: r.lng,
      serves: r.serves,
      capacity: r.capacity,
      status: statusFor(r.openState, avail ?? 0, r.ageMinutes),
      openState: r.openState,
      availableBeds: avail,
      lastFreeBeds: r.freeBeds,
      heldBeds: r.heldBeds,
      updatedAt: new Date(now - r.ageMinutes * 60_000).toISOString(),
      ageMinutes: r.ageMinutes,
      caretakerPhone: "+911123378789",
      demo: true,
    };
  });
}

export function sheltersToCsv(shelters: ShelterView[]): string {
  const header = ["shelterId", "name", "area", "status", "availableBeds", "lastFreeBeds", "heldBeds", "capacity", "serves", "ageMinutes"];
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = shelters.map((s) =>
    [s.shelterId, s.name, s.area, s.status, s.availableBeds ?? "", s.lastFreeBeds, s.heldBeds, s.capacity, s.serves.join("|"), s.ageMinutes ?? ""].map(esc).join(","),
  );
  return [header.join(","), ...lines].join("\n");
}
