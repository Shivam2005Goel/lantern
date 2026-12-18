import type { MetadataRoute } from "next";

// Spec 03: installable on a caretaker's Android phone.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lantern · Night shelter beds",
    short_name: "Lantern",
    description: "Live bed board for Delhi's winter night shelters",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
