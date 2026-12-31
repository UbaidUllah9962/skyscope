import Notice from "@/components/Notice";
export default function InvalidObject() {
  return (
    <Notice
      heading
      message="That isn’t a valid Rubin object ID."
      hint="An ID is a whole number of up to 19 digits. Correct it in the search box above, or open the example."
      showExample
      empty
    />
  );
}
