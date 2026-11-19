"use client";

let loading: Promise<void> | null = null;

declare global {
  interface Window {
    __linkoMapsReady?: () => void;
  }
}

/**
 * Loads the Maps JavaScript API once, with the documented direct script tag
 * (loading=async + callback), then use google.maps.importLibrary().
 */
export function loadGoogleMaps(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("browser only"));
  if (typeof window.google?.maps?.importLibrary === "function") return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    window.__linkoMapsReady = () => resolve();
    const s = document.createElement("script");
    const params = new URLSearchParams({ key: apiKey, v: "weekly", loading: "async", callback: "__linkoMapsReady" });
    s.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error("The Google Maps JavaScript API could not load."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const SAN_DIEGO = { lat: 32.7157, lng: -117.1611 };
