import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Jet stream στα 250 hPa · Εργαλεία · GreeceWeather",
	alternates: { canonical: "/tools/jet" },
};

export default function PressureMapPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Jet stream στα 250 hPa (3D)</h1>
					<p>
						Η ταχύτητα του αεροχειμάρρου ψηλά στην ατμόσφαιρα, με την πίεση στη στάθμη της θάλασσας
						σε H και L.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="jet" />

					<ToolDisclaimer kind="map" />
				</div>
			</section>
		</>
	);
}
