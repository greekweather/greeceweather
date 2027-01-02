import { cookies } from "next/headers";
import { revokeDeviceAction } from "@/app/device-actions";
import { PairCodeForm } from "@/components/admin/PairCodeForm";
import { EmptyState } from "@/components/EmptyState";
import { requireAdmin } from "@/lib/auth";
import { DEVICE_COOKIE, deviceGateOn, findDevice, PAIR_MINUTES } from "@/lib/device";
import { createServiceClient } from "@/lib/supabase/service";

type Device = { id: string; label: string; created_at: string; last_seen_at: string | null };

const dateTime = new Intl.DateTimeFormat("el-GR", {
	timeZone: "Europe/Athens",
	dateStyle: "short",
	timeStyle: "short",
});

const formatDateTime = (value: string) => dateTime.format(new Date(value));

export default async function DevicesPage() {
	await requireAdmin();

	const on = deviceGateOn();
	const current = await findDevice((await cookies()).get(DEVICE_COOKIE)?.value);
	// paired devices only: codes that were never used are not listed
	const { data, error } = on
		? await createServiceClient()
				.from("admin_devices")
				.select("id,label,created_at,last_seen_at")
				.not("token_hash", "is", null)
				.order("created_at")
		: { data: [], error: null };
	const devices = (data ?? []) as Device[];

	return (
		<>
			<header className="admin-page-header">
				<div>
					<p className="eyebrow">ΣΥΣΤΗΜΑ</p>
					<h1>Συσκευές</h1>
					<p>Μόνο αυτές οι συσκευές μπορούν να ανοίξουν τη διαχείριση.</p>
				</div>
			</header>

			<section className="admin-section">
				{!on ? (
					<p className="notice">
						Ο περιορισμός είναι ανενεργός. Όρισε τη μεταβλητή ADMIN_SETUP_KEY (τουλάχιστον 24
						χαρακτήρες) στη Vercel και κάνε νέο deploy.
					</p>
				) : error ? (
					<p className="notice">Η λίστα δεν φορτώθηκε.</p>
				) : (
					<>
						<PairCodeForm minutes={PAIR_MINUTES} />

						{!devices.length ? (
							<EmptyState>Δεν υπάρχουν συσκευές</EmptyState>
						) : (
							<div className="form-card admin-table-wrap">
								<table className="admin-table">
									<thead>
										<tr>
											<th>Συσκευή</th>
											<th>Προστέθηκε</th>
											<th>Τελευταία χρήση</th>
											<th></th>
										</tr>
									</thead>

									<tbody>
										{devices.map((device) => (
											<tr key={device.id}>
												<td>
													<strong>{device.label}</strong>
												</td>
												<td data-label="Προστέθηκε">{formatDateTime(device.created_at)}</td>
												<td data-label="Τελευταία χρήση">
													{device.last_seen_at ? formatDateTime(device.last_seen_at) : "—"}
												</td>
												<td>
													{device.id === current?.id ? (
														<small>Αυτή η συσκευή</small>
													) : (
														<form action={revokeDeviceAction}>
															<input type="hidden" name="id" value={device.id} />
															<button className="button danger" type="submit">
																Αφαίρεση
															</button>
														</form>
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
					</>
				)}
			</section>
		</>
	);
}
