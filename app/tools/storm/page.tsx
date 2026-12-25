import type { Metadata } from "next";
import Link from "next/link";
import { StormCalculator } from "@/components/tools/StormCalculator";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";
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
						Γράψε τους δείκτες αστάθειας όπως τους δίνει το μοντέλο ή το ηχητικό και δες πόσο
						πιθανή είναι μια καταιγίδα, τι μορφή μπορεί να πάρει και ποιοι κίνδυνοι ξεχωρίζουν:
						χαλάζι, ριπές, πλημμύρες, ανεμοστρόβιλος. Κάτω από κάθε πεδίο εξηγείται τι μετρά και
						πότε μια τιμή θεωρείται υψηλή.
					</p>
				</div>
			</section>
			<section className="section">
				<div className="container">
					<StormCalculator />

					<ToolDisclaimer kind="calc" />

					<details className="tool-about">
						<summary>Πώς υπολογίζεται και πόσο να το εμπιστευτείς</summary>
						<p>
							Οι δείκτες αστάθειας δίνουν μια βαθμολογία, που μειώνεται όταν το CIN είναι ισχυρό. Η
							διάτμηση, η υγρασία, το ύψος της ισόθερμης 0 °C και η βάση του νέφους μοιράζουν αυτή
							τη βαθμολογία στους επιμέρους κινδύνους.
						</p>
						<p>
							Χρησιμοποιούνται η θεωρία του ανυψούμενου πακέτου, η ταχύτητα πτώσης του χαλαζιού, ο
							αριθμός Bulk Richardson και ο δείκτης STP. Τα ποσοστά δείχνουν πόσο κοντά είναι οι
							τιμές στα φυσικά όρια, δεν είναι στατιστική πιθανότητα. Καμία τιμή δεν εγγυάται
							καταιγίδα χωρίς έναυσμα. Για προειδοποιήσεις συμβουλέψου την ΕΜΥ.
						</p>
					</details>
				</div>
			</section>
		</>
	);
}
