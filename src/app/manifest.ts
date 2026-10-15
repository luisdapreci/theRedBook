import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "The One Ring Red Book Companion",
    short_name: "The One Ring Red Book Companion",
    description: "A companion for The One Ring roleplaying game",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fffdee",
    theme_color: "#7a1712",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
