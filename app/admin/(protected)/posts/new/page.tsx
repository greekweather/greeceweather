import { createPostAction } from "@/app/actions";
import { PostForm } from "@/components/admin/PostForm";
import { createClient } from "@/lib/supabase/server";

// Saving a page here announces it to the phones after the response; give that time to finish.
export const maxDuration = 60;

export default async function NewPostPage() {
	const supabase = await createClient();

	const { data: tags, error } = await supabase
		.from("tags")
		.select("id,name")
		.order("name", { ascending: true });

	if (error) {
		throw new Error(error.message);
	}

	return (
		<section className="section">
			<div className="container">
				<div className="section-heading">
					<h2>Νέο άρθρο</h2>
				</div>

				<PostForm action={createPostAction} availableTags={tags ?? []} />
			</div>
		</section>
	);
}
