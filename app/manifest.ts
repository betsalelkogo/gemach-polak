import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'גמ"ח חסד חנה',
    short_name: "חסד חנה",
    description: 'ציוד לאירוע בגמ"ח חסד חנה, לעילוי נשמת חנה בת חיה שרה ז"ל',
    start_url: "/",
    display: "standalone",
    background_color: "#efece6",
    theme_color: "#17325c",
    lang: "he",
    dir: "rtl",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
