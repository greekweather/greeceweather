import type { Metadata } from "next";
import Link from "next/link";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";
import { WeatherMap } from "@/components/tools/WeatherMap";

export const metadata: Metadata = {
	title: "Χάρτης καιρού 3D · Εργαλεία · GreeceWeather",
	alternates: { canonical: "/tools/map" },
};

export default function PressureMapPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Χάρτης καιρού (3D)</h1>
					<p>
						Διάλεξε στάθμη και δες όποια στοιχεία θέλεις: θερμοκρασία, άνεμο, πίεση, ένα, δύο ή όλα
						μαζί.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<WeatherMap />

					<ToolDisclaimer kind="map" />
				</div>
			</section>
		</>
	);
}
