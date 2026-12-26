import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Κύματα στο Αιγαίο · Εργαλεία · GreeceWeather",
	alternates: { canonical: "/tools/waves" },
};

export default function PressureMapPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Κύματα στο Αιγαίο (3D)</h1>
					<p>
						Ύψος και κατεύθυνση κύματος με τον άνεμο στα 10 m. Τα χρώματα δείχνουν το ύψος, τα
						σταθερά σημάδια προς τα πού πάει το κύμα και τα κινούμενα βέλη τον άνεμο. Κοντά σε
						ακτές και νησιά η εικόνα είναι προσεγγιστική.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="waves" />

					<ToolDisclaimer kind="map" />
				</div>
			</section>
		</>
	);
}
