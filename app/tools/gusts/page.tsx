import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Ανεμοθύελλες και ριπές · Εργαλεία · GreeceWeather",
	alternates: { canonical: "/tools/gusts" },
};

export default function PressureMapPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Ανεμοθύελλες και ριπές (3D)</h1>
					<p>Οι ισχυρότερες ριπές του ανέμου στα 10 m, μαζί με την πίεση.</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="gust" />

					<ToolDisclaimer kind="map" />
				</div>
			</section>
		</>
	);
}
