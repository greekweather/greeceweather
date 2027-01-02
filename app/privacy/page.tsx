import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = {
	title: "Πολιτική απορρήτου και cookies · GreeceWeather",
	description: "Ποια δεδομένα κρατά το GreeceWeather και γιατί.",
	alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
	return <LegalPage file="privacy.md" />;
}
