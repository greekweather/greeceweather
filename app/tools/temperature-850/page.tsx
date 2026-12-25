import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Θερμοκρασία 850 hPa 3D · Εργαλεία · GreeceWeather",
	description:
		"Τρισδιάστατος χάρτης της θερμοκρασίας στα 850 hPa με ισόθερμες, άνεμο και πρόγνωση 48 ωρών.",
	alternates: { canonical: "/tools/temperature-850" },
};

export default function Temperature850Page() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Θερμοκρασία, πίεση και άνεμοι στα 850 hPa (3D)</h1>
					<p>
						Ο χάρτης των ψυχρών εισβολών: στα 1.500 m περίπου, μακριά από την επίδραση του εδάφους.
						Οι ψυχρές μάζες φαίνονται ως μπλε κοιλάδες και οι θερμές ως κόκκινοι λόφοι.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="t850" />

					<ToolDisclaimer kind="map" />

					<details className="tool-about">
						<summary>Πώς διαβάζεται ο χάρτης</summary>
						<p>
							Το ύψος και το χρώμα δείχνουν τη θερμοκρασία. Οι γραμμές είναι ισόθερμες ανά 2 ή 4
							°C, με πιο χοντρή την ισόθερμη 0 °C. Τα βέλη δείχνουν τον άνεμο στα 850 hPa: όταν
							φυσούν από ψυχρές προς θερμότερες περιοχές, έρχεται ψύχρα. Τα δεδομένα είναι από το
							Open-Meteo, σε πλέγμα ανά 3°, άρα δείχνουν τη γενική εικόνα.
						</p>
					</details>
				</div>
			</section>
		</>
	);
}
