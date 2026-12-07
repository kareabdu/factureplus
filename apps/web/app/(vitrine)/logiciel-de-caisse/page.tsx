import type { Metadata } from "next";

import { metadonneesVitrine, PageVitrine } from "@/components/page-vitrine";
import { VITRINE_CAISSE } from "@/lib/pages-vitrine";

export const metadata: Metadata = metadonneesVitrine(VITRINE_CAISSE);

export default function Page() {
  return <PageVitrine c={VITRINE_CAISSE} />;
}
