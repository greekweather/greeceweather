import type { Metadata } from "next";
import Link from "next/link";
import { StormCalculator } from "@/components/tools/StormCalculator";
import { MapIcon } from "@/components/tools/ToolIcons";

export const metadata: Metadata = {
	title: "Δυναμικό καταιγίδας · GreeceWeather",
	alternates: { canonical: "/tools/storm" },
};

export default function StormPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1 className="tool-title">
						<MapIcon size={36} />
						<span>Δυναμικό καταιγίδας</span>
					</h1>
					<p>Βάλε τις τιμές από το μοντέλο και δες τι μπορεί να φέρει μια καταιγίδα.</p>
				</div>
			</section>
			<section className="section">
				<div className="container">
					<StormCalculator />

					<details className="tool-about">
						<summary>Πώς υπολογίζεται και πόσο να το εμπιστευτείς</summary>
						<p>
							Ένα πακέτο αέρα ανυψώνεται από το έδαφος και συγκρίνεται με τις θερμοκρασίες που
							δίνεις. Από λίγα μόνο επίπεδα το αποτέλεσμα είναι ενδεικτικό.
						</p>
					</details>
				</div>
			</section>
		</>
	);
}
