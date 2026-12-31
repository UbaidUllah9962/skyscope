import { ChevronLeft, ChevronRight } from "lucide-react";

export default function Pager({
  page,
  size,
  total,
  onPage,
}: {
  page: number;
  size: number;
  total: number;
  onPage(page: number): void;
}) {
  const start = page * size;
  return (
    <div className="page">
      <span aria-live="polite">
        {total ? start + 1 : 0}–{Math.min(start + size, total)} of {total}
      </span>
      <button
        className="icon"
        aria-label="Previous page"
        onClick={() => onPage(page - 1)}
        disabled={!page}
      >
        <ChevronLeft size={18} />
      </button>
      <button
        className="icon"
        aria-label="Next page"
        onClick={() => onPage(page + 1)}
        disabled={start + size >= total}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
