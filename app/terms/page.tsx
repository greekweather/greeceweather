import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = {
	title: "Όροι χρήσης · GreeceWeather",
	description: "Οι όροι με τους οποίους χρησιμοποιείς το GreeceWeather.",
	alternates: { canonical: "/terms" },
};

export default function TermsPage() {
	return <LegalPage file="terms.md" />;
}
