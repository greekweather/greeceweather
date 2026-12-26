import type { Metadata } from "next";
import Link from "next/link";
import { PressureMap3D } from "@/components/tools/PressureMap3D";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";

export const metadata: Metadata = {
	title: "Υετός στην Ευρώπη: είδος και ένταση · GreeceWeather",
	alternates: { canonical: "/tools/precip-type" },
};

export default function PressureMapPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Υετός στην Ευρώπη: είδος και ένταση (3D)</h1>
					<p>
						Τι πέφτει και πόσο δυνατά, ώρα με την ώρα, όπως το δίνει το μοντέλο: διαφορετικό χρώμα
						για κάθε είδος, πιο βαθύ όσο πιο έντονο.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<PressureMap3D variable="ptype" />

					<ToolDisclaimer kind="map" />
				</div>
			</section>
		</>
	);
}
