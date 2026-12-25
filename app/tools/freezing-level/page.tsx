import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Ισόθερμη 0 °C 3D · Εργαλεία · GreeceWeather",
	description: "Τρισδιάστατος χάρτης του παγωτικού επιπέδου, άνεμο και πρόγνωση 48 ωρών.",
	alternates: { canonical: "/tools/freezing-level" },
};

export default function FreezingLevelPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Ισόθερμη 0 °C (3D)</h1>
					<p>
						Το ύψος όπου η θερμοκρασία πέφτει στους 0 °C: ο γρήγορος δείκτης για χιόνι στα βουνά.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="zero" />

					<ToolDisclaimer kind="map" />

					<details className="tool-about">
						<summary>Πώς διαβάζεται ο χάρτης</summary>
						<p>
							Το ανάγλυφο και το χρώμα δείχνουν το ύψος του παγωτικού επιπέδου: μπλε κοντά στο
							έδαφος, κόκκινο ψηλά. Το όριο χιονόπτωσης είναι συνήθως χαμηλότερα, γι’ αυτό
							χρησιμοποίησε και τον υπολογιστή χιονιού.
						</p>
					</details>
				</div>
			</section>
		</>
	);
}
