import { notFound } from "next/navigation";
import { deleteOutlookAction, updateOutlookAction } from "@/app/outlook-actions";
import { DeleteConfirmButton } from "@/components/admin/DeleteConfirmButton";
import { OutlookForm } from "@/components/admin/OutlookForm";
import { utcToAthensLocal } from "@/lib/date";
import { OUTLOOK_COLUMNS, toOutlook } from "@/lib/outlooks";
import { createClient } from "@/lib/supabase/server";
import { isLive } from "@/lib/visibility";

// Saving a page here announces it to the phones after the response; give that time to finish.
export const maxDuration = 60;

export default async function EditOutlookPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;

	const supabase = await createClient();

	const { data, error } = await supabase
		.from("outlooks")
		.select(OUTLOOK_COLUMNS)
		.eq("id", id)
		.single();

	if (error || !data) {
		notFound();
	}

	const outlook = toOutlook(data);

	// read apart: OUTLOOK_COLUMNS is shared with the public pages
	const { data: push } = await supabase
		.from("outlooks")
		.select("push_enabled,push_sent_at")
		.eq("id", id)
		.single();

	return (
		<>
			<header className="admin-page-header">
				<div>
					<p className="eyebrow">ΠΕΡΙΕΧΟΜΕΝΟ</p>
					<h1>Επεξεργασία χάρτη</h1>
					<p>{outlook.title}</p>
				</div>

				<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
					{isLive(outlook.published, outlook.published_at, outlook.issued_at) && (
						<a
							className="button secondary"
							href={`/outlooks/${outlook.slug}`}
							target="_blank"
							rel="noopener noreferrer"
						>
							Προβολή στο site ↗
						</a>
					)}
					<a className="button secondary" href={`/admin/outlooks/new?from=${outlook.id}`}>
						Δημιουργία αντιγράφου
					</a>
					<a className="button secondary" href="/admin/outlooks">
						← Επιστροφή
					</a>
				</div>
			</header>

			<section className="admin-section">
				<OutlookForm
					action={updateOutlookAction}
					outlook={{
						...outlook,
						push_enabled: push?.push_enabled ?? true,
						push_sent: Boolean(push?.push_sent_at),
					}}
					defaultIssuedLocal={utcToAthensLocal(outlook.issued_at)}
				>
					<DeleteConfirmButton
						id={outlook.id}
						name={outlook.title}
						action={deleteOutlookAction}
						itemType="χάρτη"
						grammar="τον χάρτη"
						parentFormId="outlook-form"
					/>
				</OutlookForm>
			</section>
		</>
	);
}
