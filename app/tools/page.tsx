import type { Metadata } from "next";
import Link from "next/link";
import { MapIcon, SnowIcon } from "@/components/tools/ToolIcons";

export const metadata: Metadata = {
	title: "Εργαλεία · GreeceWeather",
	description:
		"Εργαλεία για να διαβάζεις καλύτερα την πρόγνωση, όπως ο υπολογισμός του ύψους χιονόπτωσης.",
	alternates: { canonical: "/tools" },
};

const TOOLS = [
	{
		href: "/tools/height-500",
		title: "Ύψος 500 hPa (3D)",
		text: "Αυλάκια και κορυφογραμμές πάνω από την Ευρώπη: δες από πού έρχεται ο ψυχρός αέρας, με άνεμο και πρόγνωση 48 ωρών.",
		uses: ["Ισοϋψείς", "Άνεμος 500 hPa", "Πρόγνωση 48 ωρών"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/temperature-850",
		title: "Θερμοκρασία 850 hPa (3D)",
		text: "Ψυχρές και θερμές εισβολές στην Ευρώπη ως ανάγλυφο, με ισόθερμες, άνεμο στα 850 hPa και πρόγνωση 48 ωρών.",
		uses: ["Ισόθερμες", "Άνεμος 850 hPa", "Πρόγνωση 48 ωρών"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/storm",
		title: "Δυναμικό καταιγίδας",
		text: "Βάλε τιμές από το μοντέλο ή ένα ηχητικό και δες πόσο ασταθής είναι η ατμόσφαιρα και τι μπορεί να φέρει μια καταιγίδα: χαλάζι, ριπές, βροχή και κεραυνούς.",
		uses: ["CAPE", "LI", "K", "TT", "Διάτμηση"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/snow-level",
		title: "Ύψος χιονόπτωσης",
		text: "Βάλε τιμές από το μοντέλο ή εισήγαγε ένα ηχητικό (skew-T) και δες τι πέφτει σε κάθε υψόμετρο: χιόνι, χιονόνερο ή βροχή, με πιθανότητες, χιονοστρώση και βαθμό αξιοπιστίας.",
		uses: [
			"Ηχητικό skew-T",
			"Θερμοκρασίες 2 m–500 hPa",
			"Υγρασία",
			"Γεωδυναμικό ύψος",
			"Υετός",
			"Δείκτης TT",
			"Ώρα και εποχή",
		],
		icon: <SnowIcon size={34} />,
	},
	{
		href: "/tools/snow-map",
		title: "Χάρτης χιονιού στην Ελλάδα",
		text: "Πού θα πέφτει χιόνι, χιονόνερο ή βροχή τις επόμενες 48 ώρες, με πιθανότητες, χιονοστρώση και το όριο του χιονιού πάνω στα βουνά σε 3D.",
		uses: [
			"Πιθανότητες ανά είδος",
			"Χιονοστρώση",
			"Ανάγλυφο 3D",
			"Πάτα για το σημείο",
			"Πρόγνωση 48 ωρών",
		],
		icon: <SnowIcon size={34} />,
	},
	{
		href: "/tools/pressure-map",
		title: "Χάρτης ατμοσφαιρικής πίεσης (3D)",
		text: "Η ατμοσφαιρική πίεση ως ανάγλυφο: χαμηλές σαν βαθουλώματα, υψηλές σαν λόφοι, με ισοβαρείς, H και L, άνεμο με κινούμενα βέλη και πρόγνωση για 48 ώρες ανά 3 ώρες.",
		uses: [
			"Ευρώπη και Ατλαντικός",
			"Ισοβαρείς ανά 2 ή 4 hPa",
			"H και L",
			"Άνεμος",
			"Πρόγνωση 48 ωρών",
		],
		icon: <MapIcon size={34} />,
	},
];

export default function ToolsPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">ΕΡΓΑΛΕΙΑ</p>
					<h1>Εργαλεία</h1>
					<p>Μικρά εργαλεία για να διαβάζεις καλύτερα τις προγνώσεις.</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<div className="tool-cards">
						{TOOLS.map((tool) => (
							<Link className="tool-card" href={tool.href} key={tool.href}>
								<span className="tool-card-icon">{tool.icon}</span>
								<h2>{tool.title}</h2>
								<p>{tool.text}</p>

								<ul className="tool-chips" aria-label="Τι μπορείς να δώσεις">
									{tool.uses.map((use) => (
										<li key={use}>{use}</li>
									))}
								</ul>

								<span className="button">Άνοιγμα εργαλείου</span>
							</Link>
						))}
					</div>
				</div>
			</section>
		</>
	);
}
