"use client";
import { useCallback, useState } from "react";
import { Images, Info, X } from "lucide-react";
import type { Band, Pair, Slot } from "@/lib/compare";
import {
  cutoutPath,
  kinds,
  stretches,
  type Kind,
  type Stretch,
} from "@/lib/cutouts";
import CutoutPanel, { stretchLabels } from "./CutoutPanel";

const about: Record<Kind, string> = {
  Science: "What the telescope saw at this time.",
  Template: "The reference image. It can combine several exposures.",
  Difference: "What is left after subtracting the template.",
};

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: NoInfer<T>; text: string }[];
  value: T;
  onChange(value: NoInfer<T>): void;
}) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

export default function ImageComparison({
  pair,
  band,
  objectId,
  onClose,
}: {
  pair: Pair;
  band: Band;
  objectId: string;
  onClose(): void;
}) {
  const [mode, setMode] = useState<"dates" | "alert">("dates");
  const [slot, setSlot] = useState<Slot>("B");
  const [kind, setKind] = useState<"Science" | "Difference">("Science");
  const [stretch, setStretch] = useState<Stretch>(stretches[0]);
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const onSize = useCallback(
    (url: string, width: number) =>
      setSizes((old) => (old[url] === width ? old : { ...old, [url]: width })),
    [],
  );
  const { A, B } = pair;
  const dates = mode === "dates" && B;
  const shown = slot === "B" && B ? B : A;
  const panels = dates
    ? [
        { key: "A", title: "A · earlier", row: A, kind, note: about[kind] },
        { key: "B", title: "B · later", row: B, kind, note: about[kind] },
      ]
    : kinds.map((kind) => ({
        key: kind,
        title: kind,
        row: shown,
        kind,
        note: about[kind],
      }));
  const widest = Math.max(
    0,
    ...panels.map(({ row: { sourceId }, kind }) =>
      sourceId
        ? (sizes[cutoutPath({ sourceId, kind, stretch, format: "png" })] ?? 0)
        : 0,
    ),
  );
  return (
    <section className="card images" id="images" aria-labelledby="images-title">
      <div className="top">
        <h2 id="images-title">
          <Images />
          Telescope images
        </h2>
        <button className="reset" onClick={onClose}>
          <X size={16} />
          Close images
        </button>
      </div>
      <div className="image-tools">
        {B && (
          <Choice
            label="What to compare"
            value={mode}
            onChange={setMode}
            options={[
              { value: "dates", text: "Compare A and B" },
              { value: "alert", text: "Inspect one alert" },
            ]}
          />
        )}
        {dates ? (
          <Choice
            label="Image kind"
            value={kind}
            onChange={setKind}
            options={[
              { value: "Science", text: "Science" },
              { value: "Difference", text: "Difference" },
            ]}
          />
        ) : (
          B && (
            <Choice
              label="Alert"
              value={slot}
              onChange={setSlot}
              options={[
                { value: "A", text: "Alert A" },
                { value: "B", text: "Alert B" },
              ]}
            />
          )
        )}
        <label>
          Contrast
          <select
            value={stretch}
            onChange={(e) =>
              setStretch(stretches.find((s) => s === e.target.value)!)
            }
          >
            {stretches.map((s) => (
              <option key={s} value={s}>
                {stretchLabels[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={"cutouts" + (dates ? " two" : "")}>
        {panels.map(({ key, row, ...panel }) => (
          <CutoutPanel
            key={key}
            {...panel}
            objectId={objectId}
            sourceId={row.sourceId}
            mjdTai={row.mjdTai}
            band={band}
            stretch={stretch}
            widest={widest}
            onSize={onSize}
          />
        ))}
      </div>
      <div className="image-notes">
        <Info size={18} />
        <div>
          {dates ? (
            <p>
              <strong>Alignment unverified.</strong> The telescope is usually
              turned to a different angle on each date, so the surroundings may
              not match between panels. The alert is near the middle of both.
              {kind === "Difference" &&
                " Each difference image compares one date with its template. Neither one is B minus A."}
            </p>
          ) : (
            <p>
              The template isn’t the earlier observation in your comparison. It
              is a separate reference made for this alert.
            </p>
          )}
          <p>
            Contrast is set separately for each image, so don’t compare
            brightness by eye. Use the measurements above, or the original FITS
            files.
          </p>
        </div>
      </div>
    </section>
  );
}
