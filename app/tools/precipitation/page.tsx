import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Βροχή και χιόνι στην Ευρώπη 3D · Εργαλεία · GreeceWeather",
	alternates: { canonical: "/tools/precipitation" },
};

export default function PressureMapPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Βροχή, χιόνι, πίεση και άνεμοι στην Ευρώπη (3D)</h1>
					<p>
						Συσσωρευμένος υετός ανά 3 ή 6 ώρες με κινούμενη πρόγνωση. Το ανάγλυφο και οι γραμμές
						δείχνουν την πίεση, τα χρώματα τον υετό.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="rain" />

					<ToolDisclaimer kind="map" />
				</div>
			</section>
		</>
	);
}
