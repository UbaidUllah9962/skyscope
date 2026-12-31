import { History } from "lucide-react";
export const utc = (iso: string) => iso.slice(0, 19).replace("T", " ") + " UTC";

export default function StaleNotice({
  subject,
  fetchedAt,
}: {
  subject: string;
  fetchedAt: string;
}) {
  return (
    <p role="status" className="stale">
      <History size={18} />
      <span>
        <strong>Showing older data.</strong> We couldn’t refresh the {subject}{" "}
        from Fink. These were retrieved {utc(fetchedAt)}.
      </span>
    </p>
  );
}
