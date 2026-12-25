import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Ύψος 500 hPa 3D · Εργαλεία · GreeceWeather",
	description:
		"Τρισδιάστατος χάρτης του ύψους των 500 hPa με αυλάκια, κορυφογραμμές, άνεμο και πρόγνωση 48 ωρών.",
	alternates: { canonical: "/tools/height-500" },
};

export default function Height500Page() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Ύψος 500 hPa, πίεση και άνεμοι (3D)</h1>
					<p>
						Η κυκλοφορία γύρω στα 5.500 m: αυλάκια και κορυφογραμμές που δείχνουν από πού έρχεται ο
						ψυχρός αέρας.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="z500" />

					<ToolDisclaimer kind="map" />

					<details className="tool-about">
						<summary>Πώς διαβάζεται ο χάρτης</summary>
						<p>
							Το ύψος και το χρώμα δείχνουν πόσο ψηλά βρίσκεται η στάθμη των 500 hPa, σε δεκάμετρα
							(dam). Χαμηλές τιμές σημαίνουν ψυχρή ατμόσφαιρα. Ο άνεμος κινείται περίπου παράλληλα
							με τις ισοϋψείς: όταν κατεβαίνει από βορρά, πίσω από ένα αυλάκι, έρχεται ψύχρα.
							Δεδομένα Open-Meteo σε πλέγμα ανά 3°, άρα δείχνουν τη γενική εικόνα.
						</p>
					</details>
				</div>
			</section>
		</>
	);
}
