import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/contact";

export const metadata: Metadata = {
	title: "Όροι χρήσης · GreeceWeather",
	description: "Οι όροι με τους οποίους χρησιμοποιείς το GreeceWeather.",
	alternates: { canonical: "/terms" },
};

export default function TermsPage() {
	return (
		<article className="article article-body container">
			<h1>Όροι χρήσης</h1>

			<h2>Ανεπίσημη ενημέρωση</h2>
			<p>
				Οι προγνώσεις, οι χάρτες και τα εργαλεία του GreeceWeather είναι ανεπίσημες εκτιμήσεις,
				πολλές από αυτές αυτόματες, και μπορεί να είναι λανθασμένες ή παλιές. Δεν αντικαθιστούν τις
				προειδοποιήσεις της ΕΜΥ και της Πολιτικής Προστασίας. Για αποφάσεις που αφορούν ζωή ή
				περιουσία ακολούθησε τις επίσημες πηγές.
			</p>

			<h2>Ευθύνη</h2>
			<p>
				Η χρήση του περιεχομένου γίνεται με δική σου ευθύνη, στον βαθμό που το επιτρέπει ο νόμος. Η
				υπηρεσία μπορεί να διακοπεί ή να αλλάξει χωρίς προειδοποίηση.
			</p>

			<h2>Αναδημοσίευση</h2>
			<p>
				Μπορείς να μοιράζεσαι συνδέσμους και χάρτες με αναφορά στο GreeceWeather. Για αναδημοσίευση
				ολόκληρων άρθρων ζήτησε πρώτα άδεια στο{" "}
				<a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
			</p>

			<p>
				Για τα δεδομένα σου δες την <Link href="/privacy">πολιτική απορρήτου</Link>.
			</p>
		</article>
	);
}
