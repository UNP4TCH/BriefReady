import type { MetadataRoute } from "next";
import { APP_URL } from "./site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...["/how-it-works", "/evidence"].map(path => ({ url: APP_URL + path, priority: 0.8 })),
    {
      url: APP_URL,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
