"use client";
import Form from "next/form";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { defaultRadius, exampleRegion, mapPath, maxRadius } from "@/lib/sky";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="action" aria-disabled={pending}>
      {pending ? "Searching…" : "Search"}
    </button>
  );
}

// The text comes back as typed, so a mistake can be corrected in place.
export type RegionText = { ra?: string; dec?: string; radius?: string };
export default function RegionForm({
  ra = "",
  dec = "",
  radius = String(defaultRadius),
}: RegionText) {
  return (
    <Form
      key={[ra, dec, radius].join()}
      action="/map"
      prefetch={false}
      className="card feed-form region-form"
      aria-label="Search by coordinates"
    >
      <label>
        Right ascension (degrees)
        <input
          name="ra"
          defaultValue={ra}
          placeholder="0 to 360"
          autoComplete="off"
          required
        />
      </label>
      <label>
        Declination (degrees)
        <input
          name="dec"
          defaultValue={dec}
          placeholder="−90 to 90"
          autoComplete="off"
          required
        />
      </label>
      <label>
        Radius (arcseconds)
        <input
          name="radiusArcsec"
          defaultValue={radius}
          inputMode="decimal"
          autoComplete="off"
          required
        />
      </label>
      <Submit />
      <p>
        Use decimal degrees and a radius up to {maxRadius} arcseconds. One
        degree is 3600 arcseconds.{" "}
        <Link href={mapPath({ region: exampleRegion })} prefetch={false}>
          Try an example region
        </Link>
      </p>
    </Form>
  );
}
