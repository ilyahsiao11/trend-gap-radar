import { RadarWorkspace } from "@/components/radar/workspace";
import { TranslationProvider } from "@/lib/client/translations";

export default function Home() {
  return <TranslationProvider><RadarWorkspace /></TranslationProvider>;
}
