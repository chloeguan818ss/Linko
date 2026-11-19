import { MapScreen } from "./map-screen";

export const metadata = { title: "Map · Linko" };

export default function MapPage() {
  return <MapScreen apiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || null} mapId={process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || "DEMO_MAP_ID"} />;
}
