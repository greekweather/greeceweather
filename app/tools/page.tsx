import type { Metadata } from "next";
import Link from "next/link";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";
import { MapIcon, SnowIcon } from "@/components/tools/ToolIcons";

export const metadata: Metadata = {
	title: "Εργαλεία · GreeceWeather",
	description:
		"Εργαλεία για να διαβάζεις καλύτερα την πρόγνωση, όπως ο υπολογισμός του ύψους χιονόπτωσης.",
	alternates: { canonical: "/tools" },
};

const TOOLS = [
	{
		href: "/tools/waves",
		title: "Κύματα στο Αιγαίο (3D)",
		text: "Ύψος και κατεύθυνση κύματος με τον άνεμο στα 10 m.",
		uses: ["Πρόγνωση 48 ωρών", "Άνεμοι"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/gusts",
		title: "Ανεμοθύελλες και ριπές (3D)",
		text: "Οι ισχυρότερες ριπές του ανέμου στα 10 m, μαζί με την πίεση.",
		uses: ["Πρόγνωση 48 ωρών", "Άνεμοι"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/jet",
		title: "Jet stream στα 250 hPa (3D)",
		text: "Η ταχύτητα του αεροχειμάρρου ψηλά στην ατμόσφαιρα, με την πίεση στη στάθμη της θάλασσας σε H και L.",
		uses: ["Πρόγνωση 48 ωρών", "Άνεμοι"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/dust",
		title: "Σκόνη και ποιότητα αέρα (3D)",
		text: "Πού φτάνει η αφρικανική σκόνη και πόσα σωματίδια έχει ο αέρας στην Ευρώπη, με πρόγνωση από το CAMS.",
		uses: ["Σκόνη", "PM10", "PM2.5"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/precipitation",
		title: "Βροχή και χιόνι (3D)",
		text: "Πού και πόσο θα βρέξει ή θα χιονίσει ανά 3 ή 6 ώρες, με ισοβαρείς, H και L και ανέμους.",
		uses: ["Υετός 3 ή 6 ωρών", "Ισοβαρείς", "Άνεμοι"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/freezing-level",
		title: "Ισόθερμη 0 °C (3D)",
		text: "Σε τι ύψος βρίσκεται το παγωτικό επίπεδο στην Ευρώπη, με πρόγνωση 48 ωρών.",
		uses: ["Παγωτικό επίπεδο", "Πρόγνωση 48 ωρών"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/height-500",
		title: "Ύψος 500 hPa, πίεση και άνεμοι (3D)",
		text: "Αυλάκια και κορυφογραμμές πάνω από την Ευρώπη: δες από πού έρχεται ο ψυχρός αέρας, με άνεμο και πρόγνωση 48 ωρών.",
		uses: ["Ισοϋψείς", "Άνεμος 500 hPa", "Πρόγνωση 48 ωρών"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/temperature-850",
		title: "Θερμοκρασία, πίεση και άνεμοι 850 hPa (3D)",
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

const GROUPS = [
	{ id: "wind", title: "Άνεμος και θάλασσα", tools: ["gusts", "waves", "jet"] },
	{
		id: "snow",
		title: "Χιόνι και ψύχος",
		tools: ["snow-level", "snow-map", "freezing-level", "temperature-850"],
	},
	{ id: "storm", title: "Καταιγίδες", tools: ["storm"] },
	{
		id: "synoptic",
		title: "Συστήματα και κυκλοφορία",
		tools: ["precipitation", "pressure-map", "height-500"],
	},
	{ id: "air", title: "Ποιότητα αέρα", tools: ["dust"] },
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
					<ToolDisclaimer kind="general" />

					<nav className="tool-jump" aria-label="Κατηγορίες εργαλείων">
						{GROUPS.map((group) => (
							<a className="button secondary" href={`#${group.id}`} key={group.id}>
								{group.title}
							</a>
						))}
					</nav>

					{GROUPS.map((group) => (
						<section className="tool-category" id={group.id} key={group.id}>
							<h2>{group.title}</h2>
							<div className="tool-cards">
								{group.tools
									.flatMap((name) => TOOLS.filter((tool) => tool.href === `/tools/${name}`))
									.map((tool) => (
										<Link className="tool-card" href={tool.href} key={tool.href}>
											<span className="tool-card-icon">{tool.icon}</span>
											<h3>{tool.title}</h3>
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
						</section>
					))}
				</div>
			</section>
		</>
	);
}
