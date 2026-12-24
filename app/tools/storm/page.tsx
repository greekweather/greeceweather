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
					<p>
						Βάλε τις τιμές που βλέπεις στο μοντέλο ή εισήγαγε ένα ηχητικό (skew-T) και δες πόσο
						ασταθής είναι η ατμόσφαιρα και τι μπορεί να φέρει μια καταιγίδα: χαλάζι, ριπές ανέμου,
						ισχυρή βροχή, κεραυνούς. Δεν χρειάζονται όλες οι τιμές: ό,τι δεν ξέρεις άφησέ το κενό.
					</p>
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
						<p>
							<strong>CAPE</strong>: η διαθέσιμη ενέργεια για ανοδικά ρεύματα. <strong>CIN</strong>
							: το «καπάκι» που εμποδίζει να ξεκινήσουν. <strong>LI, K, TT</strong>: δείκτες
							αστάθειας.
							<strong> Διάτμηση</strong>: πόσο οργανώνεται η καταιγίδα. Τιμές με πτώση θερμοκρασίας
							μεγαλύτερη από την ξηρή αδιαβατική απορρίπτονται.
						</p>
					</details>
				</div>
			</section>
		</>
	);
}
