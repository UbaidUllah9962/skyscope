"use client";
import Form from "next/form";
import { useFormStatus } from "react-dom";
import { useState } from "react";
import { feedLabel, sizes, type FeedQuery, type Tag } from "@/lib/discovery";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="action" aria-disabled={pending}>
      {pending ? "Loading…" : "Show alerts"}
    </button>
  );
}

export default function DiscoveryFilters({
  query,
  tags,
}: {
  query: FeedQuery;
  tags: Tag[] | null;
}) {
  const [name, setName] = useState(query.tag);
  const listed = tags ?? [];
  const options = listed.some((t) => t.name === query.tag)
    ? listed
    : [{ name: query.tag, description: "" }, ...listed];
  const description = options.find((t) => t.name === name)?.description;
  return (
    <Form
      action="/discover"
      prefetch={false}
      className="card feed-form"
      aria-label="Choose alerts"
    >
      <label className="wide">
        Feed
        <select
          name="tag"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-describedby="feed-description"
        >
          {options.map((t) => (
            <option key={t.name} value={t.name}>
              {feedLabel(t.name)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Alerts
        <select name="n" defaultValue={query.n}>
          {sizes.map((n) => (
            <option key={n} value={n}>
              Up to {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>
          First day <small>(optional)</small>
        </span>
        <input type="date" name="from" defaultValue={query.from ?? ""} />
      </label>
      <label>
        <span>
          Last day <small>(optional)</small>
        </span>
        <input type="date" name="to" defaultValue={query.to ?? ""} />
      </label>
      <Submit />
      <p id="feed-description">
        {description && (
          <>
            Fink describes <code>{name}</code> as:{" "}
            {description.replace(/[^.!?]$/, "$&.")}{" "}
          </>
        )}
        {name === "in_tns" &&
          "TNS is the Transient Name Server, where astronomers report new objects. "}
        Days follow Fink’s date limits and include both the first and last day.
      </p>
    </Form>
  );
}
