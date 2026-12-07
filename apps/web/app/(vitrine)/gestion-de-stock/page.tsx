import type { Metadata } from "next";

import { metadonneesVitrine, PageVitrine } from "@/components/page-vitrine";
import { VITRINE_STOCK } from "@/lib/pages-vitrine";

export const metadata: Metadata = metadonneesVitrine(VITRINE_STOCK);

export default function Page() {
  return <PageVitrine c={VITRINE_STOCK} />;
}
