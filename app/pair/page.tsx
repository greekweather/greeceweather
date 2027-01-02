import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pairDeviceAction } from "@/app/device-actions";
import { PasswordInput } from "@/components/PasswordInput";
import { deviceGateOn } from "@/lib/device";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "GreeceWeather", robots: { index: false } };

export default async function PairPage({
	searchParams,
}: {
	searchParams: Promise<{ error?: string }>;
}) {
	if (!deviceGateOn()) notFound();

	const { error } = await searchParams;

	return (
		<div className="login-wrap container">
			<div className="login-card form-card">
				<h1>Σύζευξη συσκευής</h1>

				{error && (
					<p className="notice" role="alert">
						{error === "wait"
							? "Πολλές προσπάθειες. Περίμενε ένα λεπτό."
							: "Ο κωδικός δεν έγινε δεκτός."}
					</p>
				)}

				<form className="form-grid" action={pairDeviceAction}>
					<div className="form-field">
						<label htmlFor="label">Όνομα συσκευής</label>
						<input id="label" name="label" maxLength={60} required />
					</div>

					<div className="form-field">
						<label htmlFor="code">Κωδικός σύζευξης</label>
						<PasswordInput id="code" name="code" autoComplete="off" required />
					</div>

					<button className="button" type="submit">
						Σύζευξη
					</button>
				</form>
			</div>
		</div>
	);
}
