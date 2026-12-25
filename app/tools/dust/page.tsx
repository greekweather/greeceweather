import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Σκόνη και ποιότητα αέρα 3D · Εργαλεία · GreeceWeather",
	alternates: { canonical: "/tools/dust" },
};

export default function PressureMapPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Σκόνη και ποιότητα αέρα (3D)</h1>
					<p>
						Η αφρικανική σκόνη και τα αιωρούμενα σωματίδια πάνω από την Ευρώπη, από την πρόγνωση
						CAMS. Τα χρώματα δείχνουν τη συγκέντρωση κοντά στο έδαφος, το ανάγλυφο και οι γραμμές
						την πίεση, τα βέλη τον άνεμο στα 850 hPa.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="dust" />

					<ToolDisclaimer kind="map" />
				</div>
			</section>
		</>
	);
}
