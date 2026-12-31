"use client";
import Notice from "@/components/Notice";
export default function ErrorPage() {
  return (
    <Notice
      source="https://lsst.fink-portal.org/313761043604045880"
      message="We couldn’t display the measurements."
    />
  );
}
