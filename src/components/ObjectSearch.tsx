"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { objectPath, parseObjectId } from "@/lib/object-id";

export default function ObjectSearch() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const id = parseObjectId(value);
    if (!id) {
      setError(
        value.trim()
          ? "Enter digits only, up to 19, without spaces."
          : "Enter an object ID.",
      );
      return;
    }
    setError("");
    startTransition(() => {
      router.push(objectPath(id));
      setValue("");
    });
  }
  return (
    <form role="search" className="search" onSubmit={submit} noValidate>
      <label htmlFor="object-id">Rubin object ID</label>
      <input
        id="object-id"
        name="objectId"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste an ID"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError("");
        }}
        aria-invalid={!!error}
        aria-describedby="object-id-error"
      />
      <button className="action" aria-disabled={pending}>
        <Search size={16} />
        {pending ? "Opening…" : "Open"}
      </button>
      <p id="object-id-error" role="alert">
        {error}
      </p>
    </form>
  );
}
