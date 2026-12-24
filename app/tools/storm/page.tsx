import type { Metadata } from "next";
import { StormCalculator } from "@/components/tools/StormCalculator";

export const metadata: Metadata = {
	title: "Δυναμικό καταιγίδας · GreeceWeather",
	alternates: { canonical: "/tools/storm" },
};

export default function StormPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">ΕΡΓΑΛΕΙΑ</p>
					<h1>Δυναμικό καταιγίδας</h1>
				</div>
			</section>
			<section className="section">
				<div className="container">
					<StormCalculator />
				</div>
			</section>
		</>
	);
}
