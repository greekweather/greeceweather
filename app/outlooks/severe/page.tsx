import { redirect } from "next/navigation";

// the map lives on /outlooks now; old links keep working
export default function SeverePage() {
	redirect("/outlooks");
}
