import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "The One Ring Red Book Companion",
    short_name: "Red Book",
    description: "A companion for The One Ring roleplaying game",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f3e9d2",
    theme_color: "#7a1712",
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
