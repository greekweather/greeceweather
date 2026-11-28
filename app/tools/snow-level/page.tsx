import type { Metadata } from "next";
import Link from "next/link";
import { SnowLevelCalculator } from "@/components/tools/SnowLevelCalculator";

export const metadata: Metadata = {
	title: "Ύψος χιονόπτωσης · Εργαλεία · GreeceWeather",
	description:
		"Εκτίμηση του υψομέτρου πάνω από το οποίο χιονίζει, από τιμές καιρικού μοντέλου: θερμοκρασίες, υγρασία, άνεμος, υετός και ώρα.",
	alternates: { canonical: "/tools/snow-level" },
};

export default function SnowLevelPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/tools">ΕΡΓΑΛΕΙΑ</Link>
					</p>
					<h1>Ύψος χιονόπτωσης</h1>
					<p>
						Βάλε τις τιμές που βλέπεις στο μοντέλο. Δεν χρειάζονται όλες: ό,τι δεν ξέρεις άφησέ το
						κενό.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<SnowLevelCalculator />

					<details className="tool-about">
						<summary>Πώς υπολογίζεται και πόσο να το εμπιστευτώ</summary>

						<p>
							Από τις θερμοκρασίες που δίνεις φτιάχνεται ένα προφίλ της ατμόσφαιρας. Βρίσκονται δύο ύψη:
							η ισόθερμη των 0 °C, από την οποία αφαιρείται το στρώμα όπου το χιόνι λιώνει καθώς πέφτει,
							και το ύψος όπου η θερμοκρασία υγρού θερμομέτρου φτάνει τον +1 °C. Το δεύτερο λαμβάνει
							υπόψη πόσο ξηρός είναι ο αέρας. Οι δύο τιμές συνδυάζονται και μετά προστίθενται μικρές
							διορθώσεις για την ένταση του υετού, την ώρα, τον άνεμο και την εποχή.
						</p>

						<p>
							Είναι εμπειρική εκτίμηση και όχι πρόγνωση. Η πραγματική γραμμή του χιονιού εξαρτάται και
							από το ανάγλυφο, τη θάλασσα και τοπικά φαινόμενα που ένα τέτοιο εργαλείο δεν βλέπει. Για
							αποφάσεις που έχουν σχέση με την ασφάλεια, δες τα επίσημα δελτία της ΕΜΥ.
						</p>
					</details>
				</div>
			</section>
		</>
	);
}
